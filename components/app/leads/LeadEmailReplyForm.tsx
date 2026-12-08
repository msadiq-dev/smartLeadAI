'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { AlertCircle, Eye, Loader2, Mail, Pencil, RotateCcw, Send } from 'lucide-react';
import { sendReplyEmailAction } from '@/app/app/leads/[id]/actions';
import { useToast } from '@/components/ui/ToastProvider';
import type { AiLanguage } from '@/lib/ai/schema';

interface LeadEmailReplyFormProps {
  leadId: string;
  leadEmail: string | null;
  leadStatus: string;
  isSuppressed: boolean;
  businessName: string;
  replyToAddress: string;
  currentDraft: string;
  replyLanguage: AiLanguage;
}

export function LeadEmailReplyForm({
  leadId,
  leadEmail,
  leadStatus,
  isSuppressed,
  businessName,
  replyToAddress,
  currentDraft,
  replyLanguage,
}: LeadEmailReplyFormProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [subject, setSubject] = useState('Re: your inquiry');
  const [lastSyncedDraft, setLastSyncedDraft] = useState(currentDraft);
  const [bodyText, setBodyText] = useState(currentDraft);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Keep email body synced with the active AI draft until the user manually edits the email body.
  useEffect(() => {
    if (bodyText === lastSyncedDraft) {
      setBodyText(currentDraft);
    }
    setLastSyncedDraft(currentDraft);
  }, [currentDraft, bodyText, lastSyncedDraft]);

  const hasEmail = Boolean(leadEmail?.trim());
  const isClosed = leadStatus === 'closed_lost' || leadStatus === 'closed';
  const isUnsubscribed = leadStatus === 'unsubscribed' || isSuppressed;

  const preflightNotice = !hasEmail
    ? 'This lead has no email address on file.'
    : isUnsubscribed
      ? 'This recipient is unsubscribed or suppressed. Sending is blocked.'
      : isClosed
        ? 'This lead is marked closed. Sending is blocked.'
        : null;

  const isUrdu = replyLanguage === 'ur';

  function handleSyncFromDraft() {
    setBodyText(currentDraft);
    setLastSyncedDraft(currentDraft);
    setErrorBanner(null);
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (isPending || !hasEmail) return;
    setErrorBanner(null);
    setQuotaExceeded(false);

    startTransition(async () => {
      const result = await sendReplyEmailAction({
        leadId,
        subject,
        bodyText,
        replyLanguage,
      });

      if (!result.ok) {
        setErrorBanner(result.message);
        setQuotaExceeded(result.reason === 'quota_exceeded');
        showToast(result.message, 'error');
        router.refresh();
        return;
      }

      setErrorBanner(null);
      setQuotaExceeded(false);
      showToast(result.message, 'success');
      router.refresh();
    });
  }

  return (
    <div
      aria-labelledby="email-reply-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            <Mail className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="email-reply-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Email reply
            </h2>
            <p className="text-xs text-slate-500">
              {hasEmail ? `To: ${leadEmail}` : 'No email address on file'}
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Email composer mode"
          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
        >
          <button
            type="button"
            onClick={() => setMode('edit')}
            aria-pressed={mode === 'edit'}
            className={clsx(
              'inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
              mode === 'edit'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Compose</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            aria-pressed={mode === 'preview'}
            className={clsx(
              'inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
              mode === 'preview'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {preflightNotice && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <span>{preflightNotice}</span>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-600"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p>{errorBanner}</p>
            {quotaExceeded && (
              <Link
                href="/app/usage"
                className="inline-block text-xs font-semibold text-red-900 underline underline-offset-2 hover:text-red-950"
              >
                View Usage &amp; Plan
              </Link>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSend} className="space-y-4">
        <div>
          <label
            htmlFor="email-reply-subject"
            className="block text-xs font-medium text-slate-600"
          >
            Subject
          </label>
          <input
            id="email-reply-subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={200}
            required
            disabled={isPending || !hasEmail}
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700 disabled:bg-slate-50 disabled:text-slate-500"
          />
        </div>

        {mode === 'edit' ? (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="email-reply-body"
                className="block text-xs font-medium text-slate-600"
              >
                Message body
              </label>
              {bodyText !== currentDraft && currentDraft.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleSyncFromDraft}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Use current AI draft</span>
                </button>
              )}
            </div>
            <textarea
              id="email-reply-body"
              rows={5}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              dir={isUrdu ? 'rtl' : 'ltr'}
              lang={isUrdu ? 'ur' : undefined}
              required
              disabled={isPending || !hasEmail}
              placeholder="Write or load an AI reply draft above..."
              className={clsx(
                'mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700 disabled:bg-slate-50 disabled:text-slate-500',
                isUrdu ? 'font-urdu text-base' : 'text-sm leading-relaxed'
              )}
            />
          </div>
        ) : (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <dl className="grid grid-cols-1 gap-1 border-b border-slate-200 pb-3 text-xs text-slate-600">
              <div>
                <span className="font-medium text-slate-800">From:</span>{' '}
                {businessName}
              </div>
              <div>
                <span className="font-medium text-slate-800">Reply-To:</span>{' '}
                {replyToAddress}
              </div>
              <div>
                <span className="font-medium text-slate-800">To:</span>{' '}
                {leadEmail || '—'}
              </div>
              <div>
                <span className="font-medium text-slate-800">Subject:</span>{' '}
                {subject || '—'}
              </div>
            </dl>
            <div
              dir={isUrdu ? 'rtl' : 'ltr'}
              lang={isUrdu ? 'ur' : undefined}
              className={clsx(
                'whitespace-pre-wrap text-slate-900',
                isUrdu ? 'font-urdu text-base' : 'text-sm leading-relaxed'
              )}
            >
              {bodyText.trim() || 'No message body entered yet.'}
            </div>
            <p className="border-t border-slate-200 pt-3 text-xs text-slate-500">
              Sent on behalf of {businessName}. An unsubscribe link is included
              automatically in the footer and email headers.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 tabular-nums">
            {bodyText.length.toLocaleString()} characters
          </span>
          <button
            type="submit"
            disabled={
              isPending || !hasEmail || !subject.trim() || !bodyText.trim()
            }
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isPending ? 'Sending…' : 'Send email'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
