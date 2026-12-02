'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { isWorkspaceMonthlyLeadsOverQuota } from '@/lib/billing/queries';
import { processLeadIntake } from '@/lib/leads/intake';
import { evaluateReminderAction } from '@/lib/reminders/rules';
import { cancelLeadFollowupJobsWithReason } from '@/lib/reminders/jobs';
import {
  LEAD_STATUS_LABELS,
  validateStatusTransition,
  type LeadStatus,
} from '@/lib/leads/lifecycle';
import {
  addLeadNoteSchema,
  assignLeadSchema,
  manualLeadSchema,
  updateLeadStatusSchema,
} from '@/lib/validation/leads';
import { z } from 'zod';

export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

async function requireWorkspaceMember() {
  const context = await getCurrentWorkspaceContext();
  if (!context || !context.workspace || context.workspace.status !== 'active') {
    return null;
  }
  return {
    userId: context.userId,
    workspace: context.workspace,
  };
}

export async function createManualLeadAction(
  rawInput: unknown
): Promise<ActionResult<{ leadId: string; possibleDuplicate: boolean }>> {
  const ctx = await requireWorkspaceMember();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = manualLeadSchema.safeParse(rawInput);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'form');
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return {
      ok: false,
      error: 'Please check the highlighted lead fields.',
      fieldErrors,
    };
  }

  try {
    const [supabase, overQuota] = await Promise.all([
      createClient(),
      isWorkspaceMonthlyLeadsOverQuota(ctx.workspace.tenantId),
    ]);
    const cleanConsentText = parsed.data.consentText?.trim() || null;
    const result = await processLeadIntake({
      tenantId: ctx.workspace.tenantId,
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone || null,
      inquiry: parsed.data.inquiry,
      source: 'manual',
      consentAt: cleanConsentText ? new Date().toISOString() : null,
      consentText: cleanConsentText,
      actorUserId: ctx.userId,
      overQuota,
      dbClient: supabase,
    });

    revalidatePath('/leads');
    revalidatePath('/dashboard');

    return {
      ok: true,
      data: {
        leadId: result.leadId,
        possibleDuplicate: result.possibleDuplicate,
      },
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to save lead right now. Please try again.',
    };
  }
}

export async function updateLeadStatusAction(
  rawInput: unknown
): Promise<ActionResult<{ status: LeadStatus }>> {
  const ctx = await requireWorkspaceMember();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = updateLeadStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid status update request.' };
  }

  const supabase = await createClient();
  const { data: currentLead, error: loadErr } = await supabase
    .from('leads')
    .select('id, status, email, archived_at')
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId)
    .maybeSingle();

  if (loadErr || !currentLead) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const fromStatus = currentLead.status as LeadStatus;
  const toStatus = parsed.data.status;
  const transition = validateStatusTransition(fromStatus, toStatus);

  if (!transition.valid) {
    return { ok: false, error: transition.reason };
  }

  if (transition.noOp) {
    return { ok: true, data: { status: toStatus } };
  }

  const nowIso = new Date().toISOString();
  const contactPatch =
    toStatus === 'contacted'
      ? {
          last_contacted_at: nowIso,
        }
      : {};

  // Note: trg_leads_stop_automation in 003_functions_triggers.sql automatically handles
  // unsubscribed_at, closed_at, suppression_list insert, and cancelling pending/failed jobs.
  const { error: updateErr } = await supabase
    .from('leads')
    .update({
      status: toStatus,
      ...contactPatch,
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId);

  if (updateErr) {
    return { ok: false, error: 'Failed updating lead status.' };
  }

  const admin = createAdminClient();
  await admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: parsed.data.leadId,
    workflow: 'crm',
    action: toStatus === 'unsubscribed' ? 'lead.unsubscribed' : 'lead.status_changed',
    status: 'success',
    safe_metadata: {
      from: fromStatus,
      to: toStatus,
      label_from: LEAD_STATUS_LABELS[fromStatus],
      label_to: LEAD_STATUS_LABELS[toStatus],
      actor_user_id: ctx.userId,
    },
  });

  let isEmailSuppressed = toStatus === 'unsubscribed';
  if (!isEmailSuppressed && currentLead.email) {
    const cleanEmail = (currentLead.email as string).trim().toLowerCase();
    const { data: sup } = await admin
      .from('suppression_list')
      .select('id')
      .eq('tenant_id', ctx.workspace.tenantId)
      .eq('email', cleanEmail)
      .limit(1);
    isEmailSuppressed = Boolean(sup && sup.length > 0);
  }

  const { data: settingsRow } = await supabase
    .from('automation_settings')
    .select('followup_enabled, delay_hours')
    .eq('tenant_id', ctx.workspace.tenantId)
    .maybeSingle();

  const decision = evaluateReminderAction({
    trigger: 'status_changed',
    lead: {
      status: toStatus,
      archivedAt: (currentLead.archived_at as string | null) ?? null,
      isEmailSuppressed,
    },
    settings: {
      followupEnabled: settingsRow?.followup_enabled ?? false,
      delayHours: typeof settingsRow?.delay_hours === 'number' ? settingsRow.delay_hours : 48,
    },
  });

  const handledByTrigger =
    toStatus === 'converted' || toStatus === 'closed_lost' || toStatus === 'unsubscribed';

  if (decision.action === 'cancel' && !handledByTrigger) {
    await cancelLeadFollowupJobsWithReason(admin, {
      tenantId: ctx.workspace.tenantId,
      leadId: parsed.data.leadId,
      reason: decision.reason,
      statuses: ['pending', 'failed'],
      completedAtIso: nowIso,
    });
  } else if (decision.action === 'schedule') {
    const { data: existingPending } = await admin
      .from('automation_jobs')
      .select('id')
      .eq('tenant_id', ctx.workspace.tenantId)
      .eq('lead_id', parsed.data.leadId)
      .eq('event_type', 'followup')
      .eq('status', 'pending')
      .limit(1);

    if (!existingPending || existingPending.length === 0) {
      await admin.from('automation_jobs').insert({
        tenant_id: ctx.workspace.tenantId,
        lead_id: parsed.data.leadId,
        event_type: 'followup',
        status: 'pending',
        run_after: decision.runAfter.toISOString(),
        idempotency_key: `followup:${parsed.data.leadId}:${randomUUID()}`,
        payload: { trigger: 'status_changed' },
      });
    }
  }

  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath('/leads');
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return { ok: true, data: { status: toStatus } };
}

export async function assignLeadAction(
  rawInput: unknown
): Promise<ActionResult<{ assignedTo: string | null }>> {
  const ctx = await requireWorkspaceMember();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = assignLeadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid lead assignment request.' };
  }

  const supabase = await createClient();

  if (parsed.data.assignedTo !== null) {
    const { data: member } = await supabase
      .from('tenant_members')
      .select('user_id')
      .eq('tenant_id', ctx.workspace.tenantId)
      .eq('user_id', parsed.data.assignedTo)
      .eq('status', 'active')
      .maybeSingle();

    if (!member) {
      return { ok: false, error: 'Selected assignee is not an active member of this workspace.' };
    }
  }

  const { error: updateErr } = await supabase
    .from('leads')
    .update({
      assigned_to: parsed.data.assignedTo,
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId);

  if (updateErr) {
    return { ok: false, error: 'Failed assigning lead.' };
  }

  const admin = createAdminClient();
  await admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: parsed.data.leadId,
    workflow: 'crm',
    action: 'lead.assigned',
    status: 'success',
    safe_metadata: {
      assigned_to: parsed.data.assignedTo,
      actor_user_id: ctx.userId,
    },
  });

  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath('/leads');

  return { ok: true, data: { assignedTo: parsed.data.assignedTo } };
}

const archiveSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
  archive: z.boolean(),
});

export async function archiveLeadAction(
  rawInput: unknown
): Promise<ActionResult<{ archived: boolean }>> {
  const ctx = await requireWorkspaceMember();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = archiveSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid archive request.' };
  }

  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const archivedAt = parsed.data.archive ? nowIso : null;

  const { error: updateErr } = await supabase
    .from('leads')
    .update({
      archived_at: archivedAt,
    })
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId);

  if (updateErr) {
    return { ok: false, error: 'Failed updating archive status.' };
  }

  const admin = createAdminClient();
  await admin.from('automation_logs').insert({
    tenant_id: ctx.workspace.tenantId,
    lead_id: parsed.data.leadId,
    workflow: 'crm',
    action: parsed.data.archive ? 'lead.archived' : 'lead.restored',
    status: 'success',
    safe_metadata: { actor_user_id: ctx.userId },
  });

  if (parsed.data.archive) {
    await cancelLeadFollowupJobsWithReason(admin, {
      tenantId: ctx.workspace.tenantId,
      leadId: parsed.data.leadId,
      reason: 'lead_archived',
      statuses: ['pending', 'failed'],
      completedAtIso: nowIso,
    });
  }

  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath('/leads');
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return { ok: true, data: { archived: parsed.data.archive } };
}

export async function addLeadNoteAction(
  rawInput: unknown
): Promise<ActionResult<{ noteId: string }>> {
  const ctx = await requireWorkspaceMember();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  const parsed = addLeadNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid note.',
    };
  }

  const supabase = await createClient();
  const { data: leadExists } = await supabase
    .from('leads')
    .select('id')
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId)
    .maybeSingle();

  if (!leadExists) {
    return { ok: false, error: 'Lead not found in your workspace.' };
  }

  const { data: inserted, error } = await supabase
    .from('lead_notes')
    .insert({
      tenant_id: ctx.workspace.tenantId,
      lead_id: parsed.data.leadId,
      author_id: ctx.userId,
      body: parsed.data.body,
    })
    .select('id')
    .single();

  if (error || !inserted) {
    return { ok: false, error: 'Unable to save note right now.' };
  }

  revalidatePath(`/leads/${parsed.data.leadId}`);
  revalidatePath('/dashboard');
  revalidatePath('/activity');

  return { ok: true, data: { noteId: inserted.id as string } };
}

const deleteSchema = z.object({
  leadId: z.string().uuid('Invalid lead ID'),
});

export async function deleteLeadAction(
  rawInput: unknown
): Promise<ActionResult<{ deleted: true }>> {
  const ctx = await requireWorkspaceMember();
  if (!ctx) {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  if (ctx.workspace.role !== 'owner' && ctx.workspace.role !== 'admin') {
    return { ok: false, error: 'Only workspace owners or admins can permanently delete leads.' };
  }

  const parsed = deleteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid lead deletion request.' };
  }

  const supabase = await createClient();
  const { data: deletedRows, error } = await supabase
    .from('leads')
    .delete()
    .eq('tenant_id', ctx.workspace.tenantId)
    .eq('id', parsed.data.leadId)
    .select('id');

  if (error) {
    return { ok: false, error: 'Unable to delete lead right now.' };
  }

  if (!deletedRows || deletedRows.length === 0) {
    return { ok: false, error: 'Lead not found or permission denied.' };
  }

  revalidatePath('/leads');
  revalidatePath('/dashboard');

  return { ok: true, data: { deleted: true } };
}
