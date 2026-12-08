import { z } from 'zod';

export const BUSINESS_TYPES = [
  { value: 'real_estate', label: 'Real Estate Agency' },
  { value: 'service_business', label: 'Service Business' },
  { value: 'property_management', label: 'Property Management' },
  { value: 'other', label: 'Other Business' },
] as const;

export const DEFAULT_LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'ur', label: 'Urdu' },
  { value: 'roman_urdu', label: 'Roman Urdu' },
] as const;

export const TIMEZONES = [
  { value: 'Asia/Karachi', label: 'Asia/Karachi (PKT, UTC+5)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+4)' },
  { value: 'Asia/Riyadh', label: 'Asia/Riyadh (AST, UTC+3)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'UTC', label: 'UTC' },
] as const;

const BUSINESS_TYPE_VALUES = ['real_estate', 'service_business', 'property_management', 'other'] as const;
const LANGUAGE_VALUES = ['en', 'ur', 'roman_urdu'] as const;

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Business name must be at least 2 characters.')
    .max(100, 'Business name must be 100 characters or fewer.'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Slug must be at least 2 characters.')
    .max(63, 'Slug must be 63 characters or fewer.')
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      'Slug may only contain lowercase letters, numbers, and hyphens (no leading or trailing hyphen).'
    ),
  businessType: z.enum(BUSINESS_TYPE_VALUES).default('real_estate'),
  timezone: z
    .string()
    .trim()
    .min(1, 'Please select a timezone.')
    .max(64, 'Invalid timezone.'),
  defaultLanguage: z.enum(LANGUAGE_VALUES).default('en'),
});

// Converts a business name into a clean lowercase URL slug.
export function slugifyWorkspaceName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}
