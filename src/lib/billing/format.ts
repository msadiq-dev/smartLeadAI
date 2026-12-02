import type { BillingInterval, PlanCode } from '@/types/database';

export function formatPlanPrice(
  price: number,
  currency: string,
  planCode?: PlanCode,
  interval: BillingInterval = 'month'
): string {
  if (price <= 0) {
    return planCode === 'business' ? 'Custom' : 'Free';
  }
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: price % 1 === 0 ? 0 : 2,
  }).format(price);
  const suffix = interval === 'year' ? ' / yr' : interval === 'custom' ? '' : ' / mo';
  return `${currency} ${formatted}${suffix}`;
}

export function formatLimitNumber(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Unconfigured';
  if (value < 0) return 'Unlimited';
  return new Intl.NumberFormat('en-US').format(value);
}
