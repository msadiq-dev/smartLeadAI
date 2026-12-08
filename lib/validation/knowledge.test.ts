import { describe, expect, it } from 'vitest';
import {
  automationSettingsSchema,
  KNOWLEDGE_CATEGORIES,
  knowledgeItemSchema,
  SAMPLE_REAL_ESTATE_KNOWLEDGE,
} from './knowledge';

describe('knowledgeItemSchema', () => {
  it('accepts all supported categories and languages', () => {
    for (const category of KNOWLEDGE_CATEGORIES) {
      const res = knowledgeItemSchema.safeParse({
        category,
        question: 'Sample question here',
        answer: 'Sample verified answer here.',
        language: 'en',
        approved: true,
      });
      expect(res.success).toBe(true);
    }
  });

  it('rejects unknown categories and too-short answers', () => {
    expect(
      knowledgeItemSchema.safeParse({
        category: 'other_random',
        question: 'Valid question',
        answer: 'Valid answer',
        language: 'en',
        approved: false,
      }).success
    ).toBe(false);

    expect(
      knowledgeItemSchema.safeParse({
        category: 'faq',
        question: 'Ok?',
        answer: 'No',
        language: 'ur',
        approved: false,
      }).success
    ).toBe(false);
  });

  it('seeds 6 sample real-estate FAQs marked as unapproved examples', () => {
    expect(SAMPLE_REAL_ESTATE_KNOWLEDGE).toHaveLength(6);
    for (const item of SAMPLE_REAL_ESTATE_KNOWLEDGE) {
      expect(item.approved).toBe(false);
      expect(item.question).toContain('Example');
      expect(knowledgeItemSchema.safeParse(item).success).toBe(true);
    }
  });
});

describe('automationSettingsSchema', () => {
  it('validates toggles and delay_hours integer bounds', () => {
    expect(
      automationSettingsSchema.safeParse({
        ai_enabled: true,
        auto_send_enabled: false,
        followup_enabled: true,
        delay_hours: 24,
      }).success
    ).toBe(true);

    expect(
      automationSettingsSchema.safeParse({
        ai_enabled: true,
        auto_send_enabled: false,
        followup_enabled: true,
        delay_hours: 0,
      }).success
    ).toBe(false);

    expect(
      automationSettingsSchema.safeParse({
        ai_enabled: true,
        auto_send_enabled: false,
        followup_enabled: true,
        delay_hours: 721,
      }).success
    ).toBe(false);
  });
});
