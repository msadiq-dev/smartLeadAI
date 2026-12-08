import 'server-only';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createGeminiClient, getGeminiModel } from './client';
import {
  buildRegenerateReplyPrompt,
  normalizeStoredLanguage,
  PROMPT_VERSION,
  type PromptKnowledgeItem,
} from './prompt';
import {
  AI_LANGUAGES,
  REGENERATE_REPLY_RESPONSE_SCHEMA,
  RegenerateReplyResultSchema,
  type AiLanguage,
  type RegenerateReplyResult,
} from './schema';

const uuidSchema = z.string().uuid();
const replyLanguageSchema = z.enum(AI_LANGUAGES);

export type RegenerateReplyOutcome =
  | {
      ok: true;
      suggested_reply: string;
      reply_language: AiLanguage;
      requires_review: boolean;
    }
  | {
      ok: false;
      reason:
        | 'invalid_input'
        | 'lead_not_found'
        | 'quota_exceeded'
        | 'invalid_output';
      message: string;
    };

function parseReplyJson(
  rawText: string | undefined
): RegenerateReplyResult | null {
  if (!rawText) return null;
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    const parsed: unknown = JSON.parse(cleaned);
    const validated = RegenerateReplyResultSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

function prioritizeKnowledge(
  items: PromptKnowledgeItem[],
  targetLanguage: AiLanguage
): PromptKnowledgeItem[] {
  const scored = items.map((item, idx) => ({
    item,
    match: normalizeStoredLanguage(item.language) === targetLanguage ? 0 : 1,
    idx,
  }));
  scored.sort((a, b) => a.match - b.match || a.idx - b.idx);
  return scored.slice(0, 30).map((entry) => entry.item);
}

export async function regenerateReply(
  leadId: string,
  replyLanguage: AiLanguage,
  options?: { expectedTenantId?: string }
): Promise<RegenerateReplyOutcome> {
  if (
    !uuidSchema.safeParse(leadId).success ||
    !replyLanguageSchema.safeParse(replyLanguage).success ||
    (options?.expectedTenantId &&
      !uuidSchema.safeParse(options.expectedTenantId).success)
  ) {
    return {
      ok: false,
      reason: 'invalid_input',
      message: 'Invalid lead or reply language.',
    };
  }

  const admin = createAdminClient();

  let leadQuery = admin
    .from('leads')
    .select('id, tenant_id, name, inquiry, language, source')
    .eq('id', leadId);

  if (options?.expectedTenantId) {
    leadQuery = leadQuery.eq('tenant_id', options.expectedTenantId);
  }

  const { data: lead, error: leadError } = await leadQuery.maybeSingle();

  if (leadError || !lead) {
    return {
      ok: false,
      reason: 'lead_not_found',
      message: 'Lead not found.',
    };
  }

  const { data: quotaOk, error: quotaError } = await admin.rpc(
    'consume_quota',
    {
      p_tenant_id: lead.tenant_id,
      p_metric: 'ai_calls',
      p_amount: 1,
    }
  );

  if (quotaError || quotaOk === false) {
    return {
      ok: false,
      reason: 'quota_exceeded',
      message: 'Monthly AI call quota has been reached.',
    };
  }

  const [tenantRes, knowledgeRes, latestAnalysisRes] = await Promise.all([
    admin
      .from('tenants')
      .select('id, name, business_type')
      .eq('id', lead.tenant_id)
      .maybeSingle(),
    admin
      .from('business_knowledge')
      .select('category, question, answer, language')
      .eq('tenant_id', lead.tenant_id)
      .eq('approved', true)
      .order('created_at', { ascending: false })
      .limit(100),
    admin
      .from('lead_ai_analyses')
      .select('summary, intent, priority, confidence, requires_review, detected_language')
      .eq('lead_id', lead.id)
      .eq('tenant_id', lead.tenant_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const tenant = tenantRes.data ?? {
    id: lead.tenant_id,
    name: 'Your Business',
    business_type: 'real_estate',
  };

  const built = buildRegenerateReplyPrompt({
    businessName: tenant.name,
    businessType: tenant.business_type,
    knowledgeItems: prioritizeKnowledge(knowledgeRes.data ?? [], replyLanguage),
    lead: {
      name: lead.name,
      inquiry: lead.inquiry,
      source: lead.source,
    },
    targetReplyLanguage: replyLanguage,
  });

  const ai = createGeminiClient();
  const model = getGeminiModel();
  const temperatureConfig = model.startsWith('gemini-4-')
    ? {}
    : { temperature: 0.3 };

  let totalTokens = 0;

  const firstResponse = await ai.models.generateContent({
    model,
    contents: built.userContent,
    config: {
      systemInstruction: built.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: REGENERATE_REPLY_RESPONSE_SCHEMA,
      ...temperatureConfig,
    },
  });

  totalTokens += firstResponse.usageMetadata?.totalTokenCount ?? 0;
  let validated = parseReplyJson(firstResponse.text);

  if (!validated) {
    const retryResponse = await ai.models.generateContent({
      model,
      contents: `${built.userContent}\n\nReturn valid JSON only.`,
      config: {
        systemInstruction: built.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: REGENERATE_REPLY_RESPONSE_SCHEMA,
        ...temperatureConfig,
      },
    });
    totalTokens += retryResponse.usageMetadata?.totalTokenCount ?? 0;
    validated = parseReplyJson(retryResponse.text);
  }

  if (!validated) {
    return {
      ok: false,
      reason: 'invalid_output',
      message: 'Could not generate a valid reply draft. Please try again.',
    };
  }

  const prev = latestAnalysisRes.data;
  const requiresReview =
    validated.requires_human_review || (prev?.requires_review ?? false);

  await admin.from('lead_ai_analyses').insert({
    tenant_id: lead.tenant_id,
    lead_id: lead.id,
    summary: prev?.summary ?? 'Draft reply regenerated.',
    intent: prev?.intent ?? 'general_inquiry',
    priority: prev?.priority ?? 'medium',
    suggested_reply: validated.suggested_reply,
    confidence: prev?.confidence ?? 0.7,
    requires_review: requiresReview,
    detected_language:
      prev?.detected_language ??
      normalizeStoredLanguage(lead.language) ??
      replyLanguage,
    reply_language: replyLanguage,
    model,
    prompt_version: PROMPT_VERSION,
    tokens: totalTokens > 0 ? totalTokens : null,
  });

  return {
    ok: true,
    suggested_reply: validated.suggested_reply,
    reply_language: replyLanguage,
    requires_review: requiresReview,
  };
}
