'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { getAiTunablesEnv } from '@/lib/env.server';
import { SupabaseRateLimiter } from '@/lib/rate-limit/supabase-limiter';
import { qualifyLeadWithAi } from '@/lib/ai/service';
import {
  aiSettingsSchema,
  knowledgeItemSchema,
  runQualificationSchema,
  updateLeadAiAnalysisSchema,
} from '@/lib/validation/ai';
import type { ActionResult } from '@/actions/leads';
import type { AiStatus, LeadPriority, SupportedLanguage } from '@/types/database';

async function requireWorkspaceContext() {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx || !ctx.workspace || ctx.workspace.status !== 'active') return null;
  return ctx;
}

export async function updateAiSettingsAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    aiEnabled: boolean;
    notifyEmail: string;
    followupEnabled?: boolean;
    delayHours?: number;
  }>
> {
  const ctx = await requireWorkspaceContext();
  if (!ctx || !ctx.workspace) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }
  if (ctx.workspace.role !== 'owner' && ctx.workspace.role !== 'admin') {
    return { ok: false, error: 'Only workspace owners or admins can update AI settings.' };
  }

  const parsed = aiSettingsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid AI settings payload.',
    };
  }

  const supabase = await createClient();
  const cleanNotifyEmail = parsed.data.notifyEmail?.trim().toLowerCase() ?? '';
  const updatePayload: Record<string, unknown> = {
    ai_enabled: parsed.data.aiEnabled,
  };

  if (parsed.data.notifyEmail !== undefined) {
    updatePayload.notify_email = cleanNotifyEmail.length > 0 ? cleanNotifyEmail : null;
  }
  if (typeof parsed.data.followupEnabled === 'boolean') {
    updatePayload.followup_enabled = parsed.data.followupEnabled;
  }
  if (typeof parsed.data.delayHours === 'number') {
    updatePayload.delay_hours = parsed.data.delayHours;
  }

  const { error } = await supabase
    .from('automation_settings')
    .update(updatePayload)
    .eq('tenant_id', ctx.workspace.tenantId);

  if (error) {
    if (error.code === '23514') {
      return {
        ok: false,
        error: 'Please check your follow-up delay hours (1 to 720) and email settings.',
      };
    }
    return { ok: false, error: 'Unable to save AI settings right now.' };
  }

  revalidatePath('/settings/ai');
  revalidatePath('/dashboard');

  return {
    ok: true,
    data: {
      aiEnabled: parsed.data.aiEnabled,
      notifyEmail: cleanNotifyEmail,
      followupEnabled: parsed.data.followupEnabled,
      delayHours: parsed.data.delayHours,
    },
  };
}

export async function upsertKnowledgeItemAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await requireWorkspaceContext();
  if (!ctx || !ctx.workspace) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }
  if (ctx.workspace.role !== 'owner' && ctx.workspace.role !== 'admin') {
    return { ok: false, error: 'Only workspace owners or admins can manage business knowledge.' };
  }

  const parsed = knowledgeItemSchema.safeParse(rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Please check the knowledge item fields.',
      fieldErrors,
    };
  }

  const supabase = await createClient();

  if (parsed.data.id) {
    const { data, error } = await supabase
      .from('business_knowledge')
      .update({
        category: parsed.data.category,
        question: parsed.data.question,
        answer: parsed.data.answer,
        approved: parsed.data.approved,
      })
      .eq('tenant_id', ctx.workspace.tenantId)
      .eq('id', parsed.data.id)
      .select('id')
      .single();

    if (error || !data) {
      return { ok: false, error: 'Unable to update knowledge item.' };
    }

    revalidatePath('/settings/ai');
    return { ok: true, data: { id: data.id as string } };
  }

  const { data, error } = await supabase
    .from('business_knowledge')
    .insert({
      tenant_id: ctx.workspace.tenantId,
      category: parsed.data.category,
      question: parsed.data.question,
      answer: parsed.data.answer,
      approved: parsed.data.approved,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { ok: false, error: 'Unable to create knowledge item.' };
  }

  revalidatePath('/settings/ai');
  return { ok: true, data: { id: data.id as string } };
}

const toggleApprovalSchema = z.object({
  id: z.string().uuid('Invalid knowledge item ID'),
  approved: z.boolean(),
});

export async function toggleKnowledgeApprovalAction(
  rawInput: unknown
): Promise<ActionResult<{ approved: boolean }>> {
  const ctx = await requireWorkspaceContext();
  if (!ctx || !ctx.workspace) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }
  if (ctx.workspace.role !== 'owner' && ctx.workspace.role !== 'admin') {
    return { ok: false, error: 'Only workspace owners or admins can approve knowledge items.' };
  }

  const parsed = toggleApprovalSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid approval update request.' };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('business_knowledge')
    .update({
      approved: parsed.data.approved,
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.id);

  if (error) {
    return { ok: false, error: 'Unable to update knowledge approval right now.' };
  }

  revalidatePath('/settings/ai');
  return { ok: true, data: { approved: parsed.data.approved } };
}

const deleteKnowledgeSchema = z.object({
  id: z.string().uuid('Invalid knowledge item ID'),
});

export async function deleteKnowledgeItemAction(
  rawInput: unknown
): Promise<ActionResult<{ deleted: true }>> {
  const ctx = await requireWorkspaceContext();
  if (!ctx || !ctx.workspace) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }
  if (ctx.workspace.role !== 'owner' && ctx.workspace.role !== 'admin') {
    return { ok: false, error: 'Only workspace owners or admins can delete knowledge items.' };
  }

  const parsed = deleteKnowledgeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid delete request.' };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('business_knowledge')
    .delete()
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.id);

  if (error) {
    return { ok: false, error: 'Unable to delete knowledge item.' };
  }

  revalidatePath('/settings/ai');
  return { ok: true, data: { deleted: true } };
}

export async function runLeadQualificationAction(
  leadId: string,
  replyLanguageOverride?: SupportedLanguage | null
): Promise<ActionResult<{ aiStatus: AiStatus; analysisId?: string }>> {
  const ctx = await requireWorkspaceContext();
  if (!ctx || !ctx.workspace) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = runQualificationSchema.safeParse({
    leadId,
    replyLanguageOverride: replyLanguageOverride ?? null,
  });
  if (!parsed.success) {
    return { ok: false, error: 'Invalid AI qualification request.' };
  }

  const aiTunables = getAiTunablesEnv();
  const rateLimiter = new SupabaseRateLimiter();
  const rateCheck = await rateLimiter.check(
    `ai_qualify:${ctx.userId}`,
    aiTunables.AI_MANUAL_RATE_LIMIT,
    aiTunables.AI_MANUAL_RATE_WINDOW_SECONDS
  );
  if (!rateCheck.allowed) {
    return {
      ok: false,
      error: 'Too many AI draft requests. Please wait a minute and try again.',
    };
  }

  const utcDay = new Date().toISOString().slice(0, 10);
  const dailyTenantCheck = await rateLimiter.check(
    `ai_daily_tenant:${ctx.workspace.tenantId}:${utcDay}`,
    aiTunables.AI_MANUAL_DAILY_CAP,
    aiTunables.AI_MANUAL_DAILY_WINDOW_SECONDS
  );
  if (!dailyTenantCheck.allowed) {
    return {
      ok: false,
      error: `Daily manual AI analysis limit reached for this workspace (${aiTunables.AI_MANUAL_DAILY_CAP} per day). Please try again tomorrow.`,
    };
  }

  const supabase = await createClient();
  const { data: leadRow, error: leadErr } = await supabase
    .from('leads')
    .select('id')
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId)
    .maybeSingle();

  if (leadErr || !leadRow) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const result = await qualifyLeadWithAi({
    tenantId: ctx.workspace.tenantId,
    leadId: parsed.data.leadId,
    replyLanguageOverride: parsed.data.replyLanguageOverride ?? null,
    triggerSource: 'manual',
    actorUserId: ctx.userId,
  });

  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath('/leads');
  revalidatePath('/dashboard');

  if (!result.ok) {
    return {
      ok: false,
      error: result.error ?? 'AI qualification could not be completed.',
    };
  }

  return {
    ok: true,
    data: {
      aiStatus: result.aiStatus,
      analysisId: result.analysisId,
    },
  };
}

export async function updateLeadAiAnalysisAction(rawInput: unknown): Promise<
  ActionResult<{
    analysisId: string;
    summary: string;
    priority: LeadPriority;
    suggestedReply: string | null;
    requiresReview: boolean;
    editedAt: string | null;
  }>
> {
  const ctx = await requireWorkspaceContext();
  if (!ctx || !ctx.workspace) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = updateLeadAiAnalysisSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid AI analysis edit request.',
    };
  }

  const supabase = await createClient();
  const cleanReply = parsed.data.suggestedReply?.trim() ?? '';
  const nextSuggestedReply = cleanReply.length > 0 ? cleanReply : null;

  // User-session update lets RLS analyses_update + trg_lead_ai_analyses_stamp_edit stamp edited_by & edited_at.
  const { data: updated, error: updateErr } = await supabase
    .from('lead_ai_analyses')
    .update({
      summary: parsed.data.summary,
      priority: parsed.data.priority,
      suggested_reply: nextSuggestedReply,
      requires_review: parsed.data.requiresReview,
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('lead_id', parsed.data.leadId)
    .eq('id', parsed.data.analysisId)
    .select('id, summary, priority, suggested_reply, requires_review, edited_at')
    .maybeSingle();

  if (updateErr || !updated) {
    return {
      ok: false,
      error: 'Unable to save AI analysis edits right now.',
    };
  }

  // Keep parent lead.priority in sync when editing the most recent analysis.
  const { data: latest } = await supabase
    .from('lead_ai_analyses')
    .select('id')
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('lead_id', parsed.data.leadId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latest?.id === parsed.data.analysisId) {
    await supabase
      .from('leads')
      .update({ priority: parsed.data.priority })
      .eq('tenant_id', ctx.workspace.tenantId)
      .eq('id', parsed.data.leadId);
  }

  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath('/leads');
  revalidatePath('/dashboard');

  return {
    ok: true,
    data: {
      analysisId: updated.id as string,
      summary: updated.summary as string,
      priority: updated.priority as LeadPriority,
      suggestedReply: (updated.suggested_reply as string | null) ?? null,
      requiresReview: Boolean(updated.requires_review),
      editedAt: (updated.edited_at as string | null) ?? null,
    },
  };
}
