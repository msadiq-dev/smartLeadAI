import { normalizePhoneToE164 } from '@/lib/security/phone';
import type { LeadStatus } from '@/types/database';

export const WHATSAPP_MAX_MESSAGE_CHARS = 1500;
export const MAILTO_MAX_SUBJECT_CHARS = 200;
export const MAILTO_MAX_BODY_CHARS = 1500;

export type ReplyBuilderResult =
  | { ok: true; url: string; messageLength: number; cappedMessage: string }
  | { ok: false; error: string };

function stripHeaderControlChars(value: string): string {
  // Strip CR, LF, NUL, and ASCII control characters to prevent mailto header injection
  return value.replace(/[\r\n\u0000-\u001F\u007F]+/g, ' ').trim();
}

export function buildWhatsAppClickToChatUrl(params: {
  phone: string | null | undefined;
  message: string;
  leadStatus: LeadStatus;
  isEmailSuppressed?: boolean;
}): ReplyBuilderResult {
  if (params.leadStatus === 'unsubscribed' || params.isEmailSuppressed) {
    return {
      ok: false,
      error: 'This lead opted out ("Do not contact"). Outbound WhatsApp replies are blocked.',
    };
  }

  const rawPhone = params.phone?.trim();
  if (!rawPhone) {
    return {
      ok: false,
      error: 'No phone number is saved for this lead. Add an E.164 phone number first.',
    };
  }

  const normalized = normalizePhoneToE164(rawPhone);
  if (!normalized.valid) {
    return {
      ok: false,
      error: `Phone number cannot be used for WhatsApp: ${normalized.error}`,
    };
  }

  const digitsOnly = normalized.e164.replace(/\D/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    return {
      ok: false,
      error: 'Phone number must have between 7 and 15 digits for WhatsApp click-to-chat.',
    };
  }

  const trimmed = params.message.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Enter a reply message before opening WhatsApp.',
    };
  }

  const cappedMessage = trimmed.slice(0, WHATSAPP_MAX_MESSAGE_CHARS);
  const encodedText = encodeURIComponent(cappedMessage);
  const candidate = `https://wa.me/${digitsOnly}?text=${encodedText}`;

  const parsed = new URL(candidate);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'wa.me') {
    return {
      ok: false,
      error: 'Generated WhatsApp host failed security validation.',
    };
  }

  return {
    ok: true,
    url: parsed.toString(),
    messageLength: cappedMessage.length,
    cappedMessage,
  };
}

export function buildMailtoUrl(params: {
  email: string | null | undefined;
  subject: string;
  body: string;
  leadStatus: LeadStatus;
  isEmailSuppressed?: boolean;
}): ReplyBuilderResult {
  if (params.leadStatus === 'unsubscribed' || params.isEmailSuppressed) {
    return {
      ok: false,
      error: 'This lead opted out or is suppressed. Email replies are blocked.',
    };
  }

  const cleanEmail = stripHeaderControlChars(params.email ?? '').toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return {
      ok: false,
      error: 'No valid email address is saved for this lead.',
    };
  }

  const cleanBody = params.body.trim().slice(0, MAILTO_MAX_BODY_CHARS);
  if (!cleanBody) {
    return {
      ok: false,
      error: 'Enter a reply message before opening your email client.',
    };
  }

  const cleanSubject =
    stripHeaderControlChars(params.subject).slice(0, MAILTO_MAX_SUBJECT_CHARS) ||
    'Following up on your inquiry';

  const url = `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(
    cleanSubject
  )}&body=${encodeURIComponent(cleanBody)}`;

  return {
    ok: true,
    url,
    messageLength: cleanBody.length,
    cappedMessage: cleanBody,
  };
}
