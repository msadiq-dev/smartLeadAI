'use server';

import { revalidatePath } from 'next/cache';
import {
  executeActivateSubscriptionAdmin,
  executeSavePlan,
  executeSetTenantStatus,
  type AdminActionResult,
} from '@/lib/admin/actions-handler';
import type { PlanCode, SubscriptionStatus, TenantStatus } from '@/types/database';

export async function setTenantStatusAdminAction(
  rawInput: unknown
): Promise<AdminActionResult<{ tenantId: string; status: TenantStatus; tenantSlug: string }>> {
  const result = await executeSetTenantStatus(rawInput);
  if (result.ok) {
    revalidatePath('/admin');
    revalidatePath('/admin/tenants');
    revalidatePath('/admin/audit-logs');
    revalidatePath(`/app/${result.data.tenantSlug}/billing`);
  }
  return result;
}

export async function savePlanAdminAction(
  rawInput: unknown
): Promise<AdminActionResult<{ planId: string; code: PlanCode; mode: 'created' | 'updated' }>> {
  const result = await executeSavePlan(rawInput);
  if (result.ok) {
    revalidatePath('/admin');
    revalidatePath('/admin/plans');
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin/audit-logs');
    revalidatePath('/pricing');
  }
  return result;
}

export async function activateSubscriptionAdminAction(
  rawInput: unknown
): Promise<
  AdminActionResult<{
    tenantId: string;
    tenantSlug: string;
    planCode: PlanCode;
    status: SubscriptionStatus;
  }>
> {
  const result = await executeActivateSubscriptionAdmin(rawInput);
  if (result.ok) {
    revalidatePath('/admin');
    revalidatePath('/admin/subscriptions');
    revalidatePath('/admin/tenants');
    revalidatePath('/admin/audit-logs');
    revalidatePath(`/app/${result.data.tenantSlug}/billing`);
    revalidatePath('/dashboard');
  }
  return result;
}
