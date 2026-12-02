import 'server-only';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { tryReadCanonicalPlanLimit } from '@/lib/plans/limits';
import { MAX_KNOWLEDGE_ITEMS, MAX_KNOWLEDGE_TOTAL_CHARS } from '@/lib/ai/prompts';
import { detectLanguageFromText, inferReplyLanguageFromText } from '@/lib/ai/safety';
import type {
  AiStatus,
  BusinessKnowledgeRecord,
  LeadAiAnalysisRecord,
  LeadAiAnalysisView,
  LeadMetadata,
} from '@/types/database';

export interface AiUsageSnapshot {
  aiCallsUsed: number;
  aiCallsLimit: number | null;
  aiEnabled: boolean;
}

export function toLeadAiAnalysisView(
  record: LeadAiAnalysisRecord,
  leadInquiry?: string | null
): LeadAiAnalysisView {
  const detected_language = detectLanguageFromText(leadInquiry ?? record.summary);
  const reply_language = inferReplyLanguageFromText(record.suggested_reply, leadInquiry);
  return {
    ...record,
    detected_language,
    reply_language,
  };
}

export function deriveLeadAiStatus(params: {
  analyses: ReadonlyArray<Pick<LeadAiAnalysisRecord, 'id'>>;
  aiEnabled: boolean;
  metadata?: LeadMetadata | Record<string, unknown> | null;
}): AiStatus {
  if (!params.aiEnabled) return 'disabled';
  if (params.analyses.length > 0) return 'completed';
  if (
    params.metadata &&
    typeof params.metadata === 'object' &&
    ((params.metadata as Record<string, unknown>).over_quota === true ||
      (params.metadata as Record<string, unknown>).daily_cap_exceeded === true)
  ) {
    return 'limit_reached';
  }
  return 'none';
}

export async function getAiUsageSummary(tenantId: string): Promise<AiUsageSnapshot> {
  const admin = createAdminClient();
  const periodStart = `${new Date().toISOString().slice(0, 7)}-01`;

  const [{ data: settings }, { data: sub }, { data: usage }] = await Promise.all([
    admin
      .from('automation_settings')
      .select('ai_enabled')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    admin
      .from('subscriptions')
      .select('plans(limits_json)')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    admin
      .from('usage_monthly')
      .select('ai_calls')
      .eq('tenant_id', tenantId)
      .eq('period_start', periodStart)
      .maybeSingle(),
  ]);

  const joinedPlan = sub?.plans
    ? Array.isArray(sub.plans)
      ? sub.plans[0]
      : sub.plans
    : null;
  const limitsObj = (joinedPlan as { limits_json?: unknown } | null)?.limits_json;
  const aiCallsLimit = tryReadCanonicalPlanLimit(limitsObj, 'ai_calls_per_month');

  return {
    aiCallsUsed: typeof usage?.ai_calls === 'number' ? usage.ai_calls : 0,
    aiCallsLimit,
    aiEnabled: settings?.ai_enabled ?? true,
  };
}

export interface TenantAutomationSettingsSnapshot {
  aiEnabled: boolean;
  autoSendEnabled: boolean;
  notifyEmail: string;
  senderName: string;
  replyToEmail: string;
  autoSendTestedAt: string | null;
  followupEnabled: boolean;
  delayHours: number;
  maxFollowups: number;
  digestEnabled: boolean;
  configVersion: number;
}

export async function getTenantAutomationSettings(
  tenantId: string
): Promise<TenantAutomationSettingsSnapshot> {
  const supabase = await createClient();
  const { data: settingsRow } = await supabase
    .from('automation_settings')
    .select(
      'ai_enabled, auto_send_enabled, notify_email, sender_name, reply_to_email, auto_send_tested_at, followup_enabled, delay_hours, max_followups, digest_enabled, config_version'
    )
    .eq('tenant_id', tenantId)
    .maybeSingle();

  return {
    aiEnabled: settingsRow?.ai_enabled ?? true,
    autoSendEnabled: settingsRow?.auto_send_enabled ?? false,
    notifyEmail: (settingsRow?.notify_email as string | null) ?? '',
    senderName: (settingsRow?.sender_name as string | null) ?? '',
    replyToEmail: (settingsRow?.reply_to_email as string | null) ?? '',
    autoSendTestedAt: (settingsRow?.auto_send_tested_at as string | null) ?? null,
    followupEnabled: settingsRow?.followup_enabled ?? false,
    delayHours: typeof settingsRow?.delay_hours === 'number' ? settingsRow.delay_hours : 48,
    maxFollowups: typeof settingsRow?.max_followups === 'number' ? settingsRow.max_followups : 1,
    digestEnabled: settingsRow?.digest_enabled ?? true,
    configVersion:
      typeof settingsRow?.config_version === 'number' ? settingsRow.config_version : 1,
  };
}

export async function getAiSettingsAndKnowledge(tenantId: string): Promise<{
  settings: TenantAutomationSettingsSnapshot;
  knowledgeItems: BusinessKnowledgeRecord[];
  approvedCount: number;
  approvedChars: number;
  exceedsPromptCap: boolean;
  usage: AiUsageSnapshot;
}> {
  const supabase = await createClient();

  const [settings, { data: knowledgeRows, error: knowledgeErr }, usage] =
    await Promise.all([
      getTenantAutomationSettings(tenantId),
      supabase
        .from('business_knowledge')
        .select('*')
        .eq('tenant_id', tenantId)
        .order('updated_at', { ascending: false }),
      getAiUsageSummary(tenantId),
    ]);

  if (knowledgeErr) {
    throw new Error('Unable to load business knowledge.');
  }

  const items = (knowledgeRows ?? []) as BusinessKnowledgeRecord[];
  let approvedCount = 0;
  let approvedChars = 0;

  for (const item of items) {
    if (item.approved) {
      approvedCount += 1;
      approvedChars += item.question.trim().length + item.answer.trim().length;
    }
  }

  return {
    settings,
    knowledgeItems: items,
    approvedCount,
    approvedChars,
    exceedsPromptCap:
      approvedCount > MAX_KNOWLEDGE_ITEMS || approvedChars > MAX_KNOWLEDGE_TOTAL_CHARS,
    usage,
  };
}

export async function getLeadAiAnalyses(
  tenantId: string,
  leadId: string,
  leadInquiry?: string | null
): Promise<LeadAiAnalysisView[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('lead_ai_analyses')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('lead_id', leadId)
    .order('created_at', { ascending: false })
    .limit(15);

  if (error) {
    throw new Error('Unable to load AI analyses.');
  }

  return ((data ?? []) as LeadAiAnalysisRecord[]).map((row) =>
    toLeadAiAnalysisView(row, leadInquiry)
  );
}
