'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { buildMailtoUrl, buildWhatsAppClickToChatUrl } from '@/lib/replies/builders';
import { validateStatusTransition, type LeadStatus } from '@/lib/leads/lifecycle';
import { computeTomorrowAt10InTimezone, evaluateReminderAction } from '@/lib/reminders/rules';
import { cancelLeadFollowupJobsWithReason } from '@/lib/reminders/jobs';
import {
  leadIdOnlySchema,
  markContactedSchema,
  openReplyClickSchema,
  scheduleReminderSchema,
} from '@/lib/validation/sending';
import type { ActionResult } from '@/actions/leads';
import type { ContactChannel } from '@/types/database';

async function requireMemberContext() {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx || !ctx.workspace || ctx.workspace.status !== 'active') return null;
  return {
    userId: ctx.userId,
    workspace: ctx.workspace,
  };
}

async function resolveEditedFromAi(params: {
  tenantId: string;
  leadId: string;
  aiAnalysisId: string | null | undefined;
  submittedMessage: string;
}): Promise<{ aiAnalysisId: string | null; editedFromAi: boolean }> {
  if (!params.aiAnalysisId) {
    return { aiAnalysisId: null, editedFromAi: false };
  }
  const supabase = await createClient();
  const { data: analysis } = await supabase
    .from('lead_ai_analyses')
    .select('id, suggested_reply')
    .eq('tenant_id', params.tenantId)
    .eq('lead_id', params.leadId)
    .eq('id', params.aiAnalysisId)
    .maybeSingle();

  if (!analysis) {
    return { aiAnalysisId: null, editedFromAi: false };
  }

  const suggested = (analysis.suggested_reply as string | null) ?? '';
  const edited = params.submittedMessage.trim() !== suggested.trim();
  return { aiAnalysisId: analysis.id as string, editedFromAi: edited };
}

async function loadLeadAndSuppressionState(tenantId: string, leadId: string) {
  const supabase = await createClient();
  const { data: lead, error } = await supabase
    .from('leads')
    .select('id, tenant_id, name, email, phone, status, archived_at, last_contacted_at')
    .eq('tenant_id', tenantId)
    .eq('id', leadId)
    .maybeSingle();

  if (error || !lead) {
    return null;
  }

  const admin = createAdminClient();
  let isEmailSuppressed = lead.status === 'unsubscribed';
  if (!isEmailSuppressed && lead.email) {
    const { data: sup } = await admin
      .from('suppression_list')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('email', (lead.email as string).trim().toLowerCase())
      .limit(1);
    isEmailSuppressed = Boolean(sup && sup.length > 0);
  }

  const { data: settings } = await supabase
    .from('automation_settings')
    .select('followup_enabled, delay_hours')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  return {
    supabase,
    admin,
    lead: {
      id: lead.id as string,
      name: lead.name as string,
      email: lead.email as string,
      phone: (lead.phone as string | null) ?? null,
      status: lead.status as LeadStatus,
      archivedAt: (lead.archived_at as string | null) ?? null,
    },
    isEmailSuppressed,
    settings: {
      followupEnabled: settings?.followup_enabled ?? false,
      delayHours: typeof settings?.delay_hours === 'number' ? settings.delay_hours : 48,
    },
  };
}

export async function openWhatsAppReplyAction(
  rawInput: unknown
): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = openReplyClickSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid reply payload.' };
  }

  const state = await loadLeadAndSuppressionState(ctx.workspace.tenantId, parsed.data.leadId);
  if (!state) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const built = buildWhatsAppClickToChatUrl({
    phone: state.lead.phone,
    message: parsed.data.message,
    leadStatus: state.lead.status,
    isEmailSuppressed: state.isEmailSuppressed,
  });

  if (!built.ok) {
    return { ok: false, error: built.error };
  }

  const aiMeta = await resolveEditedFromAi({
    tenantId: ctx.workspace.tenantId,
    leadId: state.lead.id,
    aiAnalysisId: parsed.data.aiAnalysisId,
    submittedMessage: built.cappedMessage,
  });

  const { error: logErr } = await state.admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: state.lead.id,
    workflow: 'sending',
    action: 'reply.opened_whatsapp',
    status: 'success',
    safe_metadata: {
      channel: 'whatsapp',
      ai_analysis_id: aiMeta.aiAnalysisId,
      edited_from_ai: aiMeta.editedFromAi,
      message_length: built.messageLength,
      actor_user_id: ctx.userId,
    },
  });

  if (logErr) {
    return { ok: false, error: 'Unable to log WhatsApp reply right now.' };
  }

  revalidatePath(`/leads/${state.lead.id}`);
  revalidatePath('/activity');
  revalidatePath('/dashboard');

  return { ok: true, data: { url: built.url } };
}

export async function openMailtoReplyAction(
  rawInput: unknown
): Promise<ActionResult<{ url: string }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = openReplyClickSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid email draft payload.' };
  }

  const state = await loadLeadAndSuppressionState(ctx.workspace.tenantId, parsed.data.leadId);
  if (!state) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const defaultSubject = `Re: ${ctx.workspace.name} — Your inquiry`;
  const built = buildMailtoUrl({
    email: state.lead.email,
    subject: parsed.data.subject?.trim() || defaultSubject,
    body: parsed.data.message,
    leadStatus: state.lead.status,
    isEmailSuppressed: state.isEmailSuppressed,
  });

  if (!built.ok) {
    return { ok: false, error: built.error };
  }

  const aiMeta = await resolveEditedFromAi({
    tenantId: ctx.workspace.tenantId,
    leadId: state.lead.id,
    aiAnalysisId: parsed.data.aiAnalysisId,
    submittedMessage: built.cappedMessage,
  });

  const { error: logErr } = await state.admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: state.lead.id,
    workflow: 'sending',
    action: 'reply.opened_email',
    status: 'success',
    safe_metadata: {
      channel: 'email',
      ai_analysis_id: aiMeta.aiAnalysisId,
      edited_from_ai: aiMeta.editedFromAi,
      message_length: built.messageLength,
      actor_user_id: ctx.userId,
    },
  });

  if (logErr) {
    return { ok: false, error: 'Unable to log email open right now.' };
  }

  revalidatePath(`/leads/${state.lead.id}`);
  revalidatePath('/activity');
  revalidatePath('/dashboard');

  return { ok: true, data: { url: built.url } };
}

export async function copyReplyAction(
  rawInput: unknown
): Promise<ActionResult<{ copiedLength: number }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = openReplyClickSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid reply message.' };
  }

  const state = await loadLeadAndSuppressionState(ctx.workspace.tenantId, parsed.data.leadId);
  if (!state) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  if (state.lead.status === 'unsubscribed' || state.isEmailSuppressed) {
    return {
      ok: false,
      error: 'This lead opted out ("Do not contact"). Replies are blocked.',
    };
  }

  const cleanMessage = parsed.data.message.trim().slice(0, 1500);
  const aiMeta = await resolveEditedFromAi({
    tenantId: ctx.workspace.tenantId,
    leadId: state.lead.id,
    aiAnalysisId: parsed.data.aiAnalysisId,
    submittedMessage: cleanMessage,
  });

  const { error: logErr } = await state.admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: state.lead.id,
    workflow: 'sending',
    action: 'reply.copied',
    status: 'success',
    safe_metadata: {
      channel: 'copy',
      ai_analysis_id: aiMeta.aiAnalysisId,
      edited_from_ai: aiMeta.editedFromAi,
      message_length: cleanMessage.length,
      actor_user_id: ctx.userId,
    },
  });

  if (logErr) {
    return { ok: false, error: 'Unable to log copy event right now.' };
  }

  revalidatePath(`/leads/${state.lead.id}`);
  revalidatePath('/activity');
  revalidatePath('/dashboard');

  return { ok: true, data: { copiedLength: cleanMessage.length } };
}

export async function markLeadContactedAction(
  rawInput: unknown
): Promise<ActionResult<{ status: LeadStatus; reminderScheduled: boolean }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = markContactedSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid mark contacted request.' };
  }

  const state = await loadLeadAndSuppressionState(ctx.workspace.tenantId, parsed.data.leadId);
  if (!state) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const transition = validateStatusTransition(state.lead.status, 'contacted');
  if (!transition.valid) {
    return { ok: false, error: transition.reason };
  }

  const nowIso = new Date().toISOString();
  const channel: ContactChannel = parsed.data.channel;

  const { error: updateErr } = await state.supabase
    .from('leads')
    .update({
      status: 'contacted',
      last_contacted_at: nowIso,
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', state.lead.id);

  if (updateErr) {
    return { ok: false, error: 'Failed marking lead contacted.' };
  }

  await state.admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: state.lead.id,
    workflow: 'crm',
    action: 'lead.contacted',
    status: 'success',
    safe_metadata: {
      from: state.lead.status,
      to: 'contacted',
      channel,
      actor_user_id: ctx.userId,
    },
  });

  const decision = evaluateReminderAction({
    trigger: 'contact_logged',
    lead: {
      status: state.lead.status,
      archivedAt: state.lead.archivedAt,
      isEmailSuppressed: state.isEmailSuppressed,
    },
    settings: state.settings,
  });

  let reminderScheduled = false;
  if (decision.action === 'schedule') {
    const { data: existingPending } = await state.admin
      .from('automation_jobs')
      .select('id')
      .eq('tenant_id', ctx.workspace.tenantId)
      .eq('lead_id', state.lead.id)
      .eq('event_type', 'followup')
      .eq('status', 'pending')
      .limit(1);

    if (!existingPending || existingPending.length === 0) {
      const { error: insErr } = await state.admin.from('automation_jobs').insert({
        tenant_id: ctx.workspace.tenantId,
        lead_id: state.lead.id,
        event_type: 'followup',
        status: 'pending',
        run_after: decision.runAfter.toISOString(),
        idempotency_key: `followup:${state.lead.id}:${randomUUID()}`,
        payload: { trigger: 'contact_logged', channel },
      });
      if (!insErr) {
        reminderScheduled = true;
      }
    }
  }

  revalidatePath(`/leads/${state.lead.id}`);
  revalidatePath('/leads');
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return {
    ok: true,
    data: { status: 'contacted', reminderScheduled },
  };
}

export async function markLeadRepliedAction(
  rawInput: unknown
): Promise<ActionResult<{ cancelledCount: number }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = leadIdOnlySchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid lead ID.' };
  }

  const state = await loadLeadAndSuppressionState(ctx.workspace.tenantId, parsed.data.leadId);
  if (!state) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const { data: pendingBefore } = await state.admin
    .from('automation_jobs')
    .select('id')
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('lead_id', state.lead.id)
    .in('event_type', ['followup', 'send_reply'])
    .in('status', ['pending', 'failed']);

  // Trigger trg_leads_stop_automation cancels pending/failed followup & send_reply jobs
  const { error: updErr } = await state.supabase
    .from('leads')
    .update({
      replied_at: new Date().toISOString(),
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', state.lead.id);

  if (updErr) {
    return { ok: false, error: 'Failed recording reply.' };
  }

  await state.admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: state.lead.id,
    workflow: 'crm',
    action: 'lead.replied',
    status: 'success',
    safe_metadata: {
      channel: 'other',
      cancelled_jobs: pendingBefore?.length ?? 0,
      actor_user_id: ctx.userId,
    },
  });

  revalidatePath(`/leads/${state.lead.id}`);
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return { ok: true, data: { cancelledCount: pendingBefore?.length ?? 0 } };
}

export async function unsubscribeLeadAction(
  rawInput: unknown
): Promise<ActionResult<{ suppressedEmail: string | null }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = leadIdOnlySchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid lead ID.' };
  }

  const state = await loadLeadAndSuppressionState(ctx.workspace.tenantId, parsed.data.leadId);
  if (!state) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  // Trigger trg_leads_stop_automation automatically sets unsubscribed_at, inserts into
  // suppression_list, and cancels pending/failed followup & send_reply automation_jobs.
  const { error: updateErr } = await state.supabase
    .from('leads')
    .update({
      status: 'unsubscribed',
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', state.lead.id);

  if (updateErr) {
    return { ok: false, error: 'Failed marking lead unsubscribed.' };
  }

  const suppressedEmail = state.lead.email.trim().toLowerCase();

  await state.admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: state.lead.id,
    workflow: 'crm',
    action: 'lead.unsubscribed',
    status: 'success',
    safe_metadata: {
      previous_status: state.lead.status,
      suppressed_email: true,
      actor_user_id: ctx.userId,
    },
  });

  revalidatePath(`/leads/${state.lead.id}`);
  revalidatePath('/leads');
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return { ok: true, data: { suppressedEmail } };
}

export async function scheduleManualReminderAction(
  rawInput: unknown
): Promise<ActionResult<{ jobId: string; runAfter: string }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = scheduleReminderSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid reminder request.' };
  }

  const state = await loadLeadAndSuppressionState(ctx.workspace.tenantId, parsed.data.leadId);
  if (!state) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const now = new Date();
  let targetDate: Date;

  if (parsed.data.mode === 'tomorrow_10am') {
    targetDate = computeTomorrowAt10InTimezone(ctx.workspace.timezone, now);
  } else if (parsed.data.mode === 'in_3_days') {
    targetDate = new Date(now.getTime() + 72 * 60 * 60 * 1000);
  } else {
    if (!parsed.data.customIso) {
      return { ok: false, error: 'Select a date and time for the custom reminder.' };
    }
    targetDate = new Date(parsed.data.customIso);
    if (Number.isNaN(targetDate.getTime())) {
      return { ok: false, error: 'Enter a valid reminder date and time.' };
    }
    if (targetDate.getTime() < now.getTime() - 60_000) {
      return { ok: false, error: 'Reminder time must be in the future.' };
    }
  }

  const decision = evaluateReminderAction({
    trigger: 'manual_schedule',
    lead: {
      status: state.lead.status,
      archivedAt: state.lead.archivedAt,
      isEmailSuppressed: state.isEmailSuppressed,
    },
    settings: state.settings,
    customRunAfter: targetDate,
    now,
  });

  if (decision.action !== 'schedule') {
    const reasonText =
      decision.action === 'cancel' || decision.action === 'none'
        ? decision.reason
        : 'ineligible';
    return {
      ok: false,
      error: `Cannot schedule reminder for this lead (${reasonText}).`,
    };
  }

  const nowIso = now.toISOString();
  await cancelLeadFollowupJobsWithReason(state.admin, {
    tenantId: ctx.workspace.tenantId,
    leadId: state.lead.id,
    reason: 'replaced_by_manual_schedule',
    statuses: ['pending'],
    completedAtIso: nowIso,
  });

  const { data: insertedJob, error: insErr } = await state.admin
    .from('automation_jobs')
    .insert({
      tenant_id: ctx.workspace.tenantId,
      lead_id: state.lead.id,
      event_type: 'followup',
      status: 'pending',
      run_after: decision.runAfter.toISOString(),
      idempotency_key: `followup:${state.lead.id}:${randomUUID()}`,
      payload: { trigger: 'manual_schedule', actor_user_id: ctx.userId },
    })
    .select('id')
    .single();

  if (insErr || !insertedJob) {
    return {
      ok: false,
      error: 'Unable to schedule follow-up reminder.',
    };
  }

  revalidatePath(`/leads/${state.lead.id}`);
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return {
    ok: true,
    data: {
      jobId: insertedJob.id as string,
      runAfter: decision.runAfter.toISOString(),
    },
  };
}

export async function cancelLeadRemindersAction(
  rawInput: unknown
): Promise<ActionResult<{ cancelledCount: number }>> {
  const ctx = await requireMemberContext();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = leadIdOnlySchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid lead ID.' };
  }

  const supabase = await createClient();
  const { data: visibleLead } = await supabase
    .from('leads')
    .select('id')
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId)
    .maybeSingle();

  if (!visibleLead) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const admin = createAdminClient();
  const { cancelledCount, error } = await cancelLeadFollowupJobsWithReason(admin, {
    tenantId: ctx.workspace.tenantId,
    leadId: parsed.data.leadId,
    reason: 'cancelled_by_user',
    statuses: ['pending', 'failed'],
  });

  if (error) {
    return { ok: false, error: 'Unable to cancel reminders right now.' };
  }

  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return {
    ok: true,
    data: { cancelledCount },
  };
}
