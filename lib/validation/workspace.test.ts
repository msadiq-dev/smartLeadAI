import { describe, expect, it } from 'vitest';
import { createWorkspaceSchema, slugifyWorkspaceName } from './workspace';

describe('slugifyWorkspaceName', () => {
  it('converts business names to lowercase hyphenated slugs', () => {
    expect(slugifyWorkspaceName('Al-Noor Properties Lahore')).toBe(
      'al-noor-properties-lahore'
    );
    expect(slugifyWorkspaceName('  DHA Phase 6 & Co!  ')).toBe('dha-phase-6-co');
  });
});

describe('createWorkspaceSchema', () => {
  it('accepts valid workspace input with defaults', () => {
    const parsed = createWorkspaceSchema.safeParse({
      name: 'Karachi Homes',
      slug: 'karachi-homes',
      businessType: 'real_estate',
      timezone: 'Asia/Karachi',
      defaultLanguage: 'roman_urdu',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects invalid slugs with uppercase or spaces', () => {
    const parsed = createWorkspaceSchema.safeParse({
      name: 'Karachi Homes',
      slug: 'Karachi_Homes!',
      businessType: 'real_estate',
      timezone: 'Asia/Karachi',
      defaultLanguage: 'en',
    });
    expect(parsed.success).toBe(false);
  });
});
