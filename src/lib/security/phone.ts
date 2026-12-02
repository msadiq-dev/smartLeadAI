export type PhoneNormalizationResult =
  | { valid: true; e164: string }
  | { valid: false; error: string };

/**
 * Normalizes phone numbers into E.164 format.
 * Supports Pakistan mobile/landline formats (03xx-xxxxxxx, 042-xxxxxxxx, 0092..., +92...)
 * as well as standard international E.164 numbers.
 */
export function normalizePhoneToE164(
  rawPhone: string | null | undefined
): PhoneNormalizationResult {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, error: 'Phone number is empty' };
  }

  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { valid: false, error: 'Phone number is empty' };
  }

  // Allow digits, leading +, and common separators (spaces, dashes, parentheses, dots)
  if (!/^[+\d\s\-().]+$/.test(trimmed)) {
    return { valid: false, error: 'Phone number contains invalid characters' };
  }

  // Strip visual separators
  let cleaned = trimmed.replace(/[\s\-().]/g, '');

  // '+' may only appear as the first character
  if (cleaned.indexOf('+', 1) !== -1) {
    return { valid: false, error: 'Invalid plus sign placement in phone number' };
  }

  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  } else if (!cleaned.startsWith('+')) {
    // Pakistan local mobile (03xxxxxxxxx -> +923xxxxxxxxx) or local landline (0[1-9]... -> +92...)
    if (/^03\d{9}$/.test(cleaned)) {
      cleaned = `+92${cleaned.slice(1)}`;
    } else if (/^0[1-9]\d{8,10}$/.test(cleaned)) {
      cleaned = `+92${cleaned.slice(1)}`;
    } else if (/^923\d{9}$/.test(cleaned) || /^92[1-9]\d{8,10}$/.test(cleaned)) {
      cleaned = `+${cleaned}`;
    } else {
      return {
        valid: false,
        error: 'Enter a valid Pakistani number (e.g. 0300-1234567) or international E.164 (+92...)',
      };
    }
  }

  // Reject malformed +920... trunk prefix after country code
  if (/^\+920/.test(cleaned)) {
    return {
      valid: false,
      error: 'Remove the leading 0 after +92 (e.g. +923001234567)',
    };
  }

  // Strict Pakistan mobile length check (+923 followed by 9 digits)
  if (/^\+923/.test(cleaned) && !/^\+923\d{9}$/.test(cleaned)) {
    return {
      valid: false,
      error: 'Pakistani mobile numbers must have 10 digits after +92 (e.g. +923001234567)',
    };
  }

  // General E.164 bounds: + followed by country code (1-9) and 7 to 15 total digits
  if (!/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return {
      valid: false,
      error: 'Phone number must be a valid international E.164 number',
    };
  }

  return { valid: true, e164: cleaned };
}
