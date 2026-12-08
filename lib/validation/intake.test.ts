import { describe, expect, it } from 'vitest';
import {
  normalizePhoneToE164PK,
  publicIntakeSchema,
} from './intake';

describe('normalizePhoneToE164PK', () => {
  it('normalizes Pakistani mobile numbers into E.164 format', () => {
    expect(normalizePhoneToE164PK('0300 1234567')).toEqual({
      ok: true,
      phone: '+923001234567',
    });
    expect(normalizePhoneToE164PK('0300-1234567')).toEqual({
      ok: true,
      phone: '+923001234567',
    });
    expect(normalizePhoneToE164PK('03001234567')).toEqual({
      ok: true,
      phone: '+923001234567',
    });
    expect(normalizePhoneToE164PK('03219876543')).toEqual({
      ok: true,
      phone: '+923219876543',
    });
    expect(normalizePhoneToE164PK('+92 333 1112233')).toEqual({
      ok: true,
      phone: '+923331112233',
    });
  });

  it('allows empty optional phone values', () => {
    expect(normalizePhoneToE164PK('')).toEqual({ ok: true, phone: null });
    expect(normalizePhoneToE164PK('   ')).toEqual({ ok: true, phone: null });
    expect(normalizePhoneToE164PK(null)).toEqual({ ok: true, phone: null });
  });

  it('rejects invalid phone numbers', () => {
    const res = normalizePhoneToE164PK('12345');
    expect(res.ok).toBe(false);
  });
});

describe('publicIntakeSchema', () => {
  const validPayload = {
    formId: 'form_abc123',
    name: 'Bilal Ahmed',
    email: 'bilal@example.com',
    phone: '0300 1234567',
    inquiry: 'Looking for a 10 marla house in DHA Phase 6.',
    preferredLanguage: 'roman_urdu' as const,
    consent: true as const,
    turnstileToken: 'token-123',
    companyWebsite: '',
  };

  it('accepts a valid inquiry submission', () => {
    const res = publicIntakeSchema.safeParse(validPayload);
    expect(res.success).toBe(true);
  });

  it('requires consent to be strictly true', () => {
    const res = publicIntakeSchema.safeParse({
      ...validPayload,
      consent: false,
    });
    expect(res.success).toBe(false);
  });

  it('enforces name, email, and inquiry bounds', () => {
    expect(
      publicIntakeSchema.safeParse({
        ...validPayload,
        name: 'a'.repeat(201),
      }).success
    ).toBe(false);

    expect(
      publicIntakeSchema.safeParse({
        ...validPayload,
        email: 'not-an-email',
      }).success
    ).toBe(false);

    expect(
      publicIntakeSchema.safeParse({
        ...validPayload,
        inquiry: 'x'.repeat(5001),
      }).success
    ).toBe(false);
  });
});
