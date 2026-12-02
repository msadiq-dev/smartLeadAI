import { z } from 'zod';
import { SUPPORTED_LANGUAGES } from '@/lib/validation/workspace';
import { LEAD_PRIORITIES } from '@/lib/leads/lifecycle';

export const KNOWLEDGE_CATEGORIES = [
  'faq',
  'service',
  'property_info',
  'policy',
] as const;

export const knowledgeItemSchema = z.object({
  id: z.string().uuid('Invalid knowledge item ID').optional(),
  category: z.enum(KNOWLEDGE_CATEGORIES),
  question: z
    .string()
    .trim()
    .min(2, 'Question / title must be at least 2 characters')
    .max(500, 'Question / title must be 500 characters or fewer'),
  answer: z
    .string()
    .trim()
    .min(2, 'Answer / details must be at least 2 characters')
    .max(4000, 'Answer / details must be 4000 characters or fewer'),
  approved: z.boolean().default(false),
});

export const aiSettingsSchema = z.object({
  aiEnabled: z.boolean(),
  notifyEmail: z
    .string()
    .trim()
    .email('Enter a valid notification email address')
    .max(254, 'Notification email must be 254 characters or fewer')
    .optional()
    .or(z.literal('')),
  followupEnabled: z.boolean().optional(),
  delayHours: z.coerce
    .number()
    .int('Follow-up delay must be a whole number of hours')
    .min(1, 'Follow-up delay must be at least 1 hour')
    .max(720, 'Follow-up delay cannot exceed 720 hours (30 days)')
    .optional(),
});

export const runQualificationSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  replyLanguageOverride: z.enum(SUPPORTED_LANGUAGES).nullable().optional(),
});

export const updateLeadAiAnalysisSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  analysisId: z.string().uuid('Invalid analysis ID'),
  summary: z
    .string()
    .trim()
    .min(2, 'Summary must be at least 2 characters')
    .max(2000, 'Summary must be 2000 characters or fewer'),
  priority: z.enum(LEAD_PRIORITIES),
  suggestedReply: z
    .string()
    .trim()
    .max(2000, 'Suggested reply must be 2000 characters or fewer')
    .nullable(),
  requiresReview: z.boolean(),
});
