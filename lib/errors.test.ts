import { describe, expect, it } from 'vitest';
import { getSafeErrorMessage, mapDatabaseError } from './errors';

describe('mapDatabaseError', () => {
  it('maps RLS violations safely', () => {
    const result = mapDatabaseError({
      code: '42501',
      message: 'new row violates row-level security policy for table "leads"',
    });
    expect(result.code).toBe('rls_violation');
    expect(result.message).toBe('You do not have permission to perform this action.');
  });

  it('maps unique violations safely', () => {
    const result = mapDatabaseError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "tenants_slug_key"',
    });
    expect(result.code).toBe('unique_violation');
    expect(result.message).toBe('This record already exists.');
  });

  it('maps domain exceptions from SQL Pack functions', () => {
    expect(mapDatabaseError({ message: 'quota_exceeded' }).code).toBe('quota_exceeded');
    expect(mapDatabaseError({ message: 'consent_required' }).code).toBe('consent_required');
    expect(mapDatabaseError({ message: 'form_not_found' }).code).toBe('form_not_found');
  });

  it('falls back without leaking raw SQL errors', () => {
    const msg = getSafeErrorMessage({
      code: 'XX000',
      message: 'internal postgres crash with table secret_col',
    });
    expect(msg).toBe('Something went wrong. Please try again.');
  });
});
