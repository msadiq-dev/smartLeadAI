import 'server-only';
import { Type, type Schema } from '@google/genai';
import { z } from 'zod';

export const AI_PRIORITIES = ['low', 'medium', 'high'] as const;
export const AI_LANGUAGES = ['en', 'ur', 'roman_ur'] as const;

export type AiPriority = (typeof AI_PRIORITIES)[number];
export type AiLanguage = (typeof AI_LANGUAGES)[number];

export const AnalysisResultSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(1, 'Summary is required.')
    .max(400, 'Summary must be 400 characters or fewer.'),
  intent: z
    .string()
    .trim()
    .min(1, 'Intent is required.')
    .max(120, 'Intent must be 120 characters or fewer.'),
  priority: z.enum(AI_PRIORITIES),
  suggested_reply: z
    .string()
    .trim()
    .min(1, 'Suggested reply is required.')
    .max(1200, 'Suggested reply must be 1,200 characters or fewer.'),
  confidence: z.number().min(0).max(1),
  requires_human_review: z.boolean(),
  missing_information: z.array(z.string().trim().min(1).max(200)).max(20),
  detected_language: z.enum(AI_LANGUAGES),
  reply_language: z.enum(AI_LANGUAGES),
});

export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

export const RegenerateReplyResultSchema = z.object({
  suggested_reply: z
    .string()
    .trim()
    .min(1)
    .max(1200),
  reply_language: z.enum(AI_LANGUAGES),
  requires_human_review: z.boolean(),
});

export type RegenerateReplyResult = z.infer<typeof RegenerateReplyResultSchema>;

// Structured JSON Schema passed to Gemini generateContent config.responseSchema.
export const ANALYSIS_RESULT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Concise factual summary of the lead inquiry (max 400 chars).',
    },
    intent: {
      type: Type.STRING,
      description: 'Short label for what the prospect wants (e.g. buy_plot, rent_house, service_quote, complaint).',
    },
    priority: {
      type: Type.STRING,
      enum: ['low', 'medium', 'high'],
      description: 'Lead urgency based on clarity, timeline, and buyer intent.',
    },
    suggested_reply: {
      type: Type.STRING,
      description: 'Polite, short draft reply grounded only in BUSINESS FACTS with one clear next question (max 1200 chars).',
    },
    confidence: {
      type: Type.NUMBER,
      description: 'Confidence score between 0 and 1.',
    },
    requires_human_review: {
      type: Type.BOOLEAN,
      description: 'True for complaints, refunds, legal/medical/financial topics, anger, unusual requests, or confidence < 0.6.',
    },
    missing_information: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
      description: 'Specific facts requested by the lead that are missing from BUSINESS FACTS.',
    },
    detected_language: {
      type: Type.STRING,
      enum: ['en', 'ur', 'roman_ur'],
      description: 'Language of the lead inquiry: en, ur (Urdu script), or roman_ur (Roman Urdu).',
    },
    reply_language: {
      type: Type.STRING,
      enum: ['en', 'ur', 'roman_ur'],
      description: 'Language used for suggested_reply: en, ur, or roman_ur.',
    },
  },
  required: [
    'summary',
    'intent',
    'priority',
    'suggested_reply',
    'confidence',
    'requires_human_review',
    'missing_information',
    'detected_language',
    'reply_language',
  ],
  propertyOrdering: [
    'summary',
    'intent',
    'priority',
    'suggested_reply',
    'confidence',
    'requires_human_review',
    'missing_information',
    'detected_language',
    'reply_language',
  ],
};

export const REGENERATE_REPLY_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    suggested_reply: {
      type: Type.STRING,
      description: 'Polite, short draft reply in the requested reply_language grounded only in BUSINESS FACTS (max 1200 chars).',
    },
    reply_language: {
      type: Type.STRING,
      enum: ['en', 'ur', 'roman_ur'],
      description: 'Target language used for suggested_reply.',
    },
    requires_human_review: {
      type: Type.BOOLEAN,
      description: 'True if inquiry involves sensitive topics, missing facts, anger, or uncertainty.',
    },
  },
  required: ['suggested_reply', 'reply_language', 'requires_human_review'],
  propertyOrdering: [
    'suggested_reply',
    'reply_language',
    'requires_human_review',
  ],
};
