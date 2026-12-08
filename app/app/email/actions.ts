'use server';

import {
  escapeHtml,
  sanitizeEmailHeaderText,
} from '@/lib/email/html';
import {
  getEmailSenderConfig,
  getMailTransport,
  verifyTransport,
} from '@/lib/email/transport';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant, type CurrentTenantContext } from '@/lib/tenant';

export interface EmailSettingsActionResult {
  ok: boolean;
  message: string;
}

async function canManageEmailSettings(
  membership: CurrentTenantContext
): Promise<boolean> {
  if (membership.role === 'owner') {
    return true;
  }
  const supabase = await createClient();
  const { data: profile } = await supabase
    .from('profiles')
    .select('is_super_admin')
    .eq('id', membership.user.id)
    .maybeSingle();
  return profile?.is_super_admin === true;
}

export async function verifySmtpConnectionAction(): Promise<EmailSettingsActionResult> {
  const membership = await requireCurrentTenant();
  if (!(await canManageEmailSettings(membership))) {
    return {
      ok: false,
      message: 'Only workspace owners can verify SMTP settings.',
    };
  }
  return verifyTransport();
}

export async function sendTestEmailToMeAction(): Promise<EmailSettingsActionResult> {
  const membership = await requireCurrentTenant();
  if (!(await canManageEmailSettings(membership))) {
    return {
      ok: false,
      message: 'Only workspace owners can send SMTP test emails.',
    };
  }

  const admin = createAdminClient();
  const { data: allowed } = await admin.rpc('hit_rate_limit', {
    p_key: `email_test:${membership.tenant.id}`,
    p_max: 5,
    p_window_seconds: 600,
  });
  if (allowed === false) {
    return {
      ok: false,
      message:
        'Too many test emails sent recently. Please wait a few minutes before trying again.',
    };
  }

  const recipientEmail = membership.user.email?.trim() ?? '';

  if (!recipientEmail) {
    return {
      ok: false,
      message: 'Your account does not have an email address to send a test to.',
    };
  }

  let sender: ReturnType<typeof getEmailSenderConfig>;
  let transport: ReturnType<typeof getMailTransport>;
  try {
    sender = getEmailSenderConfig();
    transport = getMailTransport();
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Email configuration is incomplete.',
    };
  }

  const displayName =
    sanitizeEmailHeaderText(membership.tenant.name) ||
    sanitizeEmailHeaderText(sender.fromName) ||
    'SmartLead AI';
  const replyTo =
    membership.tenant.support_email?.trim() || recipientEmail;
  const subject = `Test email from ${displayName}`;

  const text = [
    `This is a test email from ${membership.tenant.name}.`,
    '',
    `Sender Name: ${displayName}`,
    `From Address: ${sender.fromAddress}`,
    `Reply-To: ${replyTo}`,
    '',
    'Your SMTP transport is configured and delivering messages.',
  ].join('\n');

  const safeBusinessName = escapeHtml(membership.tenant.name);
  const safeDisplayName = escapeHtml(displayName);
  const safeFromAddress = escapeHtml(sender.fromAddress);
  const safeReplyTo = escapeHtml(replyTo);

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;font-size:15px;">
  <div style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;">
    <h1 style="margin:0 0 12px 0;font-size:18px;color:#0f172a;">SMTP Test Successful</h1>
    <p style="margin:0 0 16px 0;line-height:1.6;">This is a test email for <strong>${safeBusinessName}</strong>.</p>
    <p style="margin:0 0 6px 0;font-size:13px;color:#475569;"><strong>Sender Name:</strong> ${safeDisplayName}</p>
    <p style="margin:0 0 6px 0;font-size:13px;color:#475569;"><strong>From Address:</strong> ${safeFromAddress}</p>
    <p style="margin:0 0 16px 0;font-size:13px;color:#475569;"><strong>Reply-To:</strong> ${safeReplyTo}</p>
    <p style="margin:0;font-size:13px;color:#64748b;">Your SMTP configuration is working.</p>
  </div>
</body>
</html>`;

  try {
    await transport.sendMail({
      from: {
        name: displayName,
        address: sender.fromAddress,
      },
      to: recipientEmail,
      replyTo,
      subject,
      text,
      html,
    });

    return {
      ok: true,
      message: `Test email sent to ${recipientEmail}.`,
    };
  } catch {
    return {
      ok: false,
      message:
        'Could not send the test email. Verify your SMTP host, port, username, and app password.',
    };
  }
}
