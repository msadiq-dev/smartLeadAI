'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { SupabaseRateLimiter } from '@/lib/rate-limit/supabase-limiter';
import {
  executeSendTestEmail,
  executeUpdateEmailSettings,
  executeUpdateFollowupSettings,
  type SettingsWorkspaceContext,
} from '@/lib/workspace/settings-handlers';
import type { ActionResult } from '@/actions/leads';

async function loadWorkspaceContextForSettings(): Promise<SettingsWorkspaceContext | null> {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx || !ctx.workspace || ctx.workspace.status !== 'active') return null;
  return {
    userId: ctx.userId,
    userEmail: ctx.email,
    tenantId: ctx.workspace.tenantId,
    tenantName: ctx.workspace.name,
    role: ctx.workspace.role,
  };
}

export async function updateEmailSettingsAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    senderName: string;
    replyToEmail: string;
    autoSendEnabled: boolean;
    autoSendTestedAt: string | null;
  }>
> {
  const supabase = await createClient();
  const admin = createAdminClient();

  const res = await executeUpdateEmailSettings(rawInput, {
    getWorkspaceContext: loadWorkspaceContextForSettings,
    loadEmailSettings: async (tenantId) => {
      const { data, error } = await supabase
        .from('automation_settings')
        .select('sender_name, reply_to_email, auto_send_tested_at, auto_send_enabled')
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (error || !data) return null;
      return {
        senderName: (data.sender_name as string | null) ?? null,
        replyToEmail: (data.reply_to_email as string | null) ?? null,
        autoSendTestedAt: (data.auto_send_tested_at as string | null) ?? null,
        autoSendEnabled: Boolean(data.auto_send_enabled),
      };
    },
    saveEmailSettings: async ({
      tenantId,
      senderName,
      replyToEmail,
      autoSendEnabled,
      clearAutoSendTestedAt,
    }) => {
      if (clearAutoSendTestedAt) {
        const { error } = await admin
          .from('automation_settings')
          .update({
            sender_name: senderName,
            reply_to_email: replyToEmail,
            auto_send_enabled: false,
            auto_send_tested_at: null,
          })
          .eq('tenant_id', tenantId);
        return error ? { error: 'Save failed', code: error.code } : {};
      }

      const { error } = await supabase
        .from('automation_settings')
        .update({
          sender_name: senderName,
          reply_to_email: replyToEmail,
          auto_send_enabled: autoSendEnabled,
        })
        .eq('tenant_id', tenantId);

      if (error) {
        const isAutoSendTestConstraint =
          error.code === '23514' || /auto_send_requires_test/i.test(error.message ?? '');
        return {
          error: 'Save failed',
          code: isAutoSendTestConstraint ? 'auto_send_requires_test' : error.code,
        };
      }
      return {};
    },
    recordAudit: async ({ actorUserId, tenantId, action, metadata }) => {
      await admin.from('audit_logs').insert({
        actor_user_id: actorUserId,
        tenant_id: tenantId,
        action,
        target_type: 'automation_settings',
        target_id: tenantId,
        metadata,
      });
    },
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath('/settings/email');
  revalidatePath('/settings/workspace');
  revalidatePath('/dashboard');
  return { ok: true, data: res.data };
}

export async function sendTestEmailAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    testedAt: string;
    recipientEmail: string;
    providerMessageId: string | null;
  }>
> {
  const admin = createAdminClient();

  const res = await executeSendTestEmail(rawInput, {
    getWorkspaceContext: loadWorkspaceContextForSettings,
    rateLimiter: new SupabaseRateLimiter(),
    stampEmailTested: async ({ tenantId, senderName, replyToEmail, testedAtIso }) => {
      const { error } = await admin
        .from('automation_settings')
        .update({
          sender_name: senderName,
          reply_to_email: replyToEmail,
          auto_send_tested_at: testedAtIso,
        })
        .eq('tenant_id', tenantId);

      return error ? { error: 'Stamp failed' } : {};
    },
    recordAudit: async ({ actorUserId, tenantId, action, metadata }) => {
      await admin.from('audit_logs').insert({
        actor_user_id: actorUserId,
        tenant_id: tenantId,
        action,
        target_type: 'automation_settings',
        target_id: tenantId,
        metadata,
      });
    },
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath('/settings/email');
  revalidatePath('/settings/workspace');
  return { ok: true, data: res.data };
}

export async function updateFollowupSettingsAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    followupEnabled: boolean;
    delayHours: number;
    maxFollowups: number;
  }>
> {
  const supabase = await createClient();
  const admin = createAdminClient();

  const res = await executeUpdateFollowupSettings(rawInput, {
    getWorkspaceContext: loadWorkspaceContextForSettings,
    saveFollowupSettings: async ({ tenantId, followupEnabled, delayHours, maxFollowups }) => {
      const { error } = await supabase
        .from('automation_settings')
        .update({
          followup_enabled: followupEnabled,
          delay_hours: delayHours,
          max_followups: maxFollowups,
        })
        .eq('tenant_id', tenantId);

      return error ? { error: 'Save failed', code: error.code } : {};
    },
    recordAudit: async ({ actorUserId, tenantId, action, metadata }) => {
      await admin.from('audit_logs').insert({
        actor_user_id: actorUserId,
        tenant_id: tenantId,
        action,
        target_type: 'automation_settings',
        target_id: tenantId,
        metadata,
      });
    },
  });

  if (!res.ok) {
    return { ok: false, error: res.error };
  }

  revalidatePath('/settings/followups');
  revalidatePath('/settings/ai');
  revalidatePath('/dashboard');
  return { ok: true, data: res.data };
}
