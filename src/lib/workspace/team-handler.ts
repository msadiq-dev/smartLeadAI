import 'server-only';
import { z } from 'zod';
import { updateMemberRoleSchema } from '@/lib/validation/settings';
import { logServerEvent } from '@/lib/observability/logger';
import type { TenantRole } from '@/types/database';

const uuidSchema = z.string().uuid('Invalid member user ID.');

export interface TeamCallerContext {
  userId: string;
  tenantId: string;
  role: TenantRole;
  ownerUserId: string;
}

export interface TargetMemberRow {
  userId: string;
  role: TenantRole;
  status: string;
}

export interface TeamMutationDeps {
  getCallerContext: () => Promise<TeamCallerContext | null>;
  getTargetMember: (args: {
    tenantId: string;
    targetUserId: string;
  }) => Promise<TargetMemberRow | null>;
  updateMemberRole: (args: {
    tenantId: string;
    targetUserId: string;
    role: 'admin' | 'staff';
  }) => Promise<{ error?: string }>;
  removeMember: (args: {
    tenantId: string;
    targetUserId: string;
  }) => Promise<{ error?: string }>;
  recordAudit: (args: {
    actorUserId: string;
    tenantId: string;
    action: string;
    targetUserId: string;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
}

export interface TeamMutationResult {
  status: number;
  body: {
    ok: boolean;
    error?: string;
    role?: 'admin' | 'staff';
    removed?: boolean;
  };
}

export async function executeUpdateMemberRole(
  params: { targetUserId: string; rawBody: unknown },
  deps: Pick<TeamMutationDeps, 'getCallerContext' | 'getTargetMember' | 'updateMemberRole' | 'recordAudit'>
): Promise<TeamMutationResult> {
  const idCheck = uuidSchema.safeParse(params.targetUserId);
  if (!idCheck.success) {
    return { status: 400, body: { ok: false, error: 'Invalid member user ID.' } };
  }

  const parsed = updateMemberRoleSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: { ok: false, error: 'Role must be either admin or staff.' },
    };
  }

  const caller = await deps.getCallerContext();
  if (!caller) {
    return {
      status: 401,
      body: { ok: false, error: 'Authentication and an active workspace are required.' },
    };
  }

  if (caller.role !== 'owner') {
    return {
      status: 403,
      body: { ok: false, error: 'Only the workspace owner can change member roles.' },
    };
  }

  const target = await deps.getTargetMember({
    tenantId: caller.tenantId,
    targetUserId: idCheck.data,
  });

  if (!target) {
    return { status: 404, body: { ok: false, error: 'Team member not found.' } };
  }

  if (target.role === 'owner' || target.userId === caller.ownerUserId) {
    return {
      status: 403,
      body: { ok: false, error: 'The workspace owner role cannot be modified.' },
    };
  }

  const upd = await deps.updateMemberRole({
    tenantId: caller.tenantId,
    targetUserId: target.userId,
    role: parsed.data.role,
  });

  if (upd.error) {
    logServerEvent('error', 'workspace.member_role_update_failed', {
      tenantId: caller.tenantId,
      targetUserId: target.userId,
    });
    return {
      status: 500,
      body: { ok: false, error: 'Unable to update member role.' },
    };
  }

  await deps.recordAudit({
    actorUserId: caller.userId,
    tenantId: caller.tenantId,
    action: 'workspace.member_role_updated',
    targetUserId: target.userId,
    metadata: {
      previous_role: target.role,
      new_role: parsed.data.role,
    },
  });

  logServerEvent('info', 'workspace.member_role_updated', {
    tenantId: caller.tenantId,
    targetUserId: target.userId,
    newRole: parsed.data.role,
  });

  return {
    status: 200,
    body: { ok: true, role: parsed.data.role },
  };
}

export async function executeRemoveWorkspaceMember(
  params: { targetUserId: string },
  deps: Pick<TeamMutationDeps, 'getCallerContext' | 'getTargetMember' | 'removeMember' | 'recordAudit'>
): Promise<TeamMutationResult> {
  const idCheck = uuidSchema.safeParse(params.targetUserId);
  if (!idCheck.success) {
    return { status: 400, body: { ok: false, error: 'Invalid member user ID.' } };
  }

  const caller = await deps.getCallerContext();
  if (!caller) {
    return {
      status: 401,
      body: { ok: false, error: 'Authentication and an active workspace are required.' },
    };
  }

  if (caller.role !== 'owner') {
    return {
      status: 403,
      body: { ok: false, error: 'Only the workspace owner can remove team members.' },
    };
  }

  const target = await deps.getTargetMember({
    tenantId: caller.tenantId,
    targetUserId: idCheck.data,
  });

  if (!target) {
    return { status: 404, body: { ok: false, error: 'Team member not found.' } };
  }

  if (
    target.role === 'owner' ||
    target.userId === caller.ownerUserId ||
    target.userId === caller.userId
  ) {
    return {
      status: 403,
      body: { ok: false, error: 'The workspace owner cannot be removed.' },
    };
  }

  const del = await deps.removeMember({
    tenantId: caller.tenantId,
    targetUserId: target.userId,
  });

  if (del.error) {
    logServerEvent('error', 'workspace.member_remove_failed', {
      tenantId: caller.tenantId,
      targetUserId: target.userId,
    });
    return {
      status: 500,
      body: { ok: false, error: 'Unable to remove team member.' },
    };
  }

  await deps.recordAudit({
    actorUserId: caller.userId,
    tenantId: caller.tenantId,
    action: 'workspace.member_removed',
    targetUserId: target.userId,
    metadata: {
      removed_role: target.role,
      previous_status: target.status,
    },
  });

  logServerEvent('info', 'workspace.member_removed', {
    tenantId: caller.tenantId,
    targetUserId: target.userId,
  });

  return {
    status: 200,
    body: { ok: true, removed: true },
  };
}
