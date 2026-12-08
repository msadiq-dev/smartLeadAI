'use server';

import { revalidatePath } from 'next/cache';
import { analyzeLead } from '@/lib/ai/analyze';
import { regenerateReply } from '@/lib/ai/regenerate-reply';
import type { AiLanguage } from '@/lib/ai/schema';
import {
  sendReplyEmail,
  type SendReplyEmailResult,
} from '@/lib/email/send-reply';
import { getSafeErrorMessage } from '@/lib/errors';
import { scheduleFirstContactReminderJob } from '@/lib/jobs/schedule-reminder';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import {
  addLeadNoteSchema,
  logCopiedReplySchema,
  reanalyzeLeadSchema,
  recordWhatsAppClickSchema,
  regenerateLeadReplySchema,
  toggleArchiveLeadSchema,
  updateLeadAssigneeSchema,
  updateLeadPrioritySchema,
  updateLeadStatusSchema,
} from '@/lib/validation/leads';

export interface LeadActionResult {
  ok: boolean;
  message: string;
  reason?: string;
  timestamp?: number;
}

export interface RegenerateReplyActionResult extends LeadActionResult {
  suggestedReply?: string;
  replyLanguage?: AiLanguage;
  requiresReview?: boolean;
}

export async function addLeadNoteAction(
  _prevState: LeadActionResult | null,
  formData: FormData
): Promise<LeadActionResult> {
  const parsed = addLeadNoteSchema.safeParse({
    leadId: formData.get('leadId'),
    note: formData.get('note'),
  });

  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid note.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const { data: lead } = await supabase
    .from('leads')
    .select('id')
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  if (!lead) {
    return { ok: false, message: 'Lead not found.' };
  }

  const { error } = await supabase.from('lead_events').insert({
    tenant_id: membership.tenant.id,
    lead_id: lead.id,
    event_type: 'note',
    actor_user_id: membership.user.id,
    payload: { note: parsed.data.note },
  });

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }

  revalidatePath(`/app/leads/${lead.id}`);
  return { ok: true, message: 'Note added.', timestamp: Date.now() };
}

export async function updateLeadStatusAction(input: {
  leadId: string;
  status: string;
}): Promise<LeadActionResult> {
  const parsed = updateLeadStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid status.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const { data: currentLead } = await supabase
    .from('leads')
    .select('id, status')
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  if (!currentLead) {
    return { ok: false, message: 'Lead not found.' };
  }

  if (currentLead.status === parsed.data.status) {
    return { ok: true, message: 'Status is already up to date.' };
  }

  const { error: updateError } = await supabase
    .from('leads')
    .update({ status: parsed.data.status })
    .eq('id', currentLead.id)
    .eq('tenant_id', membership.tenant.id);

  if (updateError) {
    return { ok: false, message: getSafeErrorMessage(updateError) };
  }

  const { error: eventError } = await supabase.from('lead_events').insert({
    tenant_id: membership.tenant.id,
    lead_id: currentLead.id,
    event_type: 'status_change',
    actor_user_id: membership.user.id,
    payload: {
      from: currentLead.status,
      to: parsed.data.status,
    },
  });

  if (eventError) {
    return { ok: false, message: getSafeErrorMessage(eventError) };
  }

  if (parsed.data.status === 'contacted') {
    await scheduleFirstContactReminderJob(
      membership.tenant.id,
      currentLead.id
    ).catch(() => {});
  }

  revalidatePath(`/app/leads/${currentLead.id}`);
  revalidatePath('/app/leads');
  return { ok: true, message: 'Status updated.' };
}

export async function updateLeadPriorityAction(input: {
  leadId: string;
  priority: string;
}): Promise<LeadActionResult> {
  const parsed = updateLeadPrioritySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid priority.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const { data: updated, error } = await supabase
    .from('leads')
    .update({ priority: parsed.data.priority })
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .select('id')
    .maybeSingle();

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }
  if (!updated) {
    return { ok: false, message: 'Lead not found.' };
  }

  revalidatePath(`/app/leads/${updated.id}`);
  revalidatePath('/app/leads');
  return { ok: true, message: 'Priority updated.' };
}

export async function updateLeadAssigneeAction(input: {
  leadId: string;
  assignedTo: string;
}): Promise<LeadActionResult> {
  const parsed = updateLeadAssigneeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid assignee.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const nextAssignee = parsed.data.assignedTo || null;
  if (nextAssignee) {
    const { data: activeMember } = await supabase
      .from('tenant_members')
      .select('user_id')
      .eq('tenant_id', membership.tenant.id)
      .eq('user_id', nextAssignee)
      .eq('status', 'active')
      .maybeSingle();

    if (!activeMember) {
      return {
        ok: false,
        message: 'Selected user is not an active member of this workspace.',
      };
    }
  }

  const { data: updated, error } = await supabase
    .from('leads')
    .update({ assigned_to: nextAssignee })
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .select('id')
    .maybeSingle();

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }
  if (!updated) {
    return { ok: false, message: 'Lead not found.' };
  }

  revalidatePath(`/app/leads/${updated.id}`);
  revalidatePath('/app/leads');
  return {
    ok: true,
    message: nextAssignee ? 'Lead assigned.' : 'Lead unassigned.',
  };
}

export async function toggleArchiveLeadAction(input: {
  leadId: string;
  archived: 'true' | 'false';
}): Promise<LeadActionResult> {
  const parsed = toggleArchiveLeadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: 'Invalid request.' };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();
  const shouldArchive = parsed.data.archived === 'true';

  const { data: updated, error } = await supabase
    .from('leads')
    .update({
      archived_at: shouldArchive ? new Date().toISOString() : null,
    })
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .select('id')
    .maybeSingle();

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }
  if (!updated) {
    return { ok: false, message: 'Lead not found.' };
  }

  revalidatePath(`/app/leads/${updated.id}`);
  revalidatePath('/app/leads');
  return {
    ok: true,
    message: shouldArchive ? 'Lead archived.' : 'Lead restored from archive.',
  };
}

export async function regenerateLeadReplyAction(input: {
  leadId: string;
  replyLanguage: AiLanguage;
}): Promise<RegenerateReplyActionResult> {
  const parsed = regenerateLeadReplySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid request.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  // Verify tenant ownership via RLS before invoking the server-side AI pipeline.
  const { data: lead } = await supabase
    .from('leads')
    .select('id')
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  if (!lead) {
    return { ok: false, message: 'Lead not found.' };
  }

  try {
    const outcome = await regenerateReply(lead.id, parsed.data.replyLanguage, {
      expectedTenantId: membership.tenant.id,
    });
    if (!outcome.ok) {
      return {
        ok: false,
        reason: outcome.reason,
        message: outcome.message,
      };
    }

    revalidatePath(`/app/leads/${lead.id}`);
    return {
      ok: true,
      message: 'Draft reply updated.',
      suggestedReply: outcome.suggested_reply,
      replyLanguage: outcome.reply_language,
      requiresReview: outcome.requires_review,
    };
  } catch {
    return {
      ok: false,
      message: 'Could not regenerate the reply right now. Please try again.',
    };
  }
}

export async function recordWhatsAppClickAction(input: {
  leadId: string;
  body: string;
}): Promise<LeadActionResult> {
  const parsed = recordWhatsAppClickSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid message text.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const { data: currentLead } = await supabase
    .from('leads')
    .select('id, status')
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  if (!currentLead) {
    return { ok: false, message: 'Lead not found.' };
  }

  // Keep final user-edited text strictly inside lead_events payload.body, separate from AI suggested_reply.
  const { error: clickError } = await supabase.from('lead_events').insert({
    tenant_id: membership.tenant.id,
    lead_id: currentLead.id,
    event_type: 'whatsapp_click',
    actor_user_id: membership.user.id,
    payload: {
      body: parsed.data.body,
      channel: 'whatsapp',
    },
  });

  if (clickError) {
    return { ok: false, message: getSafeErrorMessage(clickError) };
  }

  let statusTransitioned = false;
  if (
    currentLead.status === 'new' ||
    currentLead.status === 'ai_qualified'
  ) {
    const { error: statusError } = await supabase
      .from('leads')
      .update({ status: 'contacted' })
      .eq('id', currentLead.id)
      .eq('tenant_id', membership.tenant.id);

    if (!statusError) {
      statusTransitioned = true;
      await supabase.from('lead_events').insert({
        tenant_id: membership.tenant.id,
        lead_id: currentLead.id,
        event_type: 'status_change',
        actor_user_id: membership.user.id,
        payload: {
          from: currentLead.status,
          to: 'contacted',
        },
      });
    }
  }

  await scheduleFirstContactReminderJob(
    membership.tenant.id,
    currentLead.id
  ).catch(() => {});

  revalidatePath(`/app/leads/${currentLead.id}`);
  revalidatePath('/app/leads');
  return {
    ok: true,
    message: statusTransitioned
      ? 'WhatsApp click logged and status updated to Contacted.'
      : 'WhatsApp click logged to timeline.',
  };
}

export async function logCopiedReplyAction(input: {
  leadId: string;
  body: string;
}): Promise<LeadActionResult> {
  const parsed = logCopiedReplySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Reply draft is empty.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const { data: lead } = await supabase
    .from('leads')
    .select('id')
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  if (!lead) {
    return { ok: false, message: 'Lead not found.' };
  }

  const { error } = await supabase.from('lead_events').insert({
    tenant_id: membership.tenant.id,
    lead_id: lead.id,
    event_type: 'note',
    actor_user_id: membership.user.id,
    payload: {
      note: 'Copied reply draft to clipboard.',
      body: parsed.data.body,
      action: 'copy_reply',
    },
  });

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }

  revalidatePath(`/app/leads/${lead.id}`);
  return {
    ok: true,
    message: 'Reply copied and logged to timeline.',
  };
}

export async function reanalyzeLeadAction(input: {
  leadId: string;
}): Promise<LeadActionResult> {
  const parsed = reanalyzeLeadSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: 'Invalid lead ID.' };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  // Verify tenant ownership via RLS before consuming AI quota on this lead.
  const { data: lead } = await supabase
    .from('leads')
    .select('id')
    .eq('id', parsed.data.leadId)
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  if (!lead) {
    return { ok: false, message: 'Lead not found.' };
  }

  try {
    const outcome = await analyzeLead(lead.id, {
      expectedTenantId: membership.tenant.id,
    });
    if (!outcome.ok) {
      if (outcome.reason === 'ai_disabled') {
        return {
          ok: false,
          message: 'AI analysis is currently turned off in AI Settings.',
        };
      }
      if (outcome.reason === 'quota_exceeded') {
        return {
          ok: false,
          reason: 'quota_exceeded',
          message:
            'Monthly AI call quota has been reached. Visit Usage & Plan to view limits or request an upgrade.',
        };
      }
      return { ok: false, message: 'Could not analyze this lead right now.' };
    }

    revalidatePath(`/app/leads/${lead.id}`);
    revalidatePath('/app/leads');

    if (outcome.failedFallback) {
      return {
        ok: false,
        message:
          'AI could not complete the analysis. Please review manually or try again.',
      };
    }

    return { ok: true, message: 'AI analysis completed.' };
  } catch {
    return {
      ok: false,
      message: 'Could not analyze this lead right now. Please try again.',
    };
  }
}

export async function sendReplyEmailAction(input: {
  leadId: string;
  subject: string;
  bodyText: string;
  replyLanguage?: AiLanguage;
}): Promise<SendReplyEmailResult> {
  const result = await sendReplyEmail(input);
  if (result.ok) {
    revalidatePath(`/app/leads/${input.leadId}`);
    revalidatePath('/app/leads');
    revalidatePath('/app/email');
  } else if (
    result.reason === 'suppressed' ||
    result.reason === 'unsubscribed' ||
    result.reason === 'closed'
  ) {
    revalidatePath('/app/email');
  }
  return result;
}
