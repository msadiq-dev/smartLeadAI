import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  verifyPlatformAdminAccess,
  type VerifyPlatformAdminDeps,
} from '@/lib/admin/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerEvent } from '@/lib/observability/logger';
import type { PlanCode, SubscriptionStatus, TenantStatus } from '@/types/database';

export type AdminActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export interface AdminWriteDeps extends VerifyPlatformAdminDeps {
  adminClient?: SupabaseClient;
}

const setTenantStatusSchema = z.object({
  tenantId: z.string().uuid(),
  status: z.enum(['active', 'suspended']),
  reason: z.string().trim().max(300).optional(),
});

export async function executeSetTenantStatus(
  rawInput: unknown,
  deps: AdminWriteDeps = {}
): Promise<AdminActionResult<{ tenantId: string; status: TenantStatus; tenantSlug: string }>> {
  const authCheck = await verifyPlatformAdminAccess(deps);
  if (!authCheck.ok) {
    return { ok: false, error: 'Unauthorized: platform admin access required.' };
  }

  const parsed = setTenantStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid tenant status payload.' };
  }

  const admin = deps.adminClient ?? createAdminClient();
  const { tenantId, status, reason } = parsed.data;

  const { data: existingTenant, error: fetchErr } = await admin
    .from('tenants')
    .select('id, slug, name, status')
    .eq('id', tenantId)
    .maybeSingle();

  if (fetchErr || !existingTenant || existingTenant.status === 'deleted') {
    return { ok: false, error: 'Workspace not found.' };
  }

  const previousStatus = (existingTenant.status as TenantStatus | undefined) ?? 'active';

  const { error: updateErr } = await admin
    .from('tenants')
    .update({ status })
    .eq('id', tenantId);

  if (updateErr) {
    logServerEvent('error', 'admin.tenant.status_update_failed', {
      tenantId,
      code: updateErr.code ?? 'unknown',
    });
    return { ok: false, error: 'Failed updating workspace status.' };
  }

  const action =
    status === 'suspended' ? 'admin.tenant.suspended' : 'admin.tenant.reactivated';

  const { error: auditErr } = await admin.from('audit_logs').insert({
    actor_user_id: authCheck.session.userId,
    tenant_id: tenantId,
    action,
    target_type: 'tenant',
    target_id: tenantId,
    metadata: {
      previous_status: previousStatus,
      new_status: status,
      tenant_slug: existingTenant.slug,
      reason: reason && reason.length > 0 ? reason : null,
    },
  });

  if (auditErr) {
    logServerEvent('error', 'admin.tenant.audit_failed', {
      tenantId,
      action,
      code: auditErr.code ?? 'unknown',
    });
    return { ok: false, error: 'Status changed, but audit logging failed.' };
  }

  logServerEvent('info', action, {
    actorUserId: authCheck.session.userId,
    tenantId,
    previousStatus,
    newStatus: status,
  });

  return {
    ok: true,
    data: {
      tenantId,
      status,
      tenantSlug: existingTenant.slug as string,
    },
  };
}

const savePlanSchema = z.object({
  id: z.string().uuid().optional(),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{1,39}$/, 'Plan code must be 2–40 lowercase letters, numbers, - or _.'),
  name: z.string().trim().min(2).max(80),
  price: z.number().min(0).max(100_000_000),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code (e.g., USD, PKR).'),
  billingInterval: z.enum(['month', 'year', 'custom']).default('month'),
  leadsPerMonth: z.number().int().min(-1).max(10_000_000),
  aiCallsPerMonth: z.number().int().min(-1).max(10_000_000),
  emailsPerMonth: z.number().int().min(-1).max(10_000_000),
  seats: z.number().int().min(-1).max(10_000),
  csvExport: z.boolean().default(false),
  aiQualification: z.boolean().optional(),
  autoSend: z.boolean().optional(),
  followups: z.boolean().optional(),
  digest: z.boolean().optional(),
  active: z.boolean(),
  sortOrder: z.number().int().min(0).max(10_000),
});

export async function executeSavePlan(
  rawInput: unknown,
  deps: AdminWriteDeps = {}
): Promise<AdminActionResult<{ planId: string; code: PlanCode; mode: 'created' | 'updated' }>> {
  const authCheck = await verifyPlatformAdminAccess(deps);
  if (!authCheck.ok) {
    return { ok: false, error: 'Unauthorized: platform admin access required.' };
  }

  const parsed = savePlanSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Invalid plan configuration.',
    };
  }

  const admin = deps.adminClient ?? createAdminClient();
  const data = parsed.data;

  const limitsJson = {
    leads_per_month: data.leadsPerMonth,
    ai_calls_per_month: data.aiCallsPerMonth,
    emails_per_month: data.emailsPerMonth,
    seats: data.seats,
  };
  const featuresJson = {
    csv_export: data.csvExport,
    ...(data.aiQualification !== undefined ? { ai_qualification: data.aiQualification } : {}),
    ...(data.autoSend !== undefined ? { auto_send: data.autoSend } : {}),
    ...(data.followups !== undefined ? { followups: data.followups } : {}),
    ...(data.digest !== undefined ? { digest: data.digest } : {}),
  };

  let savedPlanId: string;
  let mode: 'created' | 'updated';

  if (data.id) {
    mode = 'updated';
    const { data: updatedRow, error: updateErr } = await admin
      .from('plans')
      .update({
        code: data.code,
        name: data.name,
        price: data.price,
        currency: data.currency,
        billing_interval: data.billingInterval,
        limits_json: limitsJson,
        features_json: featuresJson,
        active: data.active,
        sort_order: data.sortOrder,
      })
      .eq('id', data.id)
      .select('id')
      .maybeSingle();

    if (updateErr || !updatedRow) {
      if (updateErr) {
        logServerEvent('error', 'admin.plan.update_failed', {
          planId: data.id,
          code: updateErr.code ?? 'unknown',
        });
      }
      return {
        ok: false,
        error: updateErr ? 'Unable to update plan.' : 'Target plan not found.',
      };
    }
    savedPlanId = updatedRow.id as string;
  } else {
    mode = 'created';
    const { data: insertedRow, error: insertErr } = await admin
      .from('plans')
      .insert({
        code: data.code,
        name: data.name,
        price: data.price,
        currency: data.currency,
        billing_interval: data.billingInterval,
        limits_json: limitsJson,
        features_json: featuresJson,
        active: data.active,
        sort_order: data.sortOrder,
      })
      .select('id')
      .single();

    if (insertErr || !insertedRow) {
      if (insertErr) {
        logServerEvent('error', 'admin.plan.create_failed', {
          planCode: data.code,
          code: insertErr.code ?? 'unknown',
        });
      }
      return {
        ok: false,
        error: insertErr?.code === '23505'
          ? 'A plan with that code already exists.'
          : 'Unable to create plan.',
      };
    }
    savedPlanId = insertedRow.id as string;
  }

  const action = mode === 'created' ? 'admin.plan.created' : 'admin.plan.updated';

  const { error: auditErr } = await admin.from('audit_logs').insert({
    actor_user_id: authCheck.session.userId,
    tenant_id: null,
    action,
    target_type: 'plan',
    target_id: savedPlanId,
    metadata: {
      code: data.code,
      name: data.name,
      price: data.price,
      currency: data.currency,
      billing_interval: data.billingInterval,
      limits_json: limitsJson,
      features_json: featuresJson,
      active: data.active,
      sort_order: data.sortOrder,
    },
  });

  if (auditErr) {
    logServerEvent('error', 'admin.plan.audit_failed', {
      planId: savedPlanId,
      action,
      code: auditErr.code ?? 'unknown',
    });
    return { ok: false, error: 'Plan saved, but audit logging failed.' };
  }

  logServerEvent('info', action, {
    actorUserId: authCheck.session.userId,
    planId: savedPlanId,
    code: data.code,
  });

  return {
    ok: true,
    data: {
      planId: savedPlanId,
      code: data.code,
      mode,
    },
  };
}

const activateSubscriptionSchema = z
  .object({
    tenantId: z.string().uuid(),
    planId: z.string().uuid(),
    status: z
      .enum(['active', 'trialing', 'past_due', 'canceled', 'manual_pending', 'paused'])
      .default('active'),
    currentPeriodStart: z.string().trim().min(10).max(64),
    currentPeriodEnd: z.string().trim().min(10).max(64),
    manualReference: z.string().trim().min(2).max(200),
  })
  .refine(
    (v) => {
      const startMs = Date.parse(v.currentPeriodStart);
      const endMs = Date.parse(v.currentPeriodEnd);
      return Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;
    },
    {
      message: 'Period end date must be a valid date after period start date.',
    }
  );

export async function executeActivateSubscriptionAdmin(
  rawInput: unknown,
  deps: AdminWriteDeps = {}
): Promise<
  AdminActionResult<{
    tenantId: string;
    tenantSlug: string;
    planCode: PlanCode;
    status: SubscriptionStatus;
  }>
> {
  const authCheck = await verifyPlatformAdminAccess(deps);
  if (!authCheck.ok) {
    return { ok: false, error: 'Unauthorized: platform admin access required.' };
  }

  const parsed = activateSubscriptionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Invalid subscription activation payload.',
    };
  }

  const admin = deps.adminClient ?? createAdminClient();
  const data = parsed.data;
  const startIso = new Date(data.currentPeriodStart).toISOString();
  const endIso = new Date(data.currentPeriodEnd).toISOString();
  const nowIso = new Date().toISOString();

  const [{ data: tenantRow }, { data: planRow }] = await Promise.all([
    admin.from('tenants').select('id, slug, name, status').eq('id', data.tenantId).maybeSingle(),
    admin.from('plans').select('id, code, name').eq('id', data.planId).maybeSingle(),
  ]);

  if (!tenantRow || tenantRow.status === 'deleted') {
    return { ok: false, error: 'Target workspace not found.' };
  }
  if (tenantRow.status !== 'active') {
    return { ok: false, error: 'Reactivate workspace before updating its subscription.' };
  }
  if (!planRow) {
    return { ok: false, error: 'Target plan not found.' };
  }

  const { error: upsertErr } = await admin
    .from('subscriptions')
    .upsert(
      {
        tenant_id: data.tenantId,
        plan_id: data.planId,
        provider: 'manual',
        status: data.status,
        current_period_start: startIso,
        current_period_end: endIso,
        cancel_at_period_end: false,
        ...(data.status === 'active' || data.status === 'trialing' ? { grace_until: null } : {}),
        manual_reference: data.manualReference,
        updated_at: nowIso,
      },
      { onConflict: 'tenant_id' }
    );

  if (upsertErr) {
    logServerEvent('error', 'admin.subscription.activate_failed', {
      tenantId: data.tenantId,
      planId: data.planId,
      code: upsertErr.code ?? 'unknown',
    });
    return { ok: false, error: 'Failed activating subscription.' };
  }

  const { error: auditErr } = await admin.from('audit_logs').insert({
    actor_user_id: authCheck.session.userId,
    tenant_id: data.tenantId,
    action: 'billing.manual_activated',
    target_type: 'subscription',
    target_id: data.tenantId,
    metadata: {
      plan_id: planRow.id,
      plan_code: planRow.code,
      plan_name: planRow.name,
      status: data.status,
      provider: 'manual',
      current_period_start: startIso,
      current_period_end: endIso,
      manual_reference: data.manualReference,
    },
  });

  if (auditErr) {
    logServerEvent('error', 'admin.subscription.audit_failed', {
      tenantId: data.tenantId,
      code: auditErr.code ?? 'unknown',
    });
    return { ok: false, error: 'Subscription updated, but audit logging failed.' };
  }

  logServerEvent('info', 'admin.subscription.activated', {
    actorUserId: authCheck.session.userId,
    tenantId: data.tenantId,
    planCode: planRow.code,
    status: data.status,
  });

  return {
    ok: true,
    data: {
      tenantId: data.tenantId,
      tenantSlug: tenantRow.slug as string,
      planCode: planRow.code as PlanCode,
      status: data.status,
    },
  };
}
