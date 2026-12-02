import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { consumeTenantQuota } from '@/lib/billing/quota';
import { logServerEvent } from '@/lib/observability/logger';
import {
  assertNoE2eMockAiInProductionRuntime,
  getAiTunablesEnv,
  getGeminiEnv,
  isE2eMockAiAllowedRuntime,
} from '@/lib/env.server';
import { GeminiAiProvider } from '@/lib/ai/gemini-provider';
import { buildQualificationPrompt, type PromptKnowledgeItem } from '@/lib/ai/prompts';
import {
  applyDeterministicSafetyChecks,
  buildSafeHoldingReply,
  resolveNextLeadStatusOnAi,
} from '@/lib/ai/safety';
import {
  AI_PROMPT_VERSION,
  aiModelOutputSchema,
  AiProviderError,
  type AiModelOutput,
  type AiProvider,
} from '@/lib/ai/schemas';
import type {
  AiStatus,
  BusinessType,
  LeadAiAnalysisRecord,
  LeadStatus,
  SupportedLanguage,
} from '@/types/database';

export interface QualifyLeadResult {
  ok: boolean;
  aiStatus: AiStatus;
  analysisId?: string;
  limit?: number;
  usedCalls?: number;
  error?: string;
}

function logSafeAiTelemetry(event: {
  tenantId: string;
  leadId: string;
  analysisId?: string;
  aiStatus: AiStatus;
  model: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  latencyMs?: number | null;
  errorCode?: string;
}) {
  // Privacy rule: log ONLY IDs, status, model, tokens, and latency — NEVER inquiry, knowledge, or reply text.
  logServerEvent('info', 'ai.qualification', event);
}

function createFallbackOutput(fallbackLanguage: SupportedLanguage): AiModelOutput {
  return {
    summary: 'Automated analysis could not be validated; manual team review required.',
    intent: 'other',
    priority: 'medium',
    confidence: 0,
    requires_human_review: true,
    missing_information: ['Full manual inquiry review'],
    detected_language: 'unknown',
    reply_language: fallbackLanguage,
    suggested_reply: buildSafeHoldingReply(fallbackLanguage),
  };
}

export async function qualifyLeadWithAi(args: {
  tenantId: string;
  leadId: string;
  replyLanguageOverride?: SupportedLanguage | null;
  triggerSource: 'intake' | 'manual';
  actorUserId?: string | null;
  provider?: AiProvider;
  modelOverride?: string;
  adminClient?: SupabaseClient;
  timeoutMs?: number;
}): Promise<QualifyLeadResult> {
  const admin = args.adminClient ?? createAdminClient();

  // 1. Load lead, tenant profile, automation_settings, and approved knowledge
  const [
    { data: lead, error: leadErr },
    { data: tenant, error: tenantErr },
    { data: settings },
    { data: knowledgeRows },
  ] = await Promise.all([
    admin
      .from('leads')
      .select('id, tenant_id, name, inquiry, status')
      .eq('tenant_id', args.tenantId)
      .eq('id', args.leadId)
      .maybeSingle(),
    admin
      .from('tenants')
      .select('id, name, business_type, status')
      .eq('id', args.tenantId)
      .maybeSingle(),
    admin
      .from('automation_settings')
      .select('ai_enabled, config_version')
      .eq('tenant_id', args.tenantId)
      .maybeSingle(),
    admin
      .from('business_knowledge')
      .select('category, question, answer, approved')
      .eq('tenant_id', args.tenantId)
      .eq('approved', true)
      .order('updated_at', { ascending: false })
      .limit(50),
  ]);

  if (leadErr || !lead || tenantErr || !tenant || tenant.status !== 'active') {
    return {
      ok: false,
      aiStatus: 'none',
      error: 'Lead or active workspace record not found.',
    };
  }

  const aiEnabled = settings?.ai_enabled ?? true;
  if (!aiEnabled) {
    await admin.from('automation_logs').insert({
      tenant_id: args.tenantId,
      lead_id: args.leadId,
      workflow: 'ai',
      action: 'ai.qualification_skipped',
      status: 'skipped',
      safe_metadata: {
        reason: 'ai_disabled',
        trigger_source: args.triggerSource,
      },
    });

    logSafeAiTelemetry({
      tenantId: args.tenantId,
      leadId: args.leadId,
      aiStatus: 'disabled',
      model: 'none',
    });

    return {
      ok: false,
      aiStatus: 'disabled',
      error: 'AI qualification is disabled in workspace AI settings.',
    };
  }

  // 2. Atomically reserve an AI call against the tenant's monthly quota via fail-closed consume_quota
  const reserve = await consumeTenantQuota(admin, args.tenantId, 'ai_calls', 1);

  if (reserve.reason === 'rpc_error') {
    return {
      ok: false,
      aiStatus: 'none',
      error: 'Unable to verify monthly AI quota.',
    };
  }

  if (reserve.reason === 'invalid_response') {
    return {
      ok: false,
      aiStatus: 'none',
      error: 'Unable to verify workspace AI quota configuration.',
    };
  }

  if (reserve.allowed !== true) {
    const limit = reserve.quota;
    const usedCalls = reserve.used;

    await admin.from('automation_logs').insert({
      tenant_id: args.tenantId,
      lead_id: args.leadId,
      workflow: 'ai',
      action: 'ai.quota_reached',
      status: 'skipped',
      safe_metadata: {
        used: usedCalls,
        quota: limit,
        trigger_source: args.triggerSource,
      },
    });

    logSafeAiTelemetry({
      tenantId: args.tenantId,
      leadId: args.leadId,
      aiStatus: 'limit_reached',
      model: 'none',
    });

    return {
      ok: false,
      aiStatus: 'limit_reached',
      limit,
      usedCalls,
      error:
        limit > 0
          ? `Monthly AI limit reached (${usedCalls}/${limit} calls used this month).`
          : 'Monthly AI quota unavailable for current subscription status.',
    };
  }

  // 3. Resolve model & provider from environment (never hardcoded)
  let provider: AiProvider;
  let modelName: string;

  try {
    assertNoE2eMockAiInProductionRuntime();
    if (args.provider && args.modelOverride) {
      provider = args.provider;
      modelName = args.modelOverride;
    } else if (isE2eMockAiAllowedRuntime()) {
      const targetLang = args.replyLanguageOverride ?? 'en';
      modelName = 'e2e-mock-ai';
      provider = {
        async generateStructuredAnalysis() {
          const replyByLang: Record<SupportedLanguage, string> = {
            en: 'Assalam-o-Alaikum, thank you for reaching out about your property inquiry. Could you confirm your preferred viewing day and budget range so our team can share matching options?',
            roman_ur:
              'Assalam-o-Alaikum, aap ke property message ka shukriya. Meharbani farma kar apna pasandeeda visit day aur budget range share kar dein taake hum behtareen options bhej sakein.',
            ur: 'السلام علیکم، آپ کے پیغام کا شکریہ۔ براہ کرم اپنا مطلوبہ وزٹ دن اور بجٹ بتا دیں تاکہ ہماری ٹیم موزوں تفصیلات شیئر کر سکے۔',
          };
          return {
            rawText: JSON.stringify({
              summary: 'Property inquiry received; viewing schedule and budget need confirmation.',
              intent: 'property_inquiry',
              priority: 'high',
              confidence: 0.91,
              requires_human_review: false,
              missing_information: ['Preferred viewing day', 'Target budget range'],
              detected_language: targetLang,
              reply_language: targetLang,
              suggested_reply: replyByLang[targetLang],
            }),
            inputTokens: 120,
            outputTokens: 64,
            latencyMs: 12,
            model: modelName,
          };
        },
      };
    } else {
      const geminiEnv = getGeminiEnv();
      modelName = args.modelOverride ?? geminiEnv.GEMINI_MODEL;
      provider = args.provider ?? new GeminiAiProvider(geminiEnv.GEMINI_API_KEY);
    }
  } catch {
    logSafeAiTelemetry({
      tenantId: args.tenantId,
      leadId: args.leadId,
      aiStatus: 'none',
      model: 'unconfigured',
      errorCode: 'MISSING_AI_CONFIG',
    });
    return {
      ok: false,
      aiStatus: 'none',
      error: 'AI qualification configuration is incomplete.',
    };
  }

  const targetOverride = args.replyLanguageOverride ?? null;

  const built = buildQualificationPrompt({
    tenantName: tenant.name as string,
    businessType: (tenant.business_type as BusinessType | null) ?? 'other',
    knowledgeItems: (knowledgeRows ?? []) as PromptKnowledgeItem[],
    leadName: lead.name as string,
    leadInquiry: lead.inquiry as string,
    replyLanguageOverride: targetOverride,
  });

  // 4. Invoke provider with 1 retry ONLY for transient errors or schema failures
  let lastError: AiProviderError | null = null;
  let parsedOutput: AiModelOutput | null = null;
  let rawValid = false;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  let latencyMs = 0;

  const aiTunables = getAiTunablesEnv();

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptStart = performance.now();
    try {
      const genResult = await provider.generateStructuredAnalysis({
        systemInstruction: built.systemInstruction,
        userPrompt: built.userPrompt,
        model: modelName,
        maxOutputTokens: aiTunables.AI_MAX_OUTPUT_TOKENS,
        timeoutMs: args.timeoutMs ?? aiTunables.AI_TIMEOUT_MS,
      });

      inputTokens = genResult.inputTokens;
      outputTokens = genResult.outputTokens;
      latencyMs += genResult.latencyMs;

      let jsonValue: unknown;
      try {
        jsonValue = JSON.parse(genResult.rawText);
      } catch {
        jsonValue = null;
      }

      const validated = aiModelOutputSchema.safeParse(jsonValue);
      if (validated.success) {
        parsedOutput = validated.data;
        rawValid = true;
        break;
      }

      lastError = new AiProviderError('EMPTY_RESPONSE', 'Model JSON failed schema check', {
        retryable: true,
        userMessage: 'AI response needed manual review because output formatting was invalid.',
      });
    } catch (err) {
      latencyMs += Math.round(performance.now() - attemptStart);
      lastError =
        err instanceof AiProviderError
          ? err
          : new AiProviderError('UPSTREAM_ERROR', 'Unexpected AI call error', {
              retryable: true,
              userMessage: 'AI analysis could not be completed right now.',
            });

      if (!lastError.retryable) {
        break;
      }
    }
  }

  // If the configured model itself was rejected (404 / NOT_FOUND), log failed & return cleanly
  if (!rawValid && lastError?.code === 'INVALID_MODEL') {
    await admin.from('automation_logs').insert({
      tenant_id: args.tenantId,
      lead_id: args.leadId,
      workflow: 'ai',
      action: 'ai.qualification_failed',
      status: 'failed',
      safe_metadata: {
        error_code: 'INVALID_MODEL',
        model: modelName,
        latency_ms: latencyMs,
        trigger_source: args.triggerSource,
      },
    });

    logSafeAiTelemetry({
      tenantId: args.tenantId,
      leadId: args.leadId,
      aiStatus: 'none',
      model: modelName,
      latencyMs,
      errorCode: 'INVALID_MODEL',
    });

    return {
      ok: false,
      aiStatus: 'none',
      error: lastError.userMessage,
    };
  }

  // 5. Store fallback or validated analysis + apply deterministic safety checks
  const fallbackLanguage: SupportedLanguage = targetOverride ?? 'en';
  const candidateOutput = parsedOutput ?? createFallbackOutput(fallbackLanguage);
  const safety = applyDeterministicSafetyChecks({
    output: candidateOutput,
    rawValid,
    leadInquiry: built.cappedInquiry,
    approvedKnowledgeText: built.approvedKnowledgeText,
  });

  if (lastError && !rawValid && !safety.reviewReasons.includes(`provider:${lastError.code}`)) {
    safety.reviewReasons.push(`provider:${lastError.code}`);
  }

  const effectiveReplyLanguage: SupportedLanguage =
    targetOverride ?? candidateOutput.reply_language;
  const configVersion =
    typeof settings?.config_version === 'number' ? settings.config_version : null;

  const { data: insertedAnalysis, error: insertErr } = await admin
    .from('lead_ai_analyses')
    .insert({
      tenant_id: args.tenantId,
      lead_id: args.leadId,
      summary: candidateOutput.summary,
      intent: candidateOutput.intent,
      priority: candidateOutput.priority,
      suggested_reply: safety.suggestedReply,
      confidence: candidateOutput.confidence,
      requires_review: safety.requiresReview,
      review_reasons: safety.reviewReasons,
      missing_information: candidateOutput.missing_information,
      model: modelName,
      prompt_version: AI_PROMPT_VERSION,
      config_version: configVersion,
    })
    .select('id')
    .single<Pick<LeadAiAnalysisRecord, 'id'>>();

  if (insertErr || !insertedAnalysis) {
    return {
      ok: false,
      aiStatus: 'none',
      error: 'Failed saving AI analysis result.',
    };
  }

  // 6. Enforce lead status rule (ONLY new -> ai_qualified) and sync priority
  const nextStatus = rawValid
    ? resolveNextLeadStatusOnAi(lead.status as LeadStatus)
    : null;

  await admin
    .from('leads')
    .update({
      priority: candidateOutput.priority,
      ...(nextStatus ? { status: nextStatus } : {}),
    })
    .eq('tenant_id', args.tenantId)
    .eq('id', args.leadId);

  await admin.from('automation_logs').insert({
    tenant_id: args.tenantId,
    lead_id: args.leadId,
    workflow: 'ai',
    action: rawValid ? 'ai.qualified' : 'ai.qualified_fallback',
    status: rawValid ? 'success' : 'failed',
    safe_metadata: {
      analysis_id: insertedAnalysis.id,
      intent: candidateOutput.intent,
      priority: candidateOutput.priority,
      requires_review: safety.requiresReview,
      reply_language: effectiveReplyLanguage,
      raw_valid: rawValid,
      model: modelName,
      trigger_source: args.triggerSource,
      actor_user_id: args.actorUserId ?? null,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      latency_ms: latencyMs,
    },
  });

  logSafeAiTelemetry({
    tenantId: args.tenantId,
    leadId: args.leadId,
    analysisId: insertedAnalysis.id,
    aiStatus: 'completed',
    model: modelName,
    inputTokens,
    outputTokens,
    latencyMs,
  });

  return {
    ok: rawValid,
    aiStatus: 'completed',
    analysisId: insertedAnalysis.id,
    ...(rawValid
      ? {}
      : {
          error:
            lastError?.userMessage ??
            'AI output could not be validated; a fallback flagged draft was saved for review.',
        }),
  };
}
