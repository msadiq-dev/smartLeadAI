import { z } from 'zod';

export const LEAD_STATUSES = [
  'new',
  'ai_qualified',
  'contacted',
  'follow_up_due',
  'converted',
  'closed_lost',
  'unsubscribed',
] as const;

export const LEAD_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;

export const LEAD_SOURCES = [
  'form',
  'manual',
  'csv',
  'webhook',
  'facebook',
] as const;

export const LEAD_LANGUAGES = ['en', 'ur', 'roman_urdu'] as const;

export const leadListFilterSchema = z.object({
  status: z.string().trim().max(40).optional(),
  source: z.string().trim().max(40).optional(),
  assigned_to: z.string().trim().max(64).optional(),
  priority: z.string().trim().max(40).optional(),
  language: z.string().trim().max(40).optional(),
  q: z.string().trim().max(120).optional(),
  archived: z.enum(['0', '1', 'true', 'false']).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});

export const uuidSchema = z.string().uuid('Invalid lead ID.');

export const addLeadNoteSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  note: z
    .string()
    .trim()
    .min(1, 'Please write a note before saving.')
    .max(2000, 'Note must be 2,000 characters or fewer.'),
});

export const updateLeadStatusSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  status: z.enum(LEAD_STATUSES, {
    error: 'Please select a valid lead status.',
  }),
});

export const updateLeadPrioritySchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  priority: z.enum(LEAD_PRIORITIES, {
    error: 'Please select a valid priority.',
  }),
});

export const updateLeadAssigneeSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  assignedTo: z.union([z.literal(''), z.string().uuid('Invalid team member.')]),
});

export const toggleArchiveLeadSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  archived: z.enum(['true', 'false']),
});

export const MANUAL_SOURCE_DETAILS = ['manual', 'call', 'walk-in'] as const;
export const MANUAL_CONSENT_BASES = [
  'verbal',
  'other',
  'imported_with_consent',
] as const;

export const createManualLeadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name is required.')
    .max(200, 'Name must be 200 characters or fewer.'),
  email: z
    .string()
    .trim()
    .max(254, 'Email address is too long.')
    .refine(
      (val) => val === '' || z.string().email().safeParse(val).success,
      'Please enter a valid email address.'
    )
    .optional()
    .default(''),
  phone: z
    .string()
    .trim()
    .max(40, 'Phone number is too long.')
    .optional()
    .default(''),
  inquiry: z
    .string()
    .trim()
    .max(5000, 'Inquiry must be 5,000 characters or fewer.')
    .optional()
    .default(''),
  sourceDetail: z.enum(MANUAL_SOURCE_DETAILS, {
    error: 'Please select a lead source.',
  }),
  consentBasis: z.enum(MANUAL_CONSENT_BASES, {
    error: 'Please select a consent basis.',
  }),
  language: z.enum(['', ...LEAD_LANGUAGES]).optional().default(''),
});

export const AI_REPLY_LANGUAGES = ['en', 'ur', 'roman_ur'] as const;

export const regenerateLeadReplySchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  replyLanguage: z.enum(AI_REPLY_LANGUAGES, {
    error: 'Please select English, Urdu, or Roman Urdu.',
  }),
});

export const recordWhatsAppClickSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  body: z
    .string()
    .trim()
    .max(4000, 'Message must be 4,000 characters or fewer.'),
});

export const logCopiedReplySchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  body: z
    .string()
    .trim()
    .min(1, 'Reply draft is empty.')
    .max(4000, 'Reply must be 4,000 characters or fewer.'),
});

export const reanalyzeLeadSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
});

// Strip PostgREST .or() filter delimiters and escape LIKE wildcards so search text is safe.
export function sanitizeSearchForIlike(raw: string): string {
  return raw
    .trim()
    .slice(0, 100)
    .replace(/[,()\\]/g, ' ')
    .replace(/[%_]/g, (ch) => `\\${ch}`)
    .replace(/\s+/g, ' ')
    .trim();
}
