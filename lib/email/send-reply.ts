import 'server-only';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getSafeErrorMessage } from '@/lib/errors';
import { scheduleFirstContactReminderJob } from '@/lib/jobs/schedule-reminder';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import { sendReplyEmailSchema } from '@/lib/validation/email';
import {
  computeEmailIdempotencyKey,
  renderReplyEmailHtml,
  renderReplyEmailText,
  sanitizeEmailHeaderText,
} from './html';
import { getEmailSenderConfig, getMailTransport } from './transport';
import { buildUnsubscribeUrl } from './unsubscribe';

const emailAddressSchema = z.string().trim().email().max(254);

export type SendReplyEmailFailureReason =
  | 'validation_error'
  | 'not_found'
  | 'no_email'
  | 'unsubscribed'
  | 'closed'
  | 'suppressed'
  | 'quota_exceeded'
  | 'duplicate'
  | 'log_error'
  | 'smtp_config'
  | 'send_failed';

export type SendReplyEmailResult =
  | {
      ok: true;
      message: string;
      messageId: string | null;
    }
  | {
      ok: false;
      reason: SendReplyEmailFailureReason;
      message: string;
    };

export interface SendReplyCoreParams {
  tenantId: string;
  businessName: string;
  supportEmail: string | null;
  fallbackReplyToEmail: string | null;
  actorUserId: string | null;
  lead: {
    id: string;
    email: string | null;
    status: string;
  };
  subject: string;
  bodyText: string;
  aiDraft: string | null;
  replyLanguage?: string | null;
}

function escapeForIlike(raw: string): string {
  return raw.replace(/[%_\\]/g, (ch) => `\\${ch}`);
}

async function logBlockedAttempt(params: {
  admin: ReturnType<typeof createAdminClient>;
  tenantId: string;
  leadId: string;
  toEmail: string;
  subject: string;
  aiDraft: string | null;
  sentBody: string;
  reasonText: string;
}) {
  const baseKey = computeEmailIdempotencyKey(
    params.leadId,
    params.subject,
    params.sentBody
  );
  const blockedKey = `blocked:${baseKey}:${crypto.randomUUID().slice(0, 8)}`;

  await params.admin.from('email_logs').insert({
    tenant_id: params.tenantId,
    lead_id: params.leadId,
    to_email: params.toEmail,
    subject: params.subject,
    ai_draft: params.aiDraft,
    sent_body: params.sentBody,
    status: 'blocked',
    error_text: params.reasonText,
    idempotency_key: blockedKey,
  });
}

// Core email-sending pipeline (steps b-i). Callers must verify tenant ownership (or run from trusted cron).
export async function sendReplyEmailCore(
  params: SendReplyCoreParams
): Promise<SendReplyEmailResult> {
  const cleanSubject = sanitizeEmailHeaderText(params.subject);
  const cleanBody = params.bodyText.trim();

  // (b) Confirm lead has a valid email address.
  const rawLeadEmail = params.lead.email?.trim() ?? '';
  const parsedEmail = emailAddressSchema.safeParse(rawLeadEmail);
  if (!parsedEmail.success) {
    return {
      ok: false,
      reason: 'no_email',
      message: 'This lead does not have a valid email address on file.',
    };
  }
  const normalizedEmail = parsedEmail.data.toLowerCase();

  const admin = createAdminClient();

  // (c) Block sending when lead is unsubscribed or closed, and record 'blocked' in email_logs.
  if (
    params.lead.status === 'unsubscribed' ||
    params.lead.status === 'closed_lost' ||
    params.lead.status === 'closed'
  ) {
    const isUnsub = params.lead.status === 'unsubscribed';
    const reasonMessage = isUnsub
      ? 'Blocked: this lead has unsubscribed from emails.'
      : 'Blocked: this lead is marked as closed.';

    await logBlockedAttempt({
      admin,
      tenantId: params.tenantId,
      leadId: params.lead.id,
      toEmail: normalizedEmail,
      subject: cleanSubject,
      aiDraft: params.aiDraft,
      sentBody: cleanBody,
      reasonText: reasonMessage,
    });

    return {
      ok: false,
      reason: isUnsub ? 'unsubscribed' : 'closed',
      message: reasonMessage,
    };
  }

  // (d) Block sending when recipient is present in email_suppressions, and record 'blocked' in email_logs.
  const { data: suppressedRow } = await admin
    .from('email_suppressions')
    .select('id, reason')
    .eq('tenant_id', params.tenantId)
    .ilike('email', escapeForIlike(normalizedEmail))
    .limit(1)
    .maybeSingle();

  if (suppressedRow) {
    const reasonMessage =
      'Blocked: this email address has unsubscribed or is suppressed.';
    await logBlockedAttempt({
      admin,
      tenantId: params.tenantId,
      leadId: params.lead.id,
      toEmail: normalizedEmail,
      subject: cleanSubject,
      aiDraft: params.aiDraft,
      sentBody: cleanBody,
      reasonText: reasonMessage,
    });

    return {
      ok: false,
      reason: 'suppressed',
      message: reasonMessage,
    };
  }

  // (e) Enforce monthly email quota before queuing or touching SMTP.
  const { data: quotaOk, error: quotaError } = await admin.rpc(
    'consume_quota',
    {
      p_tenant_id: params.tenantId,
      p_metric: 'emails',
      p_amount: 1,
    }
  );

  if (quotaError || quotaOk === false) {
    return {
      ok: false,
      reason: 'quota_exceeded',
      message: 'Monthly email sending quota has been reached.',
    };
  }

  // (f) Insert queued email_logs row with minute-bucket idempotency key so duplicates are blocked.
  const idempotencyKey = computeEmailIdempotencyKey(
    params.lead.id,
    cleanSubject,
    cleanBody
  );

  const { data: queuedLog, error: logInsertError } = await admin
    .from('email_logs')
    .insert({
      tenant_id: params.tenantId,
      lead_id: params.lead.id,
      to_email: normalizedEmail,
      subject: cleanSubject,
      ai_draft: params.aiDraft,
      sent_body: cleanBody,
      status: 'queued',
      idempotency_key: idempotencyKey,
    })
    .select('id')
    .single();

  if (logInsertError || !queuedLog) {
    if (logInsertError?.code === '23505') {
      return {
        ok: false,
        reason: 'duplicate',
        message:
          'This exact email was already sent or queued just now. Please wait a minute before sending again.',
      };
    }
    return {
      ok: false,
      reason: 'log_error',
      message: getSafeErrorMessage(logInsertError),
    };
  }

  // (g) Prepare sender/unsubscribe headers and deliver with Nodemailer.
  let senderConfig: ReturnType<typeof getEmailSenderConfig>;
  let transport: ReturnType<typeof getMailTransport>;
  let unsubscribeUrl: string;
  try {
    senderConfig = getEmailSenderConfig();
    transport = getMailTransport();
    unsubscribeUrl = buildUnsubscribeUrl(params.tenantId, normalizedEmail);
  } catch (configError) {
    const safeConfigMsg =
      configError instanceof Error
        ? configError.message.slice(0, 300)
        : 'Email server configuration is incomplete.';
    await admin
      .from('email_logs')
      .update({
        status: 'failed',
        error_text: safeConfigMsg,
      })
      .eq('id', queuedLog.id);

    return {
      ok: false,
      reason: 'smtp_config',
      message: safeConfigMsg,
    };
  }

  const displayName =
    sanitizeEmailHeaderText(params.businessName) ||
    sanitizeEmailHeaderText(senderConfig.fromName) ||
    'SmartLead AI';

  const candidateReplyTo =
    params.supportEmail?.trim() || params.fallbackReplyToEmail?.trim() || '';
  const validReplyTo = emailAddressSchema.safeParse(candidateReplyTo).success
    ? candidateReplyTo
    : senderConfig.fromAddress;

  const mailtoUnsubscribe = `mailto:${validReplyTo}?subject=${encodeURIComponent(
    'Unsubscribe'
  )}`;

  const textPart = renderReplyEmailText({
    bodyText: cleanBody,
    businessName: params.businessName,
    unsubscribeUrl,
  });
  const htmlPart = renderReplyEmailHtml({
    bodyText: cleanBody,
    businessName: params.businessName,
    unsubscribeUrl,
    replyLanguage: params.replyLanguage,
  });

  let providerMessageId: string | null = null;
  try {
    const info = await transport.sendMail({
      from: {
        name: displayName,
        address: senderConfig.fromAddress,
      },
      to: normalizedEmail,
      replyTo: validReplyTo,
      subject: cleanSubject,
      text: textPart,
      html: htmlPart,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>, <${mailtoUnsubscribe}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    providerMessageId = info.messageId ?? null;
  } catch (sendError) {
    // (h) Mark email_logs failed with safe error detail that never leaks internal SMTP hosts or credentials.
    const rawMsg =
      sendError instanceof Error ? sendError.message.toLowerCase() : '';
    const errorText = rawMsg.includes('auth') || rawMsg.includes('535')
      ? 'SMTP authentication failed.'
      : rawMsg.includes('timeout') || rawMsg.includes('timed out')
        ? 'SMTP connection timed out.'
        : rawMsg.includes('recipient') || rawMsg.includes('550')
          ? 'Recipient address was rejected by the mail server.'
          : 'SMTP delivery failed.';

    await admin
      .from('email_logs')
      .update({
        status: 'failed',
        error_text: errorText,
      })
      .eq('id', queuedLog.id);

    return {
      ok: false,
      reason: 'send_failed',
      message:
        'Could not deliver the email via SMTP. Check your Email settings and try again.',
    };
  }

  // (h) Mark email_logs sent with provider message ID.
  await admin
    .from('email_logs')
    .update({
      status: 'sent',
      provider_message_id: providerMessageId,
      error_text: null,
    })
    .eq('id', queuedLog.id);

  // (i) Record lead_events 'email_sent' and set lead status to 'contacted'.
  await admin.from('lead_events').insert({
    tenant_id: params.tenantId,
    lead_id: params.lead.id,
    event_type: 'email_sent',
    actor_user_id: params.actorUserId,
    payload: {
      subject: cleanSubject,
      body: cleanBody,
      to_email: normalizedEmail,
      email_log_id: queuedLog.id,
    },
  });

  if (
    params.lead.status !== 'contacted' &&
    params.lead.status !== 'converted'
  ) {
    const { error: statusUpdateError } = await admin
      .from('leads')
      .update({ status: 'contacted' })
      .eq('id', params.lead.id)
      .eq('tenant_id', params.tenantId);

    if (!statusUpdateError) {
      await admin.from('lead_events').insert({
        tenant_id: params.tenantId,
        lead_id: params.lead.id,
        event_type: 'status_change',
        actor_user_id: params.actorUserId,
        payload: {
          from: params.lead.status,
          to: 'contacted',
        },
      });
    }
  }

  await scheduleFirstContactReminderJob(
    params.tenantId,
    params.lead.id
  ).catch(() => {});

  return {
    ok: true,
    message: 'Email reply sent.',
    messageId: providerMessageId,
  };
}

// Authenticated wrapper (step a): verifies active membership and RLS tenant isolation before calling core.
export async function sendReplyEmail(input: {
  leadId: string;
  subject: string;
  bodyText: string;
  replyLanguage?: 'en' | 'ur' | 'roman_ur';
}): Promise<SendReplyEmailResult> {
  const parsed = sendReplyEmailSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: 'validation_error',
      message: parsed.error.issues[0]?.message ?? 'Invalid email details.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const [leadRes, analysisRes] = await Promise.all([
    supabase
      .from('leads')
      .select('id, email, status')
      .eq('id', parsed.data.leadId)
      .eq('tenant_id', membership.tenant.id)
      .maybeSingle(),
    supabase
      .from('lead_ai_analyses')
      .select('suggested_reply, reply_language')
      .eq('lead_id', parsed.data.leadId)
      .eq('tenant_id', membership.tenant.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (leadRes.error || !leadRes.data) {
    return {
      ok: false,
      reason: 'not_found',
      message: 'Lead not found.',
    };
  }

  return sendReplyEmailCore({
    tenantId: membership.tenant.id,
    businessName: membership.tenant.name,
    supportEmail: membership.tenant.support_email,
    fallbackReplyToEmail: membership.user.email,
    actorUserId: membership.user.id,
    lead: leadRes.data,
    subject: parsed.data.subject,
    bodyText: parsed.data.bodyText,
    aiDraft: analysisRes.data?.suggested_reply ?? null,
    replyLanguage:
      parsed.data.replyLanguage ?? analysisRes.data?.reply_language ?? null,
  });
}
