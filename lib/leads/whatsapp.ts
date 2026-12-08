// Pure helpers for WhatsApp click-to-chat links and AI analysis display state.

export function extractWhatsAppDigits(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  // Require at least 7 digits so placeholder punctuation or short fragments do not open invalid wa.me links.
  return digits.length >= 7 ? digits : '';
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  draft: string
): string | null {
  const digits = extractWhatsAppDigits(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(draft)}`;
}

export function extractMissingInformationFromEvents(
  events: Array<{ event_type: string; payload: unknown }>
): string[] {
  for (const event of events) {
    if (event.event_type !== 'ai_analyzed') continue;
    const payload = event.payload;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return [];
    }
    const rawMissing = (payload as Record<string, unknown>).missing_information;
    if (!Array.isArray(rawMissing)) {
      return [];
    }
    return rawMissing
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return [];
}

export function isFailedAiAnalysis(
  analysis: {
    intent?: string | null;
    confidence?: number | null;
    summary?: string | null;
  } | null
): boolean {
  if (!analysis) return true;
  if (analysis.intent === 'manual_review_required') return true;
  if (analysis.confidence === 0) return true;
  if (analysis.summary === 'Automatic analysis failed, please review manually') {
    return true;
  }
  return false;
}
