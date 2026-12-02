import { z } from 'zod';

export const emailSettingsSchema = z.object({
  senderName: z
    .string()
    .trim()
    .min(2, 'Sender name must be at least 2 characters')
    .max(120, 'Sender name must be 120 characters or fewer'),
  replyToEmail: z
    .string()
    .trim()
    .email('Enter a valid reply-to email address')
    .max(254, 'Email address must be 254 characters or fewer'),
  autoSendEnabled: z.boolean(),
});

export const testEmailSchema = z.object({
  senderName: z
    .string()
    .trim()
    .min(2, 'Sender name must be at least 2 characters')
    .max(120, 'Sender name must be 120 characters or fewer'),
  replyToEmail: z
    .string()
    .trim()
    .email('Enter a valid reply-to email address')
    .max(254, 'Email address must be 254 characters or fewer'),
});

export const followupSettingsSchema = z.object({
  followupEnabled: z.boolean(),
  delayHours: z.coerce
    .number()
    .int('Follow-up delay must be a whole number of hours')
    .min(1, 'Follow-up delay must be at least 1 hour')
    .max(720, 'Follow-up delay cannot exceed 720 hours (30 days)'),
  maxFollowups: z.coerce
    .number()
    .int('Maximum follow-ups must be a whole number')
    .min(0, 'Maximum follow-ups must be 0 or greater')
    .max(5, 'Maximum follow-ups cannot exceed 5'),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'staff']),
});
