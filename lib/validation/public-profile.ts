import { z } from 'zod';

const RESERVED_AGENCY_SLUGS = new Set([
  'admin',
  'api',
  'app',
  'auth',
  'blog',
  'contact',
  'f',
  'faq',
  'features',
  'forgot-password',
  'login',
  'pricing',
  'privacy',
  'reset-password',
  'robots',
  'signup',
  'sitemap',
  'terms',
  'unsubscribe',
]);

export function normalizeAgencySlug(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatTelHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return null;
  }
  return `tel:${hasPlus ? '+' : ''}${digits}`;
}

export const publicProfileSchema = z.object({
  slug: z
    .string()
    .trim()
    .transform(normalizeAgencySlug)
    .refine((val) => val.length >= 2 && val.length <= 80, {
      message: 'Slug must be between 2 and 80 characters.',
    })
    .refine((val) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(val), {
      message: 'Slug may only contain lowercase letters, numbers, and hyphens.',
    })
    .refine((val) => !RESERVED_AGENCY_SLUGS.has(val), {
      message: 'That slug is reserved. Please choose another.',
    }),
  headline: z
    .string()
    .trim()
    .max(120, 'Headline must be 120 characters or fewer.')
    .default(''),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must be 2,000 characters or fewer.')
    .default(''),
  city: z
    .string()
    .trim()
    .max(80, 'City name must be 80 characters or fewer.')
    .default(''),
  areas_served: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(50, 'Each service area must be 50 characters or fewer.')
    )
    .max(20, 'You can list up to 20 service areas.')
    .default([]),
  public_phone: z
    .string()
    .trim()
    .max(30, 'Public phone must be 30 characters or fewer.')
    .default(''),
  website_url: z
    .string()
    .trim()
    .max(255, 'Website URL must be 255 characters or fewer.')
    .refine((val) => !val || isSafeHttpUrl(val) !== null, {
      message: 'Website URL must start with http:// or https://.',
    })
    .default(''),
  published: z.boolean().default(false),
});

export type PublicProfileInput = z.infer<typeof publicProfileSchema>;
