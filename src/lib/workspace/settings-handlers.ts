import 'server-only';
import {
  VerificationMailerAdapter,
  type MailerAdapter,
} from '@/lib/email/mailer';
import {
  emailSettingsSchema,
  followupSettingsSchema,
  testEmailSchema,
} from '@/lib/validation/settings';
import type { RateLimiter } from '@/lib/rate-limit/limiter';
import { logServerEvent } from '@/lib/observability/logger';
import type { TenantRole } from '@/types/database';

export interface SettingsWorkspaceContext {
  userId: string;
  userEmail: string | null;
  tenantId: string;
  tenantName: string;
  role: TenantRole;
}

export interface EmailSettingsSnapshot {
  senderName: string | null;
  replyToEmail: string | null;
  autoSendTestedAt: string | null;
  autoSendEnabled: boolean;
}

export type SettingsHandlerResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; status: number };

export interface EmailSettingsDeps {
  getWorkspaceContext: () => Promise<SettingsWorkspaceContext | null>;
  loadEmailSettings: (tenantId: string) => Promise<EmailSettingsSnapshot | null>;
  saveEmailSettings: (args: {
    tenantId: string;
    senderName: string;
    replyToEmail: string;
    autoSendEnabled: boolean;
    clearAutoSendTestedAt: boolean;
  }) => Promise<{ error?: string; code?: string }>;
  stampEmailTested: (args: {
    tenantId: string;
    senderName: string;
    replyToEmail: string;
    testedAtIso: string;
  }) => Promise<{ error?: string; code?: string }>;
  recordAudit: (args: {
    actorUserId: string;
    tenantId: string;
    action: string;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
  rateLimiter?: RateLimiter;
  mailer?: MailerAdapter;
}

export interface FollowupSettingsDeps {
  getWorkspaceContext: () => Promise<SettingsWorkspaceContext | null>;
  saveFollowupSettings: (args: {
    tenantId: string;
    followupEnabled: boolean;
    delayHours: number;
    maxFollowups: number;
  }) => Promise<{ error?: string; code?: string }>;
  recordAudit: (args: {
    actorUserId: string;
    tenantId: string;
    action: string;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
}

export async function executeUpdateEmailSettings(
  rawInput: unknown,
  deps: Pick<
    EmailSettingsDeps,
    'getWorkspaceContext' | 'loadEmailSettings' | 'saveEmailSettings' | 'recordAudit'
  >
): Promise<
  SettingsHandlerResult<{
    senderName: string;
    replyToEmail: string;
    autoSendEnabled: boolean;
    autoSendTestedAt: string | null;
  }>
> {
  const ctx = await deps.getWorkspaceContext();
  if (!ctx) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication and an active workspace are required.',
    };
  }
  if (ctx.role !== 'owner' && ctx.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Only workspace owners or admins can update email settings.',
    };
  }

  const parsed = emailSettingsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? 'Invalid email settings.',
    };
  }

  const current = await deps.loadEmailSettings(ctx.tenantId);
  if (!current) {
    return { ok: false, status: 404, error: 'Automation settings not found.' };
  }

  const normalizedReplyTo = parsed.data.replyToEmail.trim().toLowerCase();
  const previousReplyTo = (current.replyToEmail ?? '').trim().toLowerCase();
  const replyToChanged = previousReplyTo !== normalizedReplyTo;
  const effectiveTestedAt = replyToChanged ? null : current.autoSendTestedAt;

  if (parsed.data.autoSendEnabled && !effectiveTestedAt) {
    return {
      ok: false,
      status: 400,
      error:
        replyToChanged
          ? 'Reply-to email changed. Send a test email before enabling Auto-send.'
          : 'Send a successful test email before enabling Auto-send.',
    };
  }

  const saved = await deps.saveEmailSettings({
    tenantId: ctx.tenantId,
    senderName: parsed.data.senderName,
    replyToEmail: normalizedReplyTo,
    autoSendEnabled: parsed.data.autoSendEnabled,
    clearAutoSendTestedAt: replyToChanged && current.autoSendTestedAt !== null,
  });

  if (saved.error) {
    if (saved.code === 'auto_send_requires_test' || saved.code === '23514') {
      return {
        ok: false,
        status: 400,
        error: 'Send a successful test email before enabling Auto-send.',
      };
    }
    logServerEvent('error', 'workspace.email_settings_save_failed', {
      tenantId: ctx.tenantId,
    });
    return {
      ok: false,
      status: 500,
      error: 'Unable to save email settings.',
    };
  }

  await deps.recordAudit({
    actorUserId: ctx.userId,
    tenantId: ctx.tenantId,
    action: 'workspace.email_settings_updated',
    metadata: {
      auto_send_enabled: parsed.data.autoSendEnabled,
      reply_to_changed: replyToChanged,
      email_tested: Boolean(effectiveTestedAt),
    },
  });

  return {
    ok: true,
    data: {
      senderName: parsed.data.senderName,
      replyToEmail: normalizedReplyTo,
      autoSendEnabled: parsed.data.autoSendEnabled,
      autoSendTestedAt: effectiveTestedAt,
    },
  };
}

export async function executeSendTestEmail(
  rawInput: unknown,
  deps: Pick<
    EmailSettingsDeps,
    'getWorkspaceContext' | 'stampEmailTested' | 'recordAudit' | 'rateLimiter' | 'mailer'
  >
): Promise<
  SettingsHandlerResult<{
    testedAt: string;
    recipientEmail: string;
    providerMessageId: string | null;
  }>
> {
  const ctx = await deps.getWorkspaceContext();
  if (!ctx) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication and an active workspace are required.',
    };
  }
  if (ctx.role !== 'owner' && ctx.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Only workspace owners or admins can run an email configuration test.',
    };
  }

  const parsed = testEmailSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? 'Enter a valid sender name and reply-to email.',
    };
  }

  if (!ctx.userEmail) {
    return {
      ok: false,
      status: 400,
      error: 'Your signed-in account does not have an email address to receive test emails.',
    };
  }

  if (deps.rateLimiter) {
    const rate = await deps.rateLimiter.check(`workspace_test_email:${ctx.tenantId}`, 10, 600);
    if (!rate.allowed) {
      return {
        ok: false,
        status: 429,
        error: 'Too many test email attempts. Please wait a few minutes and try again.',
      };
    }
  }

  const normalizedReplyTo = parsed.data.replyToEmail.trim().toLowerCase();
  const mailer = deps.mailer ?? new VerificationMailerAdapter();
  const sendRes = await mailer.send({
    to: ctx.userEmail,
    senderName: parsed.data.senderName,
    replyTo: normalizedReplyTo,
    subject: `[${ctx.tenantName}] SmartLead AI email settings verification`,
    textBody: `Verification test from ${parsed.data.senderName} (${normalizedReplyTo}) for workspace ${ctx.tenantName}.`,
  });

  if (!sendRes.sent) {
    return {
      ok: false,
      status: 502,
      error: sendRes.reason || 'Test email delivery failed. Auto-send remains disabled.',
    };
  }

  const testedAtIso = new Date().toISOString();
  const stamped = await deps.stampEmailTested({
    tenantId: ctx.tenantId,
    senderName: parsed.data.senderName,
    replyToEmail: normalizedReplyTo,
    testedAtIso,
  });

  if (stamped.error) {
    logServerEvent('error', 'workspace.email_test_stamp_failed', {
      tenantId: ctx.tenantId,
    });
    return {
      ok: false,
      status: 500,
      error: 'Test succeeded, but saving verification status failed.',
    };
  }

  await deps.recordAudit({
    actorUserId: ctx.userId,
    tenantId: ctx.tenantId,
    action: 'workspace.email_tested',
    metadata: {
      provider_message_id: sendRes.providerMessageId ?? null,
      tested_at: testedAtIso,
    },
  });

  logServerEvent('info', 'workspace.email_tested', {
    tenantId: ctx.tenantId,
    actorUserId: ctx.userId,
  });

  return {
    ok: true,
    data: {
      testedAt: testedAtIso,
      recipientEmail: ctx.userEmail,
      providerMessageId: sendRes.providerMessageId ?? null,
    },
  };
}

export async function executeUpdateFollowupSettings(
  rawInput: unknown,
  deps: FollowupSettingsDeps
): Promise<
  SettingsHandlerResult<{
    followupEnabled: boolean;
    delayHours: number;
    maxFollowups: number;
  }>
> {
  const ctx = await deps.getWorkspaceContext();
  if (!ctx) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication and an active workspace are required.',
    };
  }
  if (ctx.role !== 'owner' && ctx.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Only workspace owners or admins can update follow-up settings.',
    };
  }

  const parsed = followupSettingsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message ?? 'Invalid follow-up settings.',
    };
  }

  const saved = await deps.saveFollowupSettings({
    tenantId: ctx.tenantId,
    followupEnabled: parsed.data.followupEnabled,
    delayHours: parsed.data.delayHours,
    maxFollowups: parsed.data.maxFollowups,
  });

  if (saved.error) {
    if (saved.code === '23514') {
      return {
        ok: false,
        status: 400,
        error: 'Follow-up delay must be between 1 and 720 hours and max follow-ups between 0 and 5.',
      };
    }
    logServerEvent('error', 'workspace.followup_settings_save_failed', {
      tenantId: ctx.tenantId,
    });
    return {
      ok: false,
      status: 500,
      error: 'Unable to save follow-up settings.',
    };
  }

  await deps.recordAudit({
    actorUserId: ctx.userId,
    tenantId: ctx.tenantId,
    action: 'workspace.followup_settings_updated',
    metadata: {
      followup_enabled: parsed.data.followupEnabled,
      delay_hours: parsed.data.delayHours,
      max_followups: parsed.data.maxFollowups,
    },
  });

  return {
    ok: true,
    data: {
      followupEnabled: parsed.data.followupEnabled,
      delayHours: parsed.data.delayHours,
      maxFollowups: parsed.data.maxFollowups,
    },
  };
}
