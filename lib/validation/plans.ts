import { z } from 'zod';

export const planLimitsSchema = z.object({
  leads_per_month: z.coerce
    .number()
    .int('Leads per month must be a whole number.')
    .min(0, 'Leads per month cannot be negative.')
    .max(10_000_000, 'Leads per month is too large.'),
  ai_calls_per_month: z.coerce
    .number()
    .int('AI calls per month must be a whole number.')
    .min(0, 'AI calls per month cannot be negative.')
    .max(10_000_000, 'AI calls per month is too large.'),
  emails_per_month: z.coerce
    .number()
    .int('Emails per month must be a whole number.')
    .min(0, 'Emails per month cannot be negative.')
    .max(10_000_000, 'Emails per month is too large.'),
  staff_seats: z.coerce
    .number()
    .int('Staff seats must be a whole number.')
    .min(1, 'Staff seats must be at least 1.')
    .max(10_000, 'Staff seats is too large.'),
});

export type PlanLimitsInput = z.infer<typeof planLimitsSchema>;

export const updatePlanSchema = z.object({
  planId: z.string().uuid('Invalid plan ID.'),
  name: z
    .string()
    .trim()
    .min(1, 'Plan name is required.')
    .max(100, 'Plan name must be 100 characters or fewer.'),
  price_minor: z.coerce
    .number()
    .int('Price must be a whole minor-unit integer.')
    .min(0, 'Price cannot be negative.')
    .max(1_000_000_000, 'Price is too large.'),
  active: z.boolean(),
  limits: planLimitsSchema,
});

export const activatePlanSchema = z.object({
  tenantId: z.string().uuid('Invalid tenant ID.'),
  planCode: z
    .string()
    .trim()
    .min(1, 'Please select a plan.')
    .max(64, 'Plan code is too long.'),
  days: z.coerce
    .number()
    .int('Duration must be a whole number of days.')
    .min(1, 'Duration must be at least 1 day.')
    .max(3650, 'Duration cannot exceed 3,650 days.'),
});

export const requestUpgradeSchema = z.object({
  requestedPlanCode: z
    .string()
    .trim()
    .max(64, 'Plan code is too long.')
    .optional()
    .default(''),
  note: z
    .string()
    .trim()
    .max(1000, 'Note must be 1,000 characters or fewer.')
    .optional()
    .default(''),
});
