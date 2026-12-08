import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { z } from 'zod';
import { getMessages, type Messages } from '../i18n';

export const PREFERRED_LANGUAGES = ['', 'en', 'ur', 'roman_urdu'] as const;
export type PreferredLanguage = (typeof PREFERRED_LANGUAGES)[number];

type LeadFormValidationMessages = Messages['leadForm']['validation'];

const defaultValidationMessages: LeadFormValidationMessages =
  getMessages('en').leadForm.validation;

export function createPublicIntakeSchema(
  messages: LeadFormValidationMessages = defaultValidationMessages
) {
  return z.object({
    formId: z
      .string()
      .trim()
      .min(1, messages.formInvalid)
      .max(128, messages.formInvalid),
    name: z
      .string()
      .trim()
      .min(1, messages.nameRequired)
      .max(200, messages.nameTooLong),
    email: z
      .string()
      .trim()
      .min(1, messages.emailRequired)
      .max(254, messages.emailInvalid)
      .email(messages.emailInvalid),
    phone: z
      .string()
      .trim()
      .max(40, messages.phoneTooLong)
      .optional()
      .default(''),
    inquiry: z
      .string()
      .trim()
      .min(1, messages.inquiryRequired)
      .max(5000, messages.inquiryTooLong),
    preferredLanguage: z
      .enum(PREFERRED_LANGUAGES)
      .optional()
      .default(''),
    consent: z.literal(true, {
      error: messages.consentRequired,
    }),
    turnstileToken: z.string().trim().max(2048).optional().default(''),
    // Honeypot field left hidden from people; bots that fill it are silently ignored.
    companyWebsite: z.string().max(500).optional().default(''),
    locale: z.enum(['en', 'ur']).optional().default('en'),
  });
}

// Shared schema for both the hosted public form and POST /api/leads/intake.
export const publicIntakeSchema = createPublicIntakeSchema();

export type PublicIntakeInput = z.infer<typeof publicIntakeSchema>;

export type PhoneNormalizationResult =
  | { ok: true; phone: string | null }
  | { ok: false; error: string };

// Normalizes local or international phone numbers (defaulting to PK) into E.164 format.
export function normalizePhoneToE164PK(
  rawPhone: string | null | undefined,
  invalidMessage: string = defaultValidationMessages.phoneInvalid
): PhoneNormalizationResult {
  const trimmed = (rawPhone ?? '').trim();
  if (!trimmed) {
    return { ok: true, phone: null };
  }

  const parsed = parsePhoneNumberFromString(trimmed, 'PK');
  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      error: invalidMessage,
    };
  }

  return { ok: true, phone: parsed.number };
}
