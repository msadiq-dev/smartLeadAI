'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getAuthenticatedUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { ManualBankInstructions } from '@/lib/env.server';
import { getBillingProvider } from '@/lib/billing/provider';
import { logServerEvent } from '@/lib/observability/logger';
import type { PlanCode, SubscriptionProvider } from '@/types/database';

export type BillingActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const checkoutRequestSchema = z.object({
  tenantSlug: z.string().trim().min(2).max(120),
  planCode: z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{1,39}$/),
  provider: z.enum(['manual', 'gateway']).optional(),
  manualReference: z.string().trim().max(200).optional(),
});

export async function createBillingCheckoutAction(
  rawInput: unknown
): Promise<
  BillingActionResult<{
    url: string;
    requestId: string;
    provider: SubscriptionProvider;
    instructions: ManualBankInstructions | null;
  }>
> {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, error: 'Authentication required.' };
  }

  const parsed = checkoutRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid upgrade request.' };
  }

  const { data: tenantRow, error: tenantErr } = await supabase
    .from('tenants')
    .select('id, name, slug, status')
    .eq('slug', parsed.data.tenantSlug)
    .eq('status', 'active')
    .maybeSingle();

  if (tenantErr || !tenantRow) {
    return { ok: false, error: 'Workspace not found or access denied.' };
  }

  const tenantId = tenantRow.id as string;
  const { data: membership } = await supabase
    .from('tenant_members')
    .select('role, status')
    .eq('tenant_id', tenantId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
    return {
      ok: false,
      error: 'Only workspace owners or admins can request plan changes.',
    };
  }

  const { data: planRow, error: planErr } = await supabase
    .from('plans')
    .select('id, code, name, price, currency')
    .eq('code', parsed.data.planCode as PlanCode)
    .eq('active', true)
    .maybeSingle();

  if (planErr || !planRow) {
    return { ok: false, error: 'Requested plan is unavailable.' };
  }

  try {
    const provider = getBillingProvider(parsed.data.provider);
    const checkout = await provider.createCheckout(
      {
        tenantId,
        tenantSlug: tenantRow.slug as string,
        tenantName: tenantRow.name as string,
        actorUserId: user.id,
      },
      {
        id: planRow.id as string,
        code: planRow.code as PlanCode,
        name: planRow.name as string,
        price: Number(planRow.price ?? 0),
        currency: (planRow.currency as string) || 'USD',
      },
      { manualReference: parsed.data.manualReference ?? null }
    );

    revalidatePath(`/app/${tenantRow.slug as string}/billing`);
    return {
      ok: true,
      data: {
        url: checkout.url,
        requestId: checkout.requestId,
        provider: provider.id,
        instructions: checkout.instructions ?? null,
      },
    };
  } catch (err) {
    logServerEvent('error', 'billing.checkout.create_failed', {
      tenantId,
      planCode: parsed.data.planCode,
    });
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to start billing request.',
    };
  }
}

const manualActivationSchema = z.object({
  tenantSlug: z.string().trim().min(2).max(120),
  planCode: z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{1,39}$/),
  requestId: z.string().trim().max(120).optional(),
  manualReference: z.string().trim().min(2).max(200).optional(),
  periodDays: z.number().int().min(1).max(366).default(30),
});

export async function activateManualBillingAction(
  rawInput: unknown
): Promise<
  BillingActionResult<{ planCode: PlanCode; currentPeriodEnd: string; manualReference: string }>
> {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, error: 'Authentication required.' };
  }

  const parsed = manualActivationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid manual activation request.' };
  }

  const { data: isPlatformAdmin, error: adminCheckErr } = await supabase.rpc('is_platform_admin');

  if (adminCheckErr || isPlatformAdmin !== true) {
    return {
      ok: false,
      error: 'Only a Super Admin can manually activate subscriptions after payment verification.',
    };
  }

  const adminClient = createAdminClient();
  const { data: tenantRow } = await adminClient
    .from('tenants')
    .select('id, slug, status')
    .eq('slug', parsed.data.tenantSlug)
    .eq('status', 'active')
    .maybeSingle();

  if (!tenantRow) {
    return { ok: false, error: 'Target active workspace not found.' };
  }

  const { data: planRow } = await adminClient
    .from('plans')
    .select('id, code, name')
    .eq('code', parsed.data.planCode)
    .eq('active', true)
    .maybeSingle();

  if (!planRow) {
    return { ok: false, error: 'Target plan not found.' };
  }

  const now = new Date();
  const periodStartIso = now.toISOString();
  const periodEndIso = new Date(
    now.getTime() + parsed.data.periodDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const effectiveManualReference =
    parsed.data.manualReference?.trim() ||
    (parsed.data.requestId?.trim()
      ? `REQ-${parsed.data.requestId.trim().slice(0, 8)}`
      : `MANUAL-${periodStartIso.slice(0, 10)}`);

  const tenantId = tenantRow.id as string;

  const { error: updateErr } = await adminClient
    .from('subscriptions')
    .upsert(
      {
        tenant_id: tenantId,
        plan_id: planRow.id as string,
        provider: 'manual',
        status: 'active',
        current_period_start: periodStartIso,
        current_period_end: periodEndIso,
        cancel_at_period_end: false,
        grace_until: null,
        manual_reference: effectiveManualReference,
        updated_at: periodStartIso,
      },
      { onConflict: 'tenant_id' }
    );

  if (updateErr) {
    return { ok: false, error: 'Failed activating subscription.' };
  }

  const { error: auditErr } = await adminClient.from('audit_logs').insert({
    actor_user_id: user.id,
    tenant_id: tenantId,
    action: 'billing.manual_activated',
    target_type: 'subscription',
    target_id: tenantId,
    metadata: {
      plan_id: planRow.id,
      plan_code: planRow.code,
      plan_name: planRow.name,
      request_id: parsed.data.requestId ?? null,
      manual_reference: effectiveManualReference,
      provider: 'manual',
      status: 'active',
      current_period_start: periodStartIso,
      current_period_end: periodEndIso,
    },
  });

  if (auditErr) {
    logServerEvent('error', 'billing.manual_activated.audit_failed', {
      tenantId,
      code: auditErr.code ?? 'unknown',
    });
    return { ok: false, error: 'Subscription updated, but audit logging failed.' };
  }

  revalidatePath(`/app/${tenantRow.slug as string}/billing`);
  revalidatePath('/admin/subscriptions');
  revalidatePath('/settings/workspace');
  revalidatePath('/dashboard');

  return {
    ok: true,
    data: {
      planCode: planRow.code as PlanCode,
      currentPeriodEnd: periodEndIso,
      manualReference: effectiveManualReference,
    },
  };
}
