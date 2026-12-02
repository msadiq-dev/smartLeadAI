import { normalizePhoneToE164 } from '@/lib/security/phone';

export function normalizeEmail(rawEmail: string | null | undefined): string | null {
  if (!rawEmail) return null;
  const trimmed = rawEmail.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function isValidEmailSyntax(email: string): boolean {
  if (email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizeLeadContacts(params: {
  email?: string | null;
  phone?: string | null;
}):
  | {
      ok: true;
      normalizedEmail: string;
      normalizedPhone: string | null;
    }
  | {
      ok: false;
      errorCode: 'MISSING_EMAIL' | 'INVALID_EMAIL' | 'INVALID_PHONE';
      error: string;
    } {
  const normalizedEmail = normalizeEmail(params.email);
  if (!normalizedEmail) {
    return {
      ok: false,
      errorCode: 'MISSING_EMAIL',
      error: 'A valid email address is required',
    };
  }

  if (!isValidEmailSyntax(normalizedEmail)) {
    return {
      ok: false,
      errorCode: 'INVALID_EMAIL',
      error: 'Enter a valid email address',
    };
  }

  let normalizedPhone: string | null = null;
  if (params.phone && params.phone.trim().length > 0) {
    const phoneResult = normalizePhoneToE164(params.phone);
    if (!phoneResult.valid) {
      return {
        ok: false,
        errorCode: 'INVALID_PHONE',
        error: phoneResult.error,
      };
    }
    normalizedPhone = phoneResult.e164;
  }

  return {
    ok: true,
    normalizedEmail,
    normalizedPhone,
  };
}
