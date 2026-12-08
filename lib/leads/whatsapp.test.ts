import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppUrl,
  extractMissingInformationFromEvents,
  extractWhatsAppDigits,
  isFailedAiAnalysis,
} from './whatsapp';

describe('WhatsApp URL helpers', () => {
  it('strips plus and punctuation to produce digits-only wa.me links with encoded text', () => {
    expect(extractWhatsAppDigits('+92 300 1234567')).toBe('923001234567');
    expect(
      buildWhatsAppUrl('+923001234567', 'Assalam-o-Alaikum, thanks for reaching out!')
    ).toBe(
      'https://wa.me/923001234567?text=Assalam-o-Alaikum%2C%20thanks%20for%20reaching%20out!'
    );
  });

  it('returns null when phone is missing or too short', () => {
    expect(buildWhatsAppUrl(null, 'Hello')).toBeNull();
    expect(buildWhatsAppUrl('', 'Hello')).toBeNull();
    expect(buildWhatsAppUrl('123', 'Hello')).toBeNull();
  });
});

describe('AI analysis display helpers', () => {
  it('extracts missing_information from the latest ai_analyzed event', () => {
    const missing = extractMissingInformationFromEvents([
      { event_type: 'note', payload: { note: 'Called' } },
      {
        event_type: 'ai_analyzed',
        payload: { missing_information: ['exact price', 'phase availability'] },
      },
      {
        event_type: 'ai_analyzed',
        payload: { missing_information: ['old missing item'] },
      },
    ]);
    expect(missing).toEqual(['exact price', 'phase availability']);
  });

  it('detects missing or failed fallback analyses', () => {
    expect(isFailedAiAnalysis(null)).toBe(true);
    expect(
      isFailedAiAnalysis({
        intent: 'manual_review_required',
        confidence: 0,
        summary: 'Automatic analysis failed, please review manually',
      })
    ).toBe(true);
    expect(
      isFailedAiAnalysis({
        intent: 'buy_plot',
        confidence: 0.85,
        summary: 'Looking for a 10 marla plot in DHA Lahore.',
      })
    ).toBe(false);
  });
});
