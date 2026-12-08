import { z } from 'zod';

export const contactFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Please enter your full name.')
    .max(120, 'Name must be 120 characters or fewer.'),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(254, 'Email must be 254 characters or fewer.'),
  phone: z
    .string()
    .trim()
    .max(40, 'Phone number is too long.')
    .optional()
    .default(''),
  company: z
    .string()
    .trim()
    .max(120, 'Agency or business name must be 120 characters or fewer.')
    .optional()
    .default(''),
  message: z
    .string()
    .trim()
    .min(10, 'Please include a short message (at least 10 characters).')
    .max(3000, 'Message must be 3,000 characters or fewer.'),
  turnstileToken: z.string().trim().optional().default(''),
  companyWebsite: z.string().trim().optional().default(''),
});

export type ContactFormInput = z.infer<typeof contactFormSchema>;

export function stripHeaderControlChars(value: string): string {
  return value.replace(/[\r\n\0<>"]+/g, ' ').trim();
}
