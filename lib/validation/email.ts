import { z } from 'zod';

export const sendReplyEmailSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID.'),
  subject: z
    .string()
    .trim()
    .min(1, 'Subject is required.')
    .max(200, 'Subject must be 200 characters or fewer.')
    .refine(
      (val) => !/[\r\n]/.test(val),
      'Subject cannot contain line breaks.'
    ),
  bodyText: z
    .string()
    .trim()
    .min(1, 'Please enter an email message before sending.')
    .max(10000, 'Email message must be 10,000 characters or fewer.'),
  replyLanguage: z.enum(['en', 'ur', 'roman_ur']).optional(),
});

export const unsubscribeRequestSchema = z.object({
  token: z
    .string()
    .trim()
    .min(10, 'Missing unsubscribe token.')
    .max(1024, 'Invalid unsubscribe token.'),
});
