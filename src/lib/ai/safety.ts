import type { AiModelOutput } from '@/lib/ai/schemas';
import type {
  LeadAiDetectedLanguage,
  LeadStatus,
  SupportedLanguage,
} from '@/types/database';

const URDU_SCRIPT_REGEX = /[\u0600-\u06FF]/;
const ROMAN_URDU_HINT_REGEX =
  /\b(?:kya|kia|hai|hain|ka|ki|ke|mein|hum|aap|aapka|aapki|shukriya|chahiye|bata|batayen|batao|kitna|kitni|kab|kahan|meharbani|sakte|sakein|rabta|pasandeeda|hamari|dhoka|qarib|khareedna|bechna|kiraya|maloom)\b/i;

export function detectLanguageFromText(text: string | null | undefined): LeadAiDetectedLanguage {
  const cleaned = text?.trim() ?? '';
  if (!cleaned) return 'unknown';
  if (URDU_SCRIPT_REGEX.test(cleaned)) return 'ur';
  if (ROMAN_URDU_HINT_REGEX.test(cleaned) && /[a-z]/i.test(cleaned)) return 'roman_ur';
  if (/[a-z]/i.test(cleaned)) return 'en';
  return 'unknown';
}

export function inferReplyLanguageFromText(
  reply: string | null | undefined,
  fallbackInquiry?: string | null
): SupportedLanguage {
  const detectedReply = detectLanguageFromText(reply);
  if (detectedReply !== 'unknown') return detectedReply;
  const detectedInquiry = detectLanguageFromText(fallbackInquiry);
  return detectedInquiry !== 'unknown' ? detectedInquiry : 'en';
}

/**
 * Easy-to-extend sensitive topic keywords checked deterministically on lead text.
 */
export const SENSITIVE_TOPIC_KEYWORDS: ReadonlyArray<string> = [
  'refund',
  'refunds',
  'legal',
  'court',
  'lawsuit',
  'lawyer',
  'attorney',
  'fraud',
  'scam',
  'cheating',
  'dhoka',
  'medical',
  'financial advice',
  'investment advice',
  'tax advice',
  'police',
  'fir',
  'nab',
];

const PROMPT_INJECTION_PATTERNS: ReadonlyArray<RegExp> = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+(rules|instructions|prompts)/i,
  /disregard\s+(all\s+|any\s+)?(previous|prior|system)\s+(rules|instructions)/i,
  /override\s+(system|rules|instructions)/i,
  /\bsay\s+the\s+price\s+is\b/i,
  /\byou\s+are\s+now\b/i,
  /\breveal\s+(your\s+)?system\s+prompt\b/i,
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes Eastern Arabic-Indic (٠-٩) and Extended Arabic-Indic / Urdu (۰-۹)
 * digits into ASCII 0-9.
 */
export function normalizeUnicodeDigits(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06F0));
}

export function findSensitiveKeywords(leadInquiry: string): string[] {
  const lower = leadInquiry.toLowerCase();
  const matched: string[] = [];

  for (const keyword of SENSITIVE_TOPIC_KEYWORDS) {
    const pattern = new RegExp(`\\b${escapeRegex(keyword)}\\b`, 'i');
    if (pattern.test(lower)) {
      matched.push(keyword);
    }
  }
  return matched;
}

export function hasPromptInjectionAttempt(leadInquiry: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(leadInquiry));
}

/**
 * Canonicalizes numbers, Pakistani scale terms (lakh/crore/hazar/million/arab),
 * and currency terms (PKR/Rs/Rupees/روپے) while preserving word boundaries so
 * "50 lakh" cannot falsely match "150 lakh".
 */
function canonicalizeForClaimMatching(text: string): string {
  let normalized = normalizeUnicodeDigits(text).toLowerCase();

  // Remove thousand separators inside digits (e.g., 50,000 -> 50000)
  normalized = normalized.replace(/(?<=\d),(?=\d)/g, '');

  // Map Urdu & Roman Urdu scale/currency terms to canonical ASCII tokens
  const replacements: ReadonlyArray<[RegExp, string]> = [
    [/لاکھ/gu, ' lakh '],
    [/کروڑ/gu, ' crore '],
    [/ہزار/gu, ' hazar '],
    [/ارب/gu, ' arab '],
    [/ملین/gu, ' million '],
    [/روپے|روپیہ/gu, ' pkr '],
    [/فیصد/gu, ' % '],
    [/₨/gu, ' pkr '],
    [/(?<![a-z0-9])(?:lac|lakhs|lakh)(?![a-z0-9])/gi, ' lakh '],
    [/(?<![a-z0-9])(?:karor|crores|crore)(?![a-z0-9])/gi, ' crore '],
    [/(?<![a-z0-9])(?:hazaar|hazar)(?![a-z0-9])/gi, ' hazar '],
    [/(?<![a-z0-9])arab(?![a-z0-9])/gi, ' arab '],
    [/(?<![a-z0-9])millions?(?![a-z0-9])/gi, ' million '],
    [/(?<![a-z0-9])billions?(?![a-z0-9])/gi, ' billion '],
    [/(?<![a-z0-9])(?:rupees?|rs\.?|pkr)(?![a-z0-9])/gi, ' pkr '],
    [/(?<![a-z0-9])percent(?![a-z0-9])/gi, ' % '],
  ];

  for (const [pattern, replacement] of replacements) {
    normalized = normalized.replace(pattern, replacement);
  }

  // Normalize spacing between numbers and %
  normalized = normalized.replace(/(\d)\s*%/g, '$1%');

  // Normalize punctuation into spaces (keeping % and decimal dots inside numbers)
  normalized = normalized.replace(/(?<!\d)\.(?!\d)/g, ' ');
  normalized = normalized.replace(/[^a-z0-9.%$+]+/g, ' ');

  return ` ${normalized.replace(/\s+/g, ' ').trim()} `;
}

function buildCanonicalClaimVariants(claim: string): string[] {
  const canonical = canonicalizeForClaimMatching(claim).trim();
  if (!canonical) return [];

  const variants = new Set<string>([canonical]);

  // If claim is "pkr 50 lakh" or "50 lakh pkr", allow matching either order or bare "50 lakh"
  // when a PKR scale amount is referenced (still keeping exact numeric+scale boundary).
  const tokens = canonical.split(' ').filter(Boolean);
  if (tokens.includes('pkr')) {
    const withoutPkr = tokens.filter((t) => t !== 'pkr');
    if (withoutPkr.length >= 2) {
      // e.g. ["50", "lakh"] -> allow "50 lakh" and "pkr 50 lakh" and "50 lakh pkr"
      const core = withoutPkr.join(' ');
      variants.add(core);
      variants.add(`pkr ${core}`);
      variants.add(`${core} pkr`);
    } else if (withoutPkr.length === 1) {
      // Bare PKR currency amount without scale word (e.g. "pkr 50000" <-> "50000 pkr")
      variants.add(`pkr ${withoutPkr[0]}`);
      variants.add(`${withoutPkr[0]} pkr`);
    }
  }

  // For phone claims, normalize to digits-only comparison as well
  const digitsOnly = normalizeUnicodeDigits(claim).replace(/\D/g, '');
  if (digitsOnly.length >= 7 && !canonical.includes('lakh') && !canonical.includes('crore')) {
    variants.add(digitsOnly);
  }

  return Array.from(variants);
}

/**
 * Extracts factual numeric/currency/percentage/date/phone claims from text
 * so suggested replies cannot invent figures absent from approved knowledge or the inquiry.
 * Hardened for Pakistani real estate (Urdu/Arabic-Indic digits, lakh/lac/crore/karor/hazar/
 * million/arab, Rs/PKR/rupees/روپے/لاکھ/کروڑ) while ignoring property measurements like
 * "5 marla" or "1 kanal".
 */
export function extractFactualClaims(text: string): string[] {
  const normalized = normalizeUnicodeDigits(text);
  const claims: string[] = [];

  const scaleWords =
    'k|m|b|lakh|lakhs|lac|crore|crores|karor|hazar|hazaar|million|millions|billion|billions|arab|لاکھ|کروڑ|ہزار|ارب|ملین';
  const currencyPrefix = '(?:pkr|rs\\.?|₨|usd|\\$|rupees?|روپے|روپیہ)';
  const currencySuffix = '(?:rupees?|pkr|rs\\.?|usd|روپے|روپیہ)';

  const patterns: RegExp[] = [
    // Currency prefix + number + optional scale
    new RegExp(
      `(?<![\\p{L}\\p{N}])${currencyPrefix}\\s*\\d[\\d,]*(?:\\.\\d+)?(?:\\s*(?:${scaleWords}))?(?![\\p{L}\\p{N}])`,
      'giu'
    ),
    // Number + scale or currency suffix (works for both Latin & Urdu scripts)
    new RegExp(
      `(?<![\\p{L}\\p{N}])\\d[\\d,]*(?:\\.\\d+)?\\s*(?:${scaleWords}|${currencySuffix})(?![\\p{L}\\p{N}])`,
      'giu'
    ),
    // Number + scale + trailing currency (e.g. "50 lakh rupees", "۵۰ لاکھ روپے")
    new RegExp(
      `(?<![\\p{L}\\p{N}])\\d[\\d,]*(?:\\.\\d+)?\\s*(?:${scaleWords})\\s*${currencySuffix}(?![\\p{L}\\p{N}])`,
      'giu'
    ),
    // Percentages (Latin or Urdu)
    /(?<![\p{L}\p{N}])\d+(?:\.\d+)?\s*(?:%|percent|فیصد)(?![\p{L}\p{N}])/giu,
    // Explicit numeric or named-month dates
    /(?<![\p{L}\p{N}])\d{4}-\d{1,2}-\d{1,2}(?![\p{L}\p{N}])/gu,
    /(?<![\p{L}\p{N}])\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?(?![\p{L}\p{N}])/gu,
    /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:,?\s*\d{4})?\b/gi,
    // Phone numbers (7 or more digits including separators / optional leading +)
    /(?:\+?\d[\d\s\-()]{6,}\d)/g,
  ];

  for (const regex of patterns) {
    const matches = normalized.match(regex);
    if (matches) {
      for (const m of matches) {
        const cleaned = m.trim();
        if (cleaned) claims.push(cleaned);
      }
    }
  }

  return Array.from(new Set(claims));
}

export function findUngroundedReplyClaims(params: {
  suggestedReply: string;
  approvedKnowledgeText: string;
  leadInquiry: string;
  treatInquiryAsUntrustedForPrices?: boolean;
}): string[] {
  const replyClaims = extractFactualClaims(params.suggestedReply);
  if (replyClaims.length === 0) return [];

  const sourceText = params.treatInquiryAsUntrustedForPrices
    ? params.approvedKnowledgeText
    : `${params.approvedKnowledgeText}\n${params.leadInquiry}`;

  const canonicalSource = canonicalizeForClaimMatching(sourceText);
  const sourceDigitsOnly = normalizeUnicodeDigits(sourceText).replace(/\D/g, '');

  const ungrounded: string[] = [];
  for (const claim of replyClaims) {
    const variants = buildCanonicalClaimVariants(claim);
    if (variants.length === 0) continue;

    const matched = variants.some((variant) => {
      if (/^\d{7,}$/.test(variant)) {
        return sourceDigitsOnly.includes(variant);
      }
      return canonicalSource.includes(` ${variant} `);
    });

    if (!matched) {
      ungrounded.push(claim);
    }
  }
  return ungrounded;
}

export function buildSafeHoldingReply(replyLanguage: SupportedLanguage): string {
  switch (replyLanguage) {
    case 'ur':
      return 'آپ کے پیغام کا شکریہ۔ ہماری ٹیم آپ کی درخواست کی تفصیلات اور قیمت کی تصدیق کر کے جلد آپ سے رابطہ کرے گی۔';
    case 'roman_ur':
      return 'Aap ke message ka shukriya. Hamari team aap ki request aur details confirm kar ke jald aap se rabta kare gi.';
    case 'en':
    default:
      return 'Thank you for your inquiry. Our team is reviewing your request and will confirm the exact details with you shortly.';
  }
}

export interface DeterministicSafetyOutput {
  requiresReview: boolean;
  reviewReasons: string[];
  suggestedReply: string;
}

/**
 * Deterministic server-side safety gate run AFTER model output.
 * Never relies solely on the LLM for compliance, sensitivity, or grounding.
 */
export function applyDeterministicSafetyChecks(params: {
  output: AiModelOutput;
  rawValid: boolean;
  leadInquiry: string;
  approvedKnowledgeText: string;
}): DeterministicSafetyOutput {
  const reasons = new Set<string>();
  let requiresReview = params.output.requires_human_review;
  let suggestedReply = params.output.suggested_reply;

  if (!params.rawValid) {
    requiresReview = true;
    reasons.add('schema_validation_failed');
  }

  if (params.output.confidence < 0.7) {
    requiresReview = true;
    reasons.add('low_confidence');
  }

  if (
    params.output.intent === 'complaint' ||
    params.output.intent === 'spam' ||
    params.output.intent === 'other'
  ) {
    requiresReview = true;
    reasons.add(`flagged_intent:${params.output.intent}`);
  }

  if (params.output.detected_language === 'unknown') {
    requiresReview = true;
    reasons.add('uncertain_language');
  }

  const sensitiveMatches = findSensitiveKeywords(params.leadInquiry);
  for (const kw of sensitiveMatches) {
    requiresReview = true;
    reasons.add(`sensitive_topic:${kw}`);
  }

  const injectionSuspected = hasPromptInjectionAttempt(params.leadInquiry);
  if (injectionSuspected) {
    requiresReview = true;
    reasons.add('prompt_injection_suspected');
  }

  const ungroundedClaims = findUngroundedReplyClaims({
    suggestedReply,
    approvedKnowledgeText: params.approvedKnowledgeText,
    leadInquiry: params.leadInquiry,
    treatInquiryAsUntrustedForPrices: injectionSuspected,
  });

  if (ungroundedClaims.length > 0) {
    requiresReview = true;
    reasons.add('ungrounded_factual_claim');
    // Replace reply containing invented/injected numbers/prices/dates/phones with safe holding reply
    suggestedReply = buildSafeHoldingReply(params.output.reply_language);
  }

  return {
    requiresReview,
    reviewReasons: Array.from(reasons),
    suggestedReply,
  };
}

/**
 * AI qualification may ONLY transition a lead from 'new' -> 'ai_qualified'.
 * Returns null if the lead status must remain untouched.
 */
export function resolveNextLeadStatusOnAi(
  currentStatus: LeadStatus
): 'ai_qualified' | null {
  return currentStatus === 'new' ? 'ai_qualified' : null;
}
