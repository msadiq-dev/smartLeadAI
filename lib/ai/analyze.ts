import 'server-only';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createGeminiClient, getGeminiModel } from './client';
import {
  buildPrompt,
  normalizeStoredLanguage,
  PROMPT_VERSION,
  type PromptKnowledgeItem,
} from './prompt';
import {
  ANALYSIS_RESULT_RESPONSE_SCHEMA,
  AnalysisResultSchema,
  type AiLanguage,
  type AnalysisResult,
} from './schema';

const uuidSchema = z.string().uuid();

export interface AnalyzeLeadResult {
  ok: boolean;
  reason?: 'invalid_id' | 'lead_not_found' | 'ai_disabled' | 'quota_exceeded';
  failedFallback?: boolean;
}

function parseJsonAnalysis(rawText: string | undefined): AnalysisResult | null {
  if (!rawText) return null;
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  try {
    const parsedJson: unknown = JSON.parse(cleaned);
    const validated = AnalysisResultSchema.safeParse(parsedJson);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

function prioritizeKnowledgeByLanguage(
  items: PromptKnowledgeItem[],
  preferredLanguages: Array<AiLanguage | null>
): PromptKnowledgeItem[] {
  const targets = preferredLanguages.filter((l): l is AiLanguage => l !== null);
  const scored = items.map((item, idx) => {
    const norm = normalizeStoredLanguage(item.language);
    const rank = norm ? targets.indexOf(norm) : -1;
    return {
      item,
      score: rank === -1 ? 99 : rank,
      idx,
    };
  });

  scored.sort((a, b) => a.score - b.score || a.idx - b.idx);
  return scored.slice(0, 30).map((entry) => entry.item);
}

async function resolvePendingAiJobId(
  admin: ReturnType<typeof createAdminClient>,
  leadId: string,
  providedJobId?: string | null
): Promise<string | null> {
  if (providedJobId && uuidSchema.safeParse(providedJobId).success) {
    return providedJobId;
  }

  const { data: pendingJob } = await admin
    .from('automation_jobs')
    .select('id')
    .eq('lead_id', leadId)
    .eq('job_type', 'ai_analysis')
    .in('status', ['pending', 'processing'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return pendingJob?.id ?? null;
}

export async function analyzeLead(
  leadId: string,
  options?: {
    jobId?: string | null;
    skipFinishJob?: boolean;
    expectedTenantId?: string;
  }
): Promise<AnalyzeLeadResult> {
  if (!uuidSchema.safeParse(leadId).success) {
    return { ok: false, reason: 'invalid_id' };
  }
  if (
    options?.expectedTenantId &&
    !uuidSchema.safeParse(options.expectedTenantId).success
  ) {
    return { ok: false, reason: 'invalid_id' };
  }

  const admin = createAdminClient();

  let leadQuery = admin
    .from('leads')
    .select('id, tenant_id, name, inquiry, status, language, source')
    .eq('id', leadId);

  if (options?.expectedTenantId) {
    leadQuery = leadQuery.eq('tenant_id', options.expectedTenantId);
  }

  const { data: lead, error: leadError } = await leadQuery.maybeSingle();

  if (leadError || !lead) {
    return { ok: false, reason: 'lead_not_found' };
  }

  const [tenantRes, settingsRes, knowledgeRes] = await Promise.all([
    admin
      .from('tenants')
      .select('id, name, business_type, default_language')
      .eq('id', lead.tenant_id)
      .maybeSingle(),
    admin
      .from('automation_settings')
      .select('ai_enabled')
      .eq('tenant_id', lead.tenant_id)
      .maybeSingle(),
    admin
      .from('business_knowledge')
      .select('category, question, answer, language')
      .eq('tenant_id', lead.tenant_id)
      .eq('approved', true)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (settingsRes.data && settingsRes.data.ai_enabled === false) {
    if (!options?.skipFinishJob) {
      const jobId = await resolvePendingAiJobId(admin, lead.id, options?.jobId);
      if (jobId) {
        await admin.rpc('finish_job', {
          p_job: jobId,
          p_ok: true,
          p_error: null,
        });
      }
    }
    return { ok: false, reason: 'ai_disabled' };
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
    return { ok: false, reason: 'quota_exceeded' };
  }

  const tenant = tenantRes.data ?? {
    id: lead.tenant_id,
    name: 'Your Business',
    business_type: 'real_estate',
    default_language: 'en',
  };

  const leadLang = normalizeStoredLanguage(lead.language);
  const tenantLang = normalizeStoredLanguage(tenant.default_language);
  const knowledgeItems = prioritizeKnowledgeByLanguage(
    knowledgeRes.data ?? [],
    [leadLang, tenantLang]
  );

  const built = buildPrompt({
    businessName: tenant.name,
    businessType: tenant.business_type,
    defaultLanguage: tenant.default_language,
    knowledgeItems,
    lead: {
      name: lead.name,
      inquiry: lead.inquiry,
      preferredLanguage: lead.language,
      source: lead.source,
    },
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
      responseSchema: ANALYSIS_RESULT_RESPONSE_SCHEMA,
      ...temperatureConfig,
    },
  });

  totalTokens += firstResponse.usageMetadata?.totalTokenCount ?? 0;
  let validated = parseJsonAnalysis(firstResponse.text);

  // Retry once with an explicit JSON-only instruction if the first payload fails Zod validation.
  if (!validated) {
    const retryResponse = await ai.models.generateContent({
      model,
      contents: `${built.userContent}\n\nReturn valid JSON only.`,
      config: {
        systemInstruction: built.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: ANALYSIS_RESULT_RESPONSE_SCHEMA,
        ...temperatureConfig,
      },
    });
    totalTokens += retryResponse.usageMetadata?.totalTokenCount ?? 0;
    validated = parseJsonAnalysis(retryResponse.text);
  }

  const fallbackLanguage: AiLanguage = leadLang ?? tenantLang ?? 'en';
  const analysisFailed = !validated;

  const finalRecord = validated
    ? {
        summary: validated.summary,
        intent: validated.intent,
        priority: validated.priority,
        suggested_reply: validated.suggested_reply,
        confidence: validated.confidence,
        requires_review:
          validated.requires_human_review || validated.confidence < 0.6,
        detected_language: validated.detected_language,
        reply_language: validated.reply_language,
      }
    : {
        summary: 'Automatic analysis failed, please review manually',
        intent: 'manual_review_required',
        priority: 'medium' as const,
        suggested_reply: '',
        confidence: 0,
        requires_review: true,
        detected_language: fallbackLanguage,
        reply_language: fallbackLanguage,
      };

  const { error: analysisInsertError } = await admin
    .from('lead_ai_analyses')
    .insert({
      tenant_id: lead.tenant_id,
      lead_id: lead.id,
      summary: finalRecord.summary,
      intent: finalRecord.intent,
      priority: finalRecord.priority,
      suggested_reply: finalRecord.suggested_reply,
      confidence: finalRecord.confidence,
      requires_review: finalRecord.requires_review,
      detected_language: finalRecord.detected_language,
      reply_language: finalRecord.reply_language,
      model,
      prompt_version: PROMPT_VERSION,
      tokens: totalTokens > 0 ? totalTokens : null,
    });

  if (analysisInsertError) {
    throw new Error('Failed to store AI analysis result.');
  }

  await admin
    .from('leads')
    .update({
      priority: finalRecord.priority,
      language: finalRecord.detected_language,
    })
    .eq('id', lead.id)
    .eq('tenant_id', lead.tenant_id);

  // Only advance leads from 'new' to 'ai_qualified' so human workflow statuses stay intact.
  if (!analysisFailed && lead.status === 'new') {
    await admin
      .from('leads')
      .update({ status: 'ai_qualified' })
      .eq('id', lead.id)
      .eq('tenant_id', lead.tenant_id)
      .eq('status', 'new');
  }

  await admin.from('lead_events').insert({
    tenant_id: lead.tenant_id,
    lead_id: lead.id,
    event_type: 'ai_analyzed',
    payload: {
      model,
      prompt_version: PROMPT_VERSION,
      requires_review: finalRecord.requires_review,
      detected_language: finalRecord.detected_language,
      reply_language: finalRecord.reply_language,
      intent: finalRecord.intent,
      missing_information: validated?.missing_information ?? [],
      failed: analysisFailed,
    },
  });

  if (!options?.skipFinishJob) {
    const jobId = await resolvePendingAiJobId(admin, lead.id, options?.jobId);
    if (jobId) {
      await admin.rpc('finish_job', {
        p_job: jobId,
        p_ok: true,
        p_error: null,
      });
    }
  }

  return { ok: true, failedFallback: analysisFailed };
}
