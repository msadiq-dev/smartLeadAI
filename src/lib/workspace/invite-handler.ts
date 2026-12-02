import 'server-only';
import { z } from 'zod';
import { getPublicEnv, isPublicEnvConfigured } from '@/lib/env';
import { logServerEvent } from '@/lib/observability/logger';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient, getAuthenticatedUser } from '@/lib/supabase/server';

const inviteMemberSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  role: z.enum(['staff', 'admin']).default('staff'),
  tenantId: z.string().uuid().optional(),
  tenantSlug: z.string().trim().min(2).max(120).optional(),
});

export interface InviteMemberInput {
  rawBody: unknown;
}

export interface InviteMemberDeps {
  getCallerUserId?: () => Promise<string | null>;
  resolveAuthorizedMembership?: (args: {
    userId: string;
    tenantId?: string;
    tenantSlug?: string;
  }) => Promise<{ tenantId: string; role: 'owner' | 'admin' | 'staff' } | null>;
  canAddSeat?: (tenantId: string) => Promise<{ allowed: boolean; error?: string }>;
  inviteUserByEmail?: (
    email: string
  ) => Promise<{ userId: string | null; error?: string; conflict?: boolean }>;
  insertInvitedMember?: (args: {
    tenantId: string;
    userId: string;
    role: 'staff' | 'admin';
    invitedBy: string;
  }) => Promise<{ error?: string; duplicate?: boolean }>;
  recordAudit?: (args: {
    actorUserId: string;
    tenantId: string;
    invitedUserId: string;
    role: 'staff' | 'admin';
  }) => Promise<void>;
}

export interface InviteMemberResponse {
  status: number;
  body: {
    ok: boolean;
    error?: string;
    member?: {
      userId: string;
      role: 'staff' | 'admin';
      status: 'invited';
    };
  };
}

export async function handleInviteWorkspaceMember(
  input: InviteMemberInput,
  deps: InviteMemberDeps = {}
): Promise<InviteMemberResponse> {
  let userId: string | null;
  if (deps.getCallerUserId) {
    userId = await deps.getCallerUserId();
  } else {
    if (!isPublicEnvConfigured()) {
      return {
        status: 503,
        body: { ok: false, error: 'Workspace authentication is not configured.' },
      };
    }
    userId = (await getAuthenticatedUser()).user?.id ?? null;
  }

  if (!userId) {
    return { status: 401, body: { ok: false, error: 'Authentication required.' } };
  }

  const parsed = inviteMemberSchema.safeParse(input.rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid member invitation request.',
      },
    };
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const targetRole = parsed.data.role;

  if ((!deps.resolveAuthorizedMembership || !deps.canAddSeat) && !isPublicEnvConfigured()) {
    return {
      status: 503,
      body: { ok: false, error: 'Workspace authentication is not configured.' },
    };
  }

  const supabasePromise =
    !deps.resolveAuthorizedMembership ? createClient() : null;

  let membership: { tenantId: string; role: 'owner' | 'admin' | 'staff' } | null = null;
  if (deps.resolveAuthorizedMembership) {
    membership = await deps.resolveAuthorizedMembership({
      userId,
      tenantId: parsed.data.tenantId,
      tenantSlug: parsed.data.tenantSlug,
    });
  } else {
    const supabase = await supabasePromise!;
    let targetTenantId = parsed.data.tenantId ?? null;

    if (!targetTenantId && parsed.data.tenantSlug) {
      const { data: tenantRow } = await supabase
        .from('tenants')
        .select('id, status')
        .eq('slug', parsed.data.tenantSlug)
        .eq('status', 'active')
        .maybeSingle();
      targetTenantId = (tenantRow?.id as string | undefined) ?? null;
      if (!targetTenantId) {
        return {
          status: 403,
          body: { ok: false, error: 'You do not have permission to invite members to this workspace.' },
        };
      }
    }

    let query = supabase
      .from('tenant_members')
      .select('tenant_id, role, tenants!inner(status)')
      .eq('user_id', userId)
      .eq('status', 'active')
      .eq('tenants.status', 'active');

    if (targetTenantId) {
      query = query.eq('tenant_id', targetTenantId);
    }

    const { data: memberRow } = await query
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (memberRow?.tenant_id) {
      membership = {
        tenantId: memberRow.tenant_id as string,
        role: memberRow.role as 'owner' | 'admin' | 'staff',
      };
    }
  }

  if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
    return {
      status: 403,
      body: {
        ok: false,
        error: 'Only active workspace owners or admins can invite team members.',
      },
    };
  }

  let cachedAdminClient: ReturnType<typeof createAdminClient> | null = null;
  const getAdminClient = () => {
    if (!cachedAdminClient) {
      cachedAdminClient = createAdminClient();
    }
    return cachedAdminClient;
  };

  // Enforce service_role can_add_seat RPC BEFORE sending auth invitation email
  let seatCheck: { allowed: boolean; error?: string };
  if (deps.canAddSeat) {
    seatCheck = await deps.canAddSeat(membership.tenantId);
  } else {
    const { data: allowedData, error: rpcErr } = await getAdminClient().rpc('can_add_seat', {
      p_tenant_id: membership.tenantId,
    });
    seatCheck = rpcErr
      ? { allowed: false, error: 'Seat check failed' }
      : { allowed: Boolean(allowedData) };
  }

  if (seatCheck.error) {
    logServerEvent('error', 'workspace.invite.seat_check_failed', {
      tenantId: membership.tenantId,
    });
    return {
      status: 500,
      body: { ok: false, error: 'Unable to verify seat quota right now.' },
    };
  }

  if (!seatCheck.allowed) {
    return {
      status: 403,
      body: {
        ok: false,
        error: 'Seat limit reached for your current plan. Upgrade your plan to add more members.',
      },
    };
  }

  let inviteResult: { userId: string | null; error?: string; conflict?: boolean };
  if (deps.inviteUserByEmail) {
    inviteResult = await deps.inviteUserByEmail(normalizedEmail);
  } else {
    let redirectTo: string | undefined;
    try {
      redirectTo = `${getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/auth/callback?next=/dashboard`;
    } catch {
      redirectTo = undefined;
    }

    const { data, error } = await getAdminClient().auth.admin.inviteUserByEmail(
      normalizedEmail,
      redirectTo ? { redirectTo } : undefined
    );

    if (error || !data?.user?.id) {
      const msg = error?.message ?? 'Unable to invite user by email.';
      const isConflict = /already registered|exists/i.test(msg);
      inviteResult = { userId: null, error: 'Unable to invite user.', conflict: isConflict };
    } else {
      inviteResult = { userId: data.user.id };
    }
  }

  if (!inviteResult.userId) {
    if (!inviteResult.conflict && inviteResult.error) {
      logServerEvent('warn', 'workspace.invite.auth_invite_failed', {
        tenantId: membership.tenantId,
      });
    }
    return {
      status: inviteResult.conflict ? 409 : 400,
      body: {
        ok: false,
        error: inviteResult.conflict
          ? 'An account with this email already exists.'
          : 'Unable to invite user.',
      },
    };
  }

  let insertResult: { error?: string; duplicate?: boolean };
  if (deps.insertInvitedMember) {
    insertResult = await deps.insertInvitedMember({
      tenantId: membership.tenantId,
      userId: inviteResult.userId,
      role: targetRole,
      invitedBy: userId,
    });
  } else {
    const { error } = await getAdminClient().from('tenant_members').insert({
      tenant_id: membership.tenantId,
      user_id: inviteResult.userId,
      role: targetRole,
      status: 'invited',
      invited_by: userId,
    });
    insertResult = error
      ? { error: 'Insert failed', duplicate: error.code === '23505' }
      : {};
  }

  if (insertResult.error) {
    return {
      status: insertResult.duplicate ? 409 : 500,
      body: {
        ok: false,
        error: insertResult.duplicate
          ? 'This user already belongs to or has been invited to the workspace.'
          : 'Failed saving invited member record.',
      },
    };
  }

  if (deps.recordAudit) {
    await deps.recordAudit({
      actorUserId: userId,
      tenantId: membership.tenantId,
      invitedUserId: inviteResult.userId,
      role: targetRole,
    });
  } else {
    const { error: auditErr } = await getAdminClient().from('audit_logs').insert({
      actor_user_id: userId,
      tenant_id: membership.tenantId,
      action: 'workspace.member_invited',
      target_type: 'tenant_member',
      target_id: inviteResult.userId,
      metadata: {
        role: targetRole,
        status: 'invited',
      },
    });
    if (auditErr) {
      logServerEvent('error', 'workspace.member.invite_audit_failed', {
        tenantId: membership.tenantId,
        invitedUserId: inviteResult.userId,
        code: auditErr.code ?? 'unknown',
      });
    }
  }

  logServerEvent('info', 'workspace.member.invited', {
    tenantId: membership.tenantId,
    invitedUserId: inviteResult.userId,
    role: targetRole,
  });

  return {
    status: 201,
    body: {
      ok: true,
      member: {
        userId: inviteResult.userId,
        role: targetRole,
        status: 'invited',
      },
    },
  };
}
