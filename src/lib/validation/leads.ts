import { z } from 'zod';
import { LEAD_STATUSES } from '@/lib/leads/lifecycle';
import { SUPPORTED_LANGUAGES } from '@/lib/validation/workspace';
import { normalizePhoneToE164 } from '@/lib/security/phone';

const requiredEmailSchema = z
  .string()
  .trim()
  .min(1, 'Email address is required')
  .max(254, 'Email is too long')
  .email('Enter a valid email address');

export const publicLeadIntakeSchema = z
  .object({
    publicKey: z
      .string()
      .trim()
      .min(4, 'Invalid form reference')
      .max(80, 'Invalid form reference'),
    name: z
      .string()
      .trim()
      .min(1, 'Please enter your name')
      .max(200, 'Name must be 200 characters or fewer'),
    email: requiredEmailSchema,
    phone: z.string().trim().max(40, 'Phone number is too long').optional().or(z.literal('')),
    inquiry: z
      .string()
      .trim()
      .min(5, 'Please describe your inquiry (at least 5 characters)')
      .max(5000, 'Inquiry must be 5000 characters or fewer'),
    consent: z.literal(true, {
      message: 'You must agree to be contacted regarding this inquiry',
    }),
    preferredLanguage: z.enum(SUPPORTED_LANGUAGES).optional().or(z.literal('')),
    turnstileToken: z
      .string()
      .trim()
      .min(1, 'Verification challenge is required')
      .max(4096),
    // Hidden honeypot field: must remain empty
    website: z.string().max(256).optional().default(''),
  })
  .superRefine((data, ctx) => {
    const hasPhone = Boolean(data.phone && data.phone.trim().length > 0);
    if (hasPhone) {
      const normalized = normalizePhoneToE164(data.phone);
      if (!normalized.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['phone'],
          message: normalized.error,
        });
      }
    }
  });

export const manualLeadSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name is required')
      .max(200, 'Name must be 200 characters or fewer'),
    email: requiredEmailSchema,
    phone: z.string().trim().max(40, 'Phone number is too long').optional().or(z.literal('')),
    inquiry: z
      .string()
      .trim()
      .min(3, 'Please enter inquiry details')
      .max(5000, 'Inquiry must be 5000 characters or fewer'),
    consentText: z.string().trim().max(500).optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    const hasPhone = Boolean(data.phone && data.phone.trim().length > 0);
    if (hasPhone) {
      const normalized = normalizePhoneToE164(data.phone);
      if (!normalized.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['phone'],
          message: normalized.error,
        });
      }
    }
  });

export const updateLeadStatusSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  status: z.enum(LEAD_STATUSES),
});

export const assignLeadSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  assignedTo: z.string().uuid('Invalid member ID').nullable(),
});

export const addLeadNoteSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  body: z
    .string()
    .trim()
    .min(1, 'Please enter a note')
    .max(4000, 'Note must be 4000 characters or fewer'),
});

export const updatePublicFormSchema = z.object({
  formId: z.string().uuid('Invalid form ID'),
  active: z.boolean(),
  allowedOriginsText: z.string().max(2000).default(''),
  successMessage: z.string().trim().max(500).optional().or(z.literal('')),
});

export function parseAllowedOrigins(rawText: string): {
  valid: true;
  origins: string[];
} | {
  valid: false;
  error: string;
} {
  const parts = rawText
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const normalized: string[] = [];
  for (const part of parts) {
    try {
      const url = new URL(part);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return { valid: false, error: `Invalid protocol for origin: ${part}` };
      }
      if (url.pathname !== '/' || url.search || url.hash) {
        return {
          valid: false,
          error: `Origin must not include a path or query string (e.g. https://agency.pk): ${part}`,
        };
      }
      const origin = url.origin.toLowerCase();
      if (!normalized.includes(origin)) {
        normalized.push(origin);
      }
    } catch {
      return { valid: false, error: `Invalid origin URL: ${part}` };
    }
  }

  return { valid: true, origins: normalized };
}
