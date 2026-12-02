import 'server-only';
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import {
  AI_DETECTED_LANGUAGES,
  AI_INTENTS,
  AI_PRIORITIES,
  AI_REPLY_LANGUAGES,
  AiProviderError,
  type AiGenerateRequest,
  type AiGenerateResult,
  type AiProvider,
} from '@/lib/ai/schemas';

const QUALIFICATION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING, description: '1-2 sentence summary of the inquiry.' },
    intent: { type: Type.STRING, enum: [...AI_INTENTS] },
    priority: { type: Type.STRING, enum: [...AI_PRIORITIES] },
    confidence: { type: Type.NUMBER, description: 'Confidence score between 0 and 1.' },
    requires_human_review: { type: Type.BOOLEAN },
    missing_information: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    detected_language: { type: Type.STRING, enum: [...AI_DETECTED_LANGUAGES] },
    reply_language: { type: Type.STRING, enum: [...AI_REPLY_LANGUAGES] },
    suggested_reply: { type: Type.STRING },
  },
  required: [
    'summary',
    'intent',
    'priority',
    'confidence',
    'requires_human_review',
    'missing_information',
    'detected_language',
    'reply_language',
    'suggested_reply',
  ],
};

function mapSdkError(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;

  const message = err instanceof Error ? err.message : String(err);
  const status =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (
    (err instanceof Error && err.name === 'AbortError') ||
    /abort|timed?\s*out/i.test(message)
  ) {
    return new AiProviderError('TIMEOUT', 'Gemini request timed out', {
      retryable: true,
      userMessage: 'AI analysis timed out. Please try again.',
    });
  }

  if (
    status === 404 ||
    (status === 400 && /model/i.test(message)) ||
    /NOT_FOUND|model.*not found|unsupported model|invalid model/i.test(message)
  ) {
    return new AiProviderError('INVALID_MODEL', 'Configured GEMINI_MODEL was rejected', {
      retryable: false,
      userMessage:
        'The configured AI model is unavailable or rejected by the provider. Verify GEMINI_MODEL against https://ai.google.dev/gemini-api/docs/models.',
    });
  }

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)
  ) {
    return new AiProviderError('AUTH_ERROR', 'Gemini API authentication failed', {
      retryable: false,
      userMessage: 'AI service credentials are invalid or missing permissions.',
    });
  }

  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(message)) {
    return new AiProviderError('RATE_LIMITED', 'Gemini API rate limit reached', {
      retryable: true,
      userMessage: 'AI service is temporarily busy. Please try again shortly.',
    });
  }

  return new AiProviderError('UPSTREAM_ERROR', message || 'Upstream AI failure', {
    retryable: true,
    userMessage: 'AI analysis could not be completed right now.',
  });
}

export class GeminiAiProvider implements AiProvider {
  private readonly client: GoogleGenAI;

  constructor(apiKey: string) {
    this.client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  async generateStructuredAnalysis(
    request: AiGenerateRequest
  ): Promise<AiGenerateResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), request.timeoutMs);
    const start = performance.now();

    try {
      const response = await this.client.models.generateContent({
        model: request.model,
        contents: request.userPrompt,
        config: {
          systemInstruction: request.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: QUALIFICATION_RESPONSE_SCHEMA,
          maxOutputTokens: request.maxOutputTokens,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: controller.signal,
        },
      });

      const latencyMs = Math.round(performance.now() - start);
      const rawText = response.text?.trim() ?? '';
      if (!rawText) {
        throw new AiProviderError('EMPTY_RESPONSE', 'Gemini returned an empty response', {
          retryable: true,
          userMessage: 'AI returned an empty response.',
        });
      }

      const inputTokens =
        typeof response.usageMetadata?.promptTokenCount === 'number'
          ? response.usageMetadata.promptTokenCount
          : null;
      const outputTokens =
        typeof response.usageMetadata?.candidatesTokenCount === 'number'
          ? response.usageMetadata.candidatesTokenCount
          : null;

      return {
        rawText,
        inputTokens,
        outputTokens,
        latencyMs,
        model: request.model,
      };
    } catch (err) {
      throw mapSdkError(err);
    } finally {
      clearTimeout(timer);
    }
  }
}
