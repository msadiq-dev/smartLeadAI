'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { updateWorkspaceSchema } from '@/lib/validation/sending';
import { getWorkspaceTunablesEnv } from '@/lib/env.server';
import { SupabaseRateLimiter } from '@/lib/rate-limit/supabase-limiter';
import { executeWorkspaceDeletion } from '@/lib/workspace/deletion';
import type { ActionResult } from '@/actions/leads';
import type { TenantRole } from '@/types/database';

export async function updateWorkspaceAction(
  rawInput: unknown
): Promise<ActionResult<{ updated: true }>> {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx || !ctx.workspace || ctx.workspace.status !== 'active') {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  if (ctx.workspace.role !== 'owner' && ctx.workspace.role !== 'admin') {
    return { ok: false, error: 'Only workspace owners or admins can edit workspace profile settings.' };
  }

  const parsed = updateWorkspaceSchema.safeParse(rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Please check the workspace profile fields.',
      fieldErrors,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('tenants')
    .update({
      name: parsed.data.name,
      business_type: parsed.data.businessType,
      website: parsed.data.website ? parsed.data.website : null,
      timezone: parsed.data.timezone,
      support_email: parsed.data.supportEmail ? parsed.data.supportEmail : null,
    })
    .eq('id', ctx.workspace.tenantId);

  if (error) {
    if (error.code === '22023') {
      return { ok: false, error: 'Please select a valid timezone.' };
    }
    if (error.code === '23514') {
      return { ok: false, error: 'Please check your workspace profile fields and try again.' };
    }
    return { ok: false, error: 'Unable to update workspace settings right now.' };
  }

  revalidatePath('/settings/workspace');
  revalidatePath('/dashboard');
  revalidatePath('/leads');
  revalidatePath('/activity');

  return { ok: true, data: { updated: true } };
}

export async function deleteWorkspaceAction(
  rawInput: unknown
): Promise<ActionResult<{ deleted: true }>> {
  const supabase = await createClient();

  return executeWorkspaceDeletion(rawInput, {
    getAuthenticatedUserId: async () => {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) return null;
      return user.id;
    },
    getActiveWorkspaceByRls: async (userId) => {
      const { data, error } = await supabase
        .from('tenant_members')
        .select('role, tenants ( id, slug, status )')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle<{
          role: TenantRole;
          tenants:
            | { id: string; slug: string; status: string }
            | Array<{ id: string; slug: string; status: string }>
            | null;
        }>();

      if (error || !data) return null;
      const tenant = Array.isArray(data.tenants) ? data.tenants[0] : data.tenants;
      if (!tenant?.id || !tenant.slug || tenant.status !== 'active') return null;

      return {
        tenantId: tenant.id,
        slug: tenant.slug,
        role: data.role,
      };
    },
    rateLimiter: new SupabaseRateLimiter(),
    rateLimit: (() => {
      const tunables = getWorkspaceTunablesEnv();
      return {
        limit: tunables.WORKSPACE_DELETE_RATE_LIMIT,
        windowSeconds: tunables.WORKSPACE_DELETE_RATE_WINDOW_SECONDS,
      };
    })(),
    deleteTenantAsAdmin: async ({ tenantId, ownerUserId }) => {
      const admin = createAdminClient();
      const { data, error } = await admin
        .from('tenants')
        .delete()
        .eq('id', tenantId)
        .eq('owner_user_id', ownerUserId)
        .select('id');

      if (error) {
        return { deleted: false, error: 'Tenant deletion failed.' };
      }
      if (!data || data.length === 0) {
        return { deleted: false, error: 'Tenant row not found for owner.' };
      }
      return { deleted: true };
    },
    recordDeletionAudit: async ({ actorUserId, tenantId, slug }) => {
      const admin = createAdminClient();
      await admin.from('audit_logs').insert({
        actor_user_id: actorUserId,
        tenant_id: null,
        action: 'workspace.deleted',
        target_type: 'tenant',
        target_id: tenantId,
        metadata: {
          deleted_slug: slug,
        },
      });
    },
    signOut: async () => {
      await supabase.auth.signOut();
    },
  });
}
