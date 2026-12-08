import 'server-only';
import {
  formatPlanPrice,
  normalizePlanRow,
  type NormalizedPlan,
} from './normalize';
import { createAnonClient } from '../supabase/anon';

const FREE_PLAN_CODES = new Set(['free', 'trial']);

export function isFreePlan(plan: Pick<NormalizedPlan, 'code' | 'name'>): boolean {
  const normalizedCode = plan.code.toLowerCase().trim();
  const normalizedName = plan.name.toLowerCase().trim();
  return FREE_PLAN_CODES.has(normalizedCode) || normalizedName.includes('free');
}

export function formatPublicPlanPrice(plan: NormalizedPlan): {
  priceLabel: string;
  cadenceLabel: string | null;
  isPilotContact: boolean;
} {
  if (plan.priceMinor > 0) {
    return {
      priceLabel: formatPlanPrice(plan.priceMinor, plan.currency),
      cadenceLabel: 'per month',
      isPilotContact: false,
    };
  }

  if (isFreePlan(plan)) {
    return {
      priceLabel: 'Free',
      cadenceLabel: 'per month',
      isPilotContact: false,
    };
  }

  return {
    priceLabel: 'Contact us for pilot pricing',
    cadenceLabel: null,
    isPilotContact: true,
  };
}

export async function getPublicActivePlans(): Promise<NormalizedPlan[]> {
  const anon = createAnonClient();
  if (!anon) {
    return [];
  }

  try {
    const { data, error } = await anon
      .from('plans')
      .select('*')
      .eq('active', true);

    if (error || !data) {
      return [];
    }

    return data
      .map((row) => normalizePlanRow(row as unknown as Record<string, unknown>))
      .sort(
        (a, b) =>
          a.priceMinor - b.priceMinor ||
          a.limits.leads_per_month - b.limits.leads_per_month ||
          a.name.localeCompare(b.name)
      );
  } catch {
    return [];
  }
}
