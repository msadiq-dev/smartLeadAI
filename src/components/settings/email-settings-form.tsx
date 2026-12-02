'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, MailCheck, Send } from 'lucide-react';
import { sendTestEmailAction, updateEmailSettingsAction } from '@/actions/settings';

export function EmailSettingsForm({
  isOwner,
  userEmail,
  timezone,
  initialSenderName,
  initialReplyToEmail,
  initialAutoSendTestedAt,
  initialAutoSendEnabled,
}: {
  isOwner: boolean;
  userEmail: string | null;
  timezone: string;
  initialSenderName: string;
  initialReplyToEmail: string;
  initialAutoSendTestedAt: string | null;
  initialAutoSendEnabled: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [senderName, setSenderName] = useState(initialSenderName);
  const [replyToEmail, setReplyToEmail] = useState(initialReplyToEmail);
  const [verifiedReplyTo, setVerifiedReplyTo] = useState(
    initialAutoSendTestedAt ? initialReplyToEmail.trim().toLowerCase() : ''
  );
  const [testedAt, setTestedAt] = useState<string | null>(initialAutoSendTestedAt);
  const [autoSendEnabled, setAutoSendEnabled] = useState(initialAutoSendEnabled);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const normalizedReplyTo = replyToEmail.trim().toLowerCase();
  const isTestedForCurrentReplyTo =
    Boolean(testedAt) && normalizedReplyTo.length > 0 && verifiedReplyTo === normalizedReplyTo;
  const canToggleAutoSend = isOwner && isTestedForCurrentReplyTo && !isPending;

  function handleReplyToChange(value: string) {
    setReplyToEmail(value);
    const nextNorm = value.trim().toLowerCase();
    if (nextNorm !== verifiedReplyTo) {
      setAutoSendEnabled(false);
    }
  }

  function handleTestEmail() {
    if (!isOwner || isPending) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await sendTestEmailAction({
        senderName,
        replyToEmail,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setTestedAt(res.data.testedAt);
      setVerifiedReplyTo(replyToEmail.trim().toLowerCase());
      setFeedback({
        type: 'ok',
        text: `Test email verified for ${res.data.recipientEmail}. You can now enable Auto-send if desired.`,
      });
      router.refresh();
    });
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || isPending) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await updateEmailSettingsAction({
        senderName,
        replyToEmail,
        autoSendEnabled: isTestedForCurrentReplyTo ? autoSendEnabled : false,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setTestedAt(res.data.autoSendTestedAt);
      setVerifiedReplyTo(res.data.autoSendTestedAt ? res.data.replyToEmail : '');
      setAutoSendEnabled(res.data.autoSendEnabled);
      setFeedback({ type: 'ok', text: 'Email settings saved.' });
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSave}
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5"
    >
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-semibold text-slate-900">Outbound email identity</h2>
        <p className="mt-1 text-xs text-slate-500">
          {isOwner
            ? 'Configure your sender display name and reply-to address. Send a test email to unlock Auto-send.'
            : 'Read-only view. Only the workspace owner can edit outbound email settings.'}
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`wrap-anywhere rounded-lg border px-3.5 py-2.5 text-sm ${
            feedback.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label
            htmlFor="email-sender-name"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Sender name
          </label>
          <input
            id="email-sender-name"
            type="text"
            required
            minLength={2}
            maxLength={120}
            disabled={!isOwner || isPending}
            value={senderName}
            onChange={(e) => setSenderName(e.target.value)}
            placeholder="Lahore Prime Realty"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>

        <div>
          <label
            htmlFor="email-reply-to"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Reply-to email
          </label>
          <input
            id="email-reply-to"
            type="email"
            inputMode="email"
            required
            disabled={!isOwner || isPending}
            value={replyToEmail}
            onChange={(e) => handleReplyToChange(e.target.value)}
            placeholder="sales@agency.pk"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>
      </div>

      {/* Test Email Verification */}
      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MailCheck className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>Verify configuration with a test email</span>
            </h3>
            <p className="mt-1 text-xs text-slate-600 wrap-anywhere">
              {userEmail
                ? `Runs a configuration test targeting your account (${userEmail}).`
                : 'Sign in with an account email address to test outbound configuration.'}
            </p>
            {isTestedForCurrentReplyTo && testedAt ? (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-teal-800 wrap-anywhere">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Tested successfully on{' '}
                  {new Date(testedAt).toLocaleString('en-PK', {
                    timeZone: timezone,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              </p>
            ) : (
              <p className="mt-1.5 text-xs font-medium text-amber-800">
                Not yet tested for this reply-to address. Auto-send stays disabled until tested.
              </p>
            )}
          </div>

          {isOwner && (
            <button
              type="button"
              disabled={isPending || !senderName.trim() || !replyToEmail.trim()}
              onClick={handleTestEmail}
              className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isPending ? 'Testing...' : 'Send test email'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Auto-send toggle strictly disabled until tested */}
      <label
        className={`flex min-h-11 items-start gap-3 rounded-lg border p-4 ${
          canToggleAutoSend
            ? 'border-slate-200 bg-white cursor-pointer'
            : 'border-slate-200 bg-slate-50 opacity-75 cursor-not-allowed'
        }`}
      >
        <input
          id="email-auto-send-toggle"
          type="checkbox"
          checked={isTestedForCurrentReplyTo ? autoSendEnabled : false}
          disabled={!canToggleAutoSend}
          onChange={(e) => setAutoSendEnabled(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700 disabled:text-slate-400"
        />
        <span>
          <span className="block text-sm font-medium text-slate-900">
            Enable Auto-send replies
          </span>
          <span className="block text-xs text-slate-500">
            {isTestedForCurrentReplyTo
              ? 'Configuration tested. Only low-risk, high-confidence replies passing all safety rules may auto-send; flagged inquiries still wait for human review.'
              : 'Disabled until a test email succeeds for the current reply-to email address.'}
          </span>
        </span>
      </label>

      {isOwner && (
        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isPending}
            className="min-h-11 w-full sm:w-auto rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {isPending ? 'Saving...' : 'Save email settings'}
          </button>
        </div>
      )}
    </form>
  );
}
