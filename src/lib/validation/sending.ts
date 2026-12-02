import { z } from 'zod';
import { BUSINESS_TYPES } from '@/lib/validation/workspace';

export const CONTACT_CHANNELS = ['whatsapp', 'email', 'copy', 'call', 'other'] as const;

export const openReplyClickSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  message: z
    .string()
    .trim()
    .min(1, 'Reply message cannot be empty')
    .max(2000, 'Reply message must be 2000 characters or fewer'),
  subject: z
    .string()
    .trim()
    .max(200, 'Subject must be 200 characters or fewer')
    .optional(),
  aiAnalysisId: z.string().uuid('Invalid AI analysis ID').nullable().optional(),
});

export const markContactedSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  channel: z.enum(CONTACT_CHANNELS),
});

export const leadIdOnlySchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
});

export const scheduleReminderSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  mode: z.enum(['tomorrow_10am', 'in_3_days', 'custom']),
  customIso: z.string().trim().optional(),
});

export const updateWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(120, 'Workspace name must be 120 characters or fewer'),
  businessType: z.enum(BUSINESS_TYPES),
  website: z
    .string()
    .trim()
    .url('Enter a valid website URL (including https://)')
    .max(255)
    .optional()
    .or(z.literal('')),
  timezone: z.string().trim().min(2, 'Timezone is required').max(64),
  supportEmail: z
    .string()
    .trim()
    .email('Enter a valid support email address')
    .optional()
    .or(z.literal('')),
});
