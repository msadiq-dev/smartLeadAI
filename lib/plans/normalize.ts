import type { PlanLimitsInput } from '@/lib/validation/plans';

export interface NormalizedPlan {
  id: string;
  code: string;
  name: string;
  priceMinor: number;
  currency: string;
  active: boolean;
  limits: PlanLimitsInput;
  createdAt: string;
}

function toInt(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed);
    }
  }
  return fallback;
}

export function extractFullPlanLimits(limitsJson: unknown): PlanLimitsInput {
  if (!limitsJson || typeof limitsJson !== 'object' || Array.isArray(limitsJson)) {
    return {
      leads_per_month: 0,
      ai_calls_per_month: 0,
      emails_per_month: 0,
      staff_seats: 1,
    };
  }

  const obj = limitsJson as Record<string, unknown>;
  return {
    leads_per_month: toInt(
      obj.leads_per_month ?? obj.leads ?? obj.monthly_leads ?? obj.max_leads,
      0
    ),
    ai_calls_per_month: toInt(
      obj.ai_calls_per_month ??
        obj.ai_calls ??
        obj.monthly_ai_calls ??
        obj.max_ai_calls,
      0
    ),
    emails_per_month: toInt(
      obj.emails_per_month ?? obj.emails ?? obj.monthly_emails ?? obj.max_emails,
      0
    ),
    staff_seats: Math.max(
      1,
      toInt(obj.staff_seats ?? obj.seats ?? obj.members, 1)
    ),
  };
}

export function normalizePlanRow(raw: Record<string, unknown>): NormalizedPlan {
  const id = typeof raw.id === 'string' ? raw.id : '';
  const code =
    typeof raw.code === 'string' && raw.code.trim()
      ? raw.code.trim()
      : typeof raw.slug === 'string' && raw.slug.trim()
        ? raw.slug.trim()
        : id;
  const name =
    typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : code;
  const priceMinor = toInt(raw.price_minor ?? raw.price_minor_units, 0);
  const currency =
    typeof raw.currency === 'string' && raw.currency.trim()
      ? raw.currency.trim().toUpperCase()
      : 'PKR';
  const active = raw.active !== false;
  const createdAt =
    typeof raw.created_at === 'string' ? raw.created_at : new Date().toISOString();

  return {
    id,
    code,
    name,
    priceMinor,
    currency,
    active,
    limits: extractFullPlanLimits(raw.limits),
    createdAt,
  };
}

export function formatPlanPrice(priceMinor: number, currency = 'PKR'): string {
  if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
    return 'Free';
  }
  const majorAmount = priceMinor / 100;
  try {
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: currency || 'PKR',
      minimumFractionDigits: Number.isInteger(majorAmount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(majorAmount);
  } catch {
    return `${currency || 'PKR'} ${majorAmount.toLocaleString('en-PK')}`;
  }
}
