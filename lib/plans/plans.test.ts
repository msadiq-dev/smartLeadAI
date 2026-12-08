import { describe, expect, it } from 'vitest';
import {
  activatePlanSchema,
  planLimitsSchema,
  updatePlanSchema,
} from '../validation/plans';
import { formatPlanPrice, normalizePlanRow } from './normalize';

describe('plan validation and normalization', () => {
  it('validates plan limits JSON with all four required keys', () => {
    const valid = planLimitsSchema.safeParse({
      leads_per_month: 500,
      ai_calls_per_month: 1000,
      emails_per_month: 800,
      staff_seats: 5,
    });
    expect(valid.success).toBe(true);

    const missingSeats = planLimitsSchema.safeParse({
      leads_per_month: 500,
      ai_calls_per_month: 1000,
      emails_per_month: 800,
      staff_seats: 0,
    });
    expect(missingSeats.success).toBe(false);
  });

  it('normalizes plans using code/price_minor and formats currency cleanly', () => {
    const plan = normalizePlanRow({
      id: '11111111-1111-4111-8111-111111111111',
      code: 'growth',
      name: 'Growth',
      price_minor: 950000,
      currency: 'PKR',
      active: true,
      limits: {
        leads_per_month: 500,
        ai_calls_per_month: 1000,
        emails_per_month: 1000,
        staff_seats: 5,
      },
      created_at: '2026-12-01T00:00:00Z',
    });

    expect(plan.code).toBe('growth');
    expect(plan.priceMinor).toBe(950000);
    expect(plan.limits.staff_seats).toBe(5);
    expect(formatPlanPrice(0, 'PKR')).toBe('Free');
    expect(formatPlanPrice(950000, 'PKR')).toContain('9,500');
  });

  it('validates activate_plan and update_plan payloads', () => {
    expect(
      activatePlanSchema.safeParse({
        tenantId: '11111111-1111-4111-8111-111111111111',
        planCode: 'pro',
        days: 30,
      }).success
    ).toBe(true);

    expect(
      activatePlanSchema.safeParse({
        tenantId: 'not-a-uuid',
        planCode: 'pro',
        days: 0,
      }).success
    ).toBe(false);

    expect(
      updatePlanSchema.safeParse({
        planId: '11111111-1111-4111-8111-111111111111',
        name: 'Starter',
        price_minor: 0,
        active: true,
        limits: {
          leads_per_month: 50,
          ai_calls_per_month: 50,
          emails_per_month: 50,
          staff_seats: 2,
        },
      }).success
    ).toBe(true);
  });
});
