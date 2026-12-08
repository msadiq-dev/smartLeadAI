'use client';

import { useState, useTransition } from 'react';
import clsx from 'clsx';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  sendTestEmailToMeAction,
  verifySmtpConnectionAction,
} from '@/app/app/email/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { formatInTenantTimezone } from '@/lib/leads/constants';

export interface EmailLogSummary {
  id: string;
  to_email: string;
  subject: string;
  status: string;
  error_text: string | null;
  created_at: string;
}

interface EmailSettingsPanelProps {
  senderName: string;
  fromAddress: string | null;
  replyToAddress: string;
  userEmail: string | null;
  smtpSummary: string;
  timezone: string;
  recentLogs: EmailLogSummary[];
}

function getEmailStatusClass(status: string): string {
  switch (status) {
    case 'sent':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'blocked':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'failed':
      return 'border-red-200 bg-red-50 text-red-800';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

export function EmailSettingsPanel({
  senderName,
  fromAddress,
  replyToAddress,
  userEmail,
  smtpSummary,
  timezone,
  recentLogs,
}: EmailSettingsPanelProps) {
  const { showToast } = useToast();
  const [isTestingSend, startTestSendTransition] = useTransition();
  const [isVerifying, startVerifyTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  function handleVerifySmtp() {
    if (isVerifying || isTestingSend) return;
    setFeedback(null);
    startVerifyTransition(async () => {
      const result = await verifySmtpConnectionAction();
      setFeedback(result);
      showToast(result.message, result.ok ? 'success' : 'error');
    });
  }

  function handleSendTestEmail() {
    if (isTestingSend || isVerifying) return;
    setFeedback(null);
    startTestSendTransition(async () => {
      const result = await sendTestEmailToMeAction();
      setFeedback(result);
      showToast(result.message, result.ok ? 'success' : 'error');
    });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            <Mail className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Sender identity &amp; SMTP verification
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              All outbound replies show your business name as the sender and
              direct customer replies to your Reply-To inbox.
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-slate-500">Sender name</dt>
            <dd className="mt-1 text-sm font-medium text-slate-900">
              {senderName}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">From address</dt>
            <dd className="mt-1 font-mono text-xs text-slate-900">
              {fromAddress || 'Not configured (set EMAIL_FROM_ADDRESS)'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">
              Reply-To address
            </dt>
            <dd className="mt-1 break-all text-sm font-medium text-slate-900">
              {replyToAddress}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">SMTP server</dt>
            <dd className="mt-1 font-mono text-xs text-slate-900">
              {smtpSummary}
            </dd>
          </div>
        </dl>

        {feedback && (
          <div
            role="status"
            className={clsx(
              'flex items-start gap-2.5 rounded-lg border p-3.5 text-sm',
              feedback.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-800'
            )}
          >
            {feedback.ok ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
                aria-hidden="true"
              />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={handleSendTestEmail}
            disabled={isTestingSend || isVerifying || !userEmail}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {isTestingSend ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isTestingSend ? 'Sending test email…' : 'Send test email to me'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleVerifySmtp}
            disabled={isVerifying || isTestingSend}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
          >
            {isVerifying ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isVerifying ? 'Checking connection…' : 'Verify SMTP connection'}
            </span>
          </button>

          {userEmail && (
            <span className="text-xs text-slate-500">
              Test emails are delivered to {userEmail}.
            </span>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            SPF, DKIM, and DMARC deliverability checklist
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Configure these DNS records on the sending domain used in{' '}
            <code className="font-mono text-xs text-slate-800">
              EMAIL_FROM_ADDRESS
            </code>{' '}
            so Gmail and corporate inboxes trust your messages.
          </p>
        </div>

        <ul className="space-y-3 border-t border-slate-200 pt-4 text-sm text-slate-700">
          <li>
            <span className="font-semibold text-slate-900">
              1. SPF (Sender Policy Framework):
            </span>{' '}
            Publish a single TXT record on your root domain authorizing your
            SMTP provider (for example,{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              v=spf1 include:_spf.yourprovider.com ~all
            </code>
            ).
          </li>
          <li>
            <span className="font-semibold text-slate-900">
              2. DKIM (DomainKeys Identified Mail):
            </span>{' '}
            Add the DKIM CNAME or TXT selector keys supplied by your SMTP
            provider so every outgoing message carries a cryptographic domain
            signature.
          </li>
          <li>
            <span className="font-semibold text-slate-900">
              3. DMARC (Domain-based Message Authentication):
            </span>{' '}
            Add a{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              _dmarc
            </code>{' '}
            TXT record starting with{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              v=DMARC1; p=quarantine; rua=mailto:postmaster@yourdomain.com
            </code>{' '}
            after verifying SPF and DKIM alignment.
          </li>
          <li>
            <span className="font-semibold text-slate-900">
              4. One-click unsubscribe &amp; Reply-To hygiene:
            </span>{' '}
            Every lead reply automatically includes{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">
              List-Unsubscribe
            </code>{' '}
            headers and a verified unsubscribe footer link. Keep your Reply-To
            inbox monitored so prospects receive fast responses.
          </li>
        </ul>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Recent email activity
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Latest outbound email attempts, including sent deliveries and
            blocked opt-out checks.
          </p>
        </div>

        {recentLogs.length === 0 ? (
          <p className="border-t border-slate-200 pt-4 text-sm text-slate-500">
            No emails have been logged for this workspace yet.
          </p>
        ) : (
          <div className="overflow-x-auto border-t border-slate-200 pt-3">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-4">Recipient</th>
                  <th className="py-2 pr-4">Subject</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Detail</th>
                  <th className="py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-800">
                      {log.to_email}
                    </td>
                    <td className="max-w-[220px] truncate py-2.5 pr-4 text-slate-700">
                      {log.subject}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={clsx(
                          'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize',
                          getEmailStatusClass(log.status)
                        )}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="max-w-[260px] truncate py-2.5 pr-4 text-xs text-slate-500">
                      {log.error_text || '—'}
                    </td>
                    <td className="py-2.5 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatInTenantTimezone(log.created_at, timezone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
