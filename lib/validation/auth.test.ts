import { describe, expect, it } from 'vitest';
import { getSafeRedirectPath, signUpSchema } from './auth';

describe('getSafeRedirectPath', () => {
  it('allows relative app paths', () => {
    expect(getSafeRedirectPath('/app')).toBe('/app');
    expect(getSafeRedirectPath('/app/leads?status=new')).toBe(
      '/app/leads?status=new'
    );
  });

  it('rejects protocol-relative or external URLs', () => {
    expect(getSafeRedirectPath('//evil.com')).toBe('/app');
    expect(getSafeRedirectPath('https://evil.com')).toBe('/app');
    expect(getSafeRedirectPath('/\\evil.com')).toBe('/app');
    expect(getSafeRedirectPath(undefined)).toBe('/app');
  });
});

describe('signUpSchema', () => {
  it('accepts valid signup input', () => {
    const result = signUpSchema.safeParse({
      displayName: 'Ahmed Khan',
      email: 'Ahmed@Agency.pk ',
      password: 'strongpassword123',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('ahmed@agency.pk');
    }
  });

  it('rejects short passwords', () => {
    const result = signUpSchema.safeParse({
      displayName: 'Ahmed',
      email: 'ahmed@agency.pk',
      password: '123',
    });
    expect(result.success).toBe(false);
  });
});
