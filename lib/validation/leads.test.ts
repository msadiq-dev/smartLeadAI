import { describe, expect, it } from 'vitest';
import {
  addLeadNoteSchema,
  createManualLeadSchema,
  leadListFilterSchema,
  logCopiedReplySchema,
  reanalyzeLeadSchema,
  recordWhatsAppClickSchema,
  regenerateLeadReplySchema,
  sanitizeSearchForIlike,
  updateLeadStatusSchema,
} from './leads';

describe('sanitizeSearchForIlike', () => {
  it('escapes LIKE wildcards and strips PostgREST filter punctuation', () => {
    expect(sanitizeSearchForIlike('0300_123%45,id.eq.1()')).toBe(
      '0300\\_123\\%45 id.eq.1'
    );
  });
});

describe('lead schemas', () => {
  it('parses valid list filters and defaults page to 1', () => {
    const res = leadListFilterSchema.safeParse({ status: 'new', q: 'DHA' });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.page).toBe(1);
    }
  });

  it('rejects empty notes and invalid statuses', () => {
    expect(
      addLeadNoteSchema.safeParse({
        leadId: '11111111-1111-4111-8111-111111111111',
        note: '   ',
      }).success
    ).toBe(false);

    expect(
      updateLeadStatusSchema.safeParse({
        leadId: '11111111-1111-4111-8111-111111111111',
        status: 'invalid_status',
      }).success
    ).toBe(false);
  });

  it('validates manual lead source_detail and consent_basis options', () => {
    expect(
      createManualLeadSchema.safeParse({
        name: 'Usman Tariq',
        email: '',
        phone: '03001234567',
        inquiry: 'Called about Bahria Town plot',
        sourceDetail: 'call',
        consentBasis: 'verbal',
        language: 'roman_urdu',
      }).success
    ).toBe(true);

    expect(
      createManualLeadSchema.safeParse({
        name: 'Usman Tariq',
        sourceDetail: 'unknown_source',
        consentBasis: 'verbal',
      }).success
    ).toBe(false);
  });

  it('validates AI panel action payloads', () => {
    const validId = '11111111-1111-4111-8111-111111111111';
    expect(
      regenerateLeadReplySchema.safeParse({
        leadId: validId,
        replyLanguage: 'roman_ur',
      }).success
    ).toBe(true);
    expect(
      regenerateLeadReplySchema.safeParse({
        leadId: validId,
        replyLanguage: 'fr',
      }).success
    ).toBe(false);
    expect(
      recordWhatsAppClickSchema.safeParse({
        leadId: validId,
        body: 'Assalam-o-Alaikum, ji zaroor.',
      }).success
    ).toBe(true);
    expect(
      logCopiedReplySchema.safeParse({
        leadId: validId,
        body: '   ',
      }).success
    ).toBe(false);
    expect(
      reanalyzeLeadSchema.safeParse({
        leadId: validId,
      }).success
    ).toBe(true);
  });
});

