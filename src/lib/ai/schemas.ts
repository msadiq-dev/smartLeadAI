import { z } from 'zod';
import type { SupportedLanguage } from '@/types/database';

export const AI_PROMPT_VERSION = 'v2' as const;

export const AI_INTENTS = [
  'property_inquiry',
  'pricing_question',
  'booking_request',
  'support',
  'complaint',
  'partnership',
  'spam',
  'other',
] as const;

export const AI_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const AI_DETECTED_LANGUAGES = ['en', 'ur', 'roman_ur', 'unknown'] as const;
export const AI_REPLY_LANGUAGES = ['en', 'ur', 'roman_ur'] as const;

export const aiModelOutputSchema = z.object({
  summary: z.string().trim().min(1).max(600),
  intent: z.enum(AI_INTENTS),
  priority: z.enum(AI_PRIORITIES),
  confidence: z.number().finite().min(0).max(1),
  requires_human_review: z.boolean(),
  missing_information: z.array(z.string().trim().min(1).max(200)).max(10),
  detected_language: z.enum(AI_DETECTED_LANGUAGES),
  reply_language: z.enum(AI_REPLY_LANGUAGES),
  suggested_reply: z.string().trim().min(1).max(2500),
});

export type AiModelOutput = z.infer<typeof aiModelOutputSchema>;

export interface AiGenerateRequest {
  systemInstruction: string;
  userPrompt: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface AiGenerateResult {
  rawText: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  model: string;
}

export type AiProviderErrorCode =
  | 'INVALID_MODEL'
  | 'AUTH_ERROR'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'EMPTY_RESPONSE';

export class AiProviderError extends Error {
  readonly code: AiProviderErrorCode;
  readonly retryable: boolean;
  readonly userMessage: string;

  constructor(
    code: AiProviderErrorCode,
    message: string,
    options: { retryable: boolean; userMessage: string }
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.retryable = options.retryable;
    this.userMessage = options.userMessage;
  }
}

export interface AiProvider {
  generateStructuredAnalysis(request: AiGenerateRequest): Promise<AiGenerateResult>;
}

export interface QualificationRunContext {
  tenantId: string;
  leadId: string;
  replyLanguageOverride?: SupportedLanguage | null;
}
