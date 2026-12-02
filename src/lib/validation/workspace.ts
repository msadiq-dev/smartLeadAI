import { z } from 'zod';

export const BUSINESS_TYPES = [
  'real_estate',
  'property_developer',
  'rental_agency',
  'service_business',
  'other',
] as const;

export const SUPPORTED_LANGUAGES = ['en', 'ur', 'roman_ur'] as const;

export const COMMON_TIMEZONES = [
  'Asia/Karachi',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Europe/London',
  'America/New_York',
  'UTC',
] as const;

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(120, 'Workspace name must be 120 characters or fewer'),
  businessType: z.enum(BUSINESS_TYPES),
  timezone: z.string().trim().min(2, 'Timezone is required').max(64),
  supportEmail: z
    .string()
    .trim()
    .email('Enter a valid support email address')
    .optional()
    .or(z.literal('')),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;
