import { z } from 'zod';
import type { RateLimiter } from '@/lib/rate-limit/limiter';
import { logServerEvent } from '@/lib/observability/logger';
import type { TenantRole } from '@/types/database';

export const deleteWorkspaceSchema = z
  .object({
    confirmationSlug: z.string().trim().min(1, 'Type your workspace slug to confirm deletion.'),
  })
  .strict();

export interface VerifiedOwnerWorkspace {
  tenantId: string;
  slug: string;
  role: TenantRole;
}

export const DEFAULT_WORKSPACE_DELETE_RATE_LIMIT = 5;
export const DEFAULT_WORKSPACE_DELETE_RATE_WINDOW_SECONDS = 600;

export interface WorkspaceDeletionDeps {
  getAuthenticatedUserId: () => Promise<string | null>;
  getActiveWorkspaceByRls: (userId: string) => Promise<VerifiedOwnerWorkspace | null>;
  rateLimiter: RateLimiter;
  rateLimit?: {
    limit: number;
    windowSeconds: number;
  };
  deleteTenantAsAdmin: (args: {
    tenantId: string;
    ownerUserId: string;
  }) => Promise<{ deleted: boolean; error?: string }>;
  recordDeletionAudit: (args: {
    actorUserId: string;
    tenantId: string;
    slug: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
}

export async function executeWorkspaceDeletion(
  rawInput: unknown,
  deps: WorkspaceDeletionDeps
): Promise<{ ok: true; data: { deleted: true } } | { ok: false; error: string }> {
  // 1. Validate caller input strictly (rejects extra client-supplied tenantId fields)
  const parsed = deleteWorkspaceSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Workspace confirmation slug is required.',
    };
  }

  // 2. Re-verify signed-in user via caller's own Supabase Auth session (never trust caller context)
  const userId = await deps.getAuthenticatedUserId();
  if (!userId) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  // 3. Rate-limit workspace deletion attempts per user
  const limit = deps.rateLimit?.limit ?? DEFAULT_WORKSPACE_DELETE_RATE_LIMIT;
  const windowSeconds =
    deps.rateLimit?.windowSeconds ?? DEFAULT_WORKSPACE_DELETE_RATE_WINDOW_SECONDS;
  const rateCheck = await deps.rateLimiter.check(
    `delete_workspace:${userId}`,
    limit,
    windowSeconds
  );
  if (!rateCheck.allowed) {
    return {
      ok: false,
      error: 'Too many workspace deletion attempts. Please wait a few minutes and try again.',
    };
  }

  // 4. Derive tenant_id, slug, and active owner role strictly via caller's own RLS client
  const verified = await deps.getActiveWorkspaceByRls(userId);
  if (!verified) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  if (verified.role !== 'owner') {
    return { ok: false, error: 'Only the workspace owner can delete this workspace.' };
  }

  // 5. Compare typed confirmation slug against server-stored slug BEFORE calling service_role
  if (parsed.data.confirmationSlug !== verified.slug) {
    return {
      ok: false,
      error: `Confirmation slug does not match "${verified.slug}".`,
    };
  }

  // 6. Execute cascade delete via service_role scoped to verified tenant_id & owner_user_id
  const deleteResult = await deps.deleteTenantAsAdmin({
    tenantId: verified.tenantId,
    ownerUserId: userId,
  });

  if (!deleteResult.deleted) {
    logServerEvent('warn', 'workspace.delete.failed', {
      tenantId: verified.tenantId,
      actorUserId: userId,
      reason: deleteResult.error ?? 'unknown',
    });
    return {
      ok: false,
      error: 'Unable to delete workspace right now. Please try again.',
    };
  }

  // 7. Record non-PII audit log ONLY after delete succeeds (tenant_id is null because tenant row is gone)
  try {
    await deps.recordDeletionAudit({
      actorUserId: userId,
      tenantId: verified.tenantId,
      slug: verified.slug,
    });
  } catch (err) {
    logServerEvent('warn', 'workspace.delete.audit_failed', {
      tenantId: verified.tenantId,
      actorUserId: userId,
      message: err instanceof Error ? err.message : 'Audit insert failed',
    });
  }

  logServerEvent('info', 'workspace.deleted', {
    tenantId: verified.tenantId,
    actorUserId: userId,
  });

  // 8. Sign out caller session only after tenant deletion succeeded
  try {
    await deps.signOut();
  } catch {
    // Non-fatal: tenant is already deleted; next request will detect missing workspace/session
  }

  return { ok: true, data: { deleted: true } };
}
