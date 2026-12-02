import { describe, expect, it } from 'vitest';
import { createWorkspaceSchema } from '@/lib/validation/workspace';

describe('Workspace onboarding validation schema', () => {
  it('accepts valid Pakistan real estate agency workspace defaults', () => {
    const result = createWorkspaceSchema.safeParse({
      name: 'Crescent Estate & Builders',
      businessType: 'real_estate',
      timezone: 'Asia/Karachi',
      supportEmail: 'leads@crescent.pk',
    });

    expect(result.success).toBe(true);
  });

  it('accepts empty optional supportEmail', () => {
    const result = createWorkspaceSchema.safeParse({
      name: 'Lahore Prime Homes',
      businessType: 'property_developer',
      timezone: 'Asia/Karachi',
      supportEmail: '',
    });

    expect(result.success).toBe(true);
  });

  it('rejects short workspace names, invalid business types, and invalid emails', () => {
    expect(
      createWorkspaceSchema.safeParse({
        name: 'A',
        businessType: 'real_estate',
        timezone: 'Asia/Karachi',
      }).success
    ).toBe(false);

    expect(
      createWorkspaceSchema.safeParse({
        name: 'Valid Name',
        businessType: 'invalid_type',
        timezone: 'Asia/Karachi',
      }).success
    ).toBe(false);

    expect(
      createWorkspaceSchema.safeParse({
        name: 'Valid Name',
        businessType: 'real_estate',
        timezone: 'Asia/Karachi',
        supportEmail: 'not-an-email',
      }).success
    ).toBe(false);
  });
});
