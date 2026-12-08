'use server';

import { revalidatePath } from 'next/cache';
import { getSuperAdminSession } from '@/lib/admin/auth';
import { getSafeErrorMessage } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { activatePlanSchema, updatePlanSchema } from '@/lib/validation/plans';

export interface ActivatePlanActionResult {
  ok: boolean;
  message: string;
  auditEntry?: {
    id: string;
    action: string;
    details: unknown;
    created_at: string;
  } | null;
}

export async function activateTenantPlanAction(input: {
  tenantId: string;
  planCode: string;
  days: number;
}): Promise<ActivatePlanActionResult> {
  const adminSession = await getSuperAdminSession();
  if (!adminSession) {
    return { ok: false, message: 'Not found.' };
  }

  const parsed = activatePlanSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? 'Invalid plan activation input.',
    };
  }

  // Call rpc('activate_plan') through the signed-in super-admin user's Supabase client
  // because the Postgres function checks profiles.is_super_admin itself.
  const supabase = await createClient();

  let rpcError: { code?: string; message?: string } | null = null;

  const firstAttempt = await supabase.rpc('activate_plan', {
    p_tenant: parsed.data.tenantId,
    p_plan_code: parsed.data.planCode,
    p_days: parsed.data.days,
  });

  if (firstAttempt.error) {
    const isSignatureMismatch =
      firstAttempt.error.code === 'PGRST202' ||
      firstAttempt.error.message?.includes('Could not find the function');

    if (isSignatureMismatch) {
      const secondAttempt = await supabase.rpc('activate_plan', {
        p_tenant_id: parsed.data.tenantId,
        p_plan_code: parsed.data.planCode,
        p_days: parsed.data.days,
      });
      rpcError = secondAttempt.error;
    } else {
      rpcError = firstAttempt.error;
    }
  }

  if (rpcError) {
    return {
      ok: false,
      message: getSafeErrorMessage(rpcError),
    };
  }

  const admin = createAdminClient();
  const { data: latestAudit } = await admin
    .from('audit_logs')
    .select('id, action, details, created_at')
    .eq('tenant_id', parsed.data.tenantId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  revalidatePath('/admin');
  revalidatePath(`/admin/tenants/${parsed.data.tenantId}`);
  revalidatePath('/admin/audit');
  revalidatePath('/app');
  revalidatePath('/app/usage');

  return {
    ok: true,
    message: `Activated plan "${parsed.data.planCode}" for ${parsed.data.days} days.`,
    auditEntry: latestAudit ?? null,
  };
}

export interface UpdatePlanActionResult {
  ok: boolean;
  message: string;
}

export async function updatePlanAction(input: {
  planId: string;
  name: string;
  price_minor: number;
  active: boolean;
  limits: {
    leads_per_month: number;
    ai_calls_per_month: number;
    emails_per_month: number;
    staff_seats: number;
  };
}): Promise<UpdatePlanActionResult> {
  const adminSession = await getSuperAdminSession();
  if (!adminSession) {
    return { ok: false, message: 'Not found.' };
  }

  const parsed = updatePlanSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid plan settings.',
    };
  }

  const admin = createAdminClient();

  const firstUpdate = await admin
    .from('plans')
    .update({
      name: parsed.data.name,
      price_minor: parsed.data.price_minor,
      active: parsed.data.active,
      limits: parsed.data.limits,
    })
    .eq('id', parsed.data.planId)
    .select('id')
    .maybeSingle();

  let updateError = firstUpdate.error;
  let updatedRow = firstUpdate.data;

  if (
    updateError &&
    (updateError.code === '42703' ||
      updateError.code === 'PGRST204' ||
      updateError.message?.includes('price_minor'))
  ) {
    const fallbackUpdate = await admin
      .from('plans')
      .update({
        name: parsed.data.name,
        price_minor_units: parsed.data.price_minor,
        active: parsed.data.active,
        limits: parsed.data.limits,
      })
      .eq('id', parsed.data.planId)
      .select('id')
      .maybeSingle();
    updateError = fallbackUpdate.error;
    updatedRow = fallbackUpdate.data;
  }

  if (updateError || !updatedRow) {
    return {
      ok: false,
      message: updateError
        ? getSafeErrorMessage(updateError)
        : 'Plan not found.',
    };
  }

  await admin.from('audit_logs').insert({
    tenant_id: null,
    actor_user_id: adminSession.userId,
    action: 'plan_updated',
    details: {
      plan_id: parsed.data.planId,
      name: parsed.data.name,
      price_minor: parsed.data.price_minor,
      active: parsed.data.active,
      limits: parsed.data.limits,
    },
  });

  revalidatePath('/admin');
  revalidatePath('/admin/plans');
  revalidatePath('/admin/audit');
  revalidatePath('/app');
  revalidatePath('/app/usage');

  return {
    ok: true,
    message: `Saved changes to "${parsed.data.name}".`,
  };
}
