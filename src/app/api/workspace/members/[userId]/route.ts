import { NextResponse, type NextRequest } from 'next/server';
import { isPublicEnvConfigured } from '@/lib/env';
import { logServerEvent } from '@/lib/observability/logger';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  executeRemoveWorkspaceMember,
  executeUpdateMemberRole,
  type TeamMutationDeps,
} from '@/lib/workspace/team-handler';
import type { TenantRole } from '@/types/database';

export const dynamic = 'force-dynamic';

async function buildTeamDeps(): Promise<TeamMutationDeps> {
  const supabase = await createClient();

  return {
    getCallerContext: async () => {
      const {
        data: { user },
        error: userErr,
      } = await supabase.auth.getUser();
      if (userErr || !user) return null;

      const { data: membership, error: memErr } = await supabase
        .from('tenant_members')
        .select('tenant_id, role, tenants!inner(owner_user_id, status)')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .eq('tenants.status', 'active')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle<{
          tenant_id: string;
          role: TenantRole;
          tenants:
            | { owner_user_id: string; status: string }
            | Array<{ owner_user_id: string; status: string }>
            | null;
        }>();

      if (memErr || !membership?.tenant_id) return null;
      const tenant = Array.isArray(membership.tenants)
        ? membership.tenants[0]
        : membership.tenants;
      if (!tenant?.owner_user_id || tenant.status !== 'active') return null;

      return {
        userId: user.id,
        tenantId: membership.tenant_id,
        role: membership.role,
        ownerUserId: tenant.owner_user_id,
      };
    },
    getTargetMember: async ({ tenantId, targetUserId }) => {
      const { data, error } = await supabase
        .from('tenant_members')
        .select('user_id, role, status')
        .eq('tenant_id', tenantId)
        .eq('user_id', targetUserId)
        .maybeSingle();

      if (error || !data) return null;
      return {
        userId: data.user_id as string,
        role: data.role as TenantRole,
        status: data.status as string,
      };
    },
    updateMemberRole: async ({ tenantId, targetUserId, role }) => {
      const { error } = await supabase
        .from('tenant_members')
        .update({ role })
        .eq('tenant_id', tenantId)
        .eq('user_id', targetUserId)
        .neq('role', 'owner');

      return error ? { error: 'Update failed.' } : {};
    },
    removeMember: async ({ tenantId, targetUserId }) => {
      const { error } = await supabase
        .from('tenant_members')
        .delete()
        .eq('tenant_id', tenantId)
        .eq('user_id', targetUserId)
        .neq('role', 'owner');

      return error ? { error: 'Delete failed.' } : {};
    },
    recordAudit: async ({ actorUserId, tenantId, action, targetUserId, metadata }) => {
      const admin = createAdminClient();
      const { error: auditErr } = await admin.from('audit_logs').insert({
        actor_user_id: actorUserId,
        tenant_id: tenantId,
        action,
        target_type: 'tenant_member',
        target_id: targetUserId,
        metadata,
      });
      if (auditErr) {
        logServerEvent('error', 'workspace.member.audit_failed', {
          tenantId,
          targetUserId,
          action,
          code: auditErr.code ?? 'unknown',
        });
      }
    },
  };
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    if (!isPublicEnvConfigured()) {
      return NextResponse.json(
        { ok: false, error: 'Workspace authentication is not configured.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request body.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { userId } = await context.params;
    const deps = await buildTeamDeps();
    const res = await executeUpdateMemberRole({ targetUserId: userId, rawBody }, deps);
    return NextResponse.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to update member role right now.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  try {
    if (!isPublicEnvConfigured()) {
      return NextResponse.json(
        { ok: false, error: 'Workspace authentication is not configured.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { userId } = await context.params;
    const deps = await buildTeamDeps();
    const res = await executeRemoveWorkspaceMember({ targetUserId: userId }, deps);
    return NextResponse.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to remove workspace member right now.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
