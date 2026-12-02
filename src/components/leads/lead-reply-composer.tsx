'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  MessageCircle,
  MessageSquare,
  RotateCcw,
} from 'lucide-react';
import {
  copyReplyAction,
  markLeadContactedAction,
  markLeadRepliedAction,
  openMailtoReplyAction,
  openWhatsAppReplyAction,
  unsubscribeLeadAction,
} from '@/actions/sending';
import type { ContactChannel, LeadAiAnalysisView, LeadStatus, SupportedLanguage } from '@/types/database';

export function LeadReplyComposer({
  leadId,
  leadStatus,
  leadEmail,
  leadPhone,
  isEmailSuppressed,
  workspaceName,
  activeAnalysis,
}: {
  leadId: string;
  leadStatus: LeadStatus;
  leadEmail: string | null;
  leadPhone: string | null;
  isEmailSuppressed: boolean;
  workspaceName: string;
  activeAnalysis: LeadAiAnalysisView | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const baseDraft = activeAnalysis?.suggested_reply ?? '';
  const baseLang: SupportedLanguage = activeAnalysis?.reply_language ?? 'en';

  const currentDraftKey = `${activeAnalysis?.id ?? ''}:${activeAnalysis?.suggested_reply ?? ''}`;
  const [syncedDraftKey, setSyncedDraftKey] = useState<string>(currentDraftKey);
  const [message, setMessage] = useState(baseDraft);
  const [subject, setSubject] = useState(`Re: ${workspaceName} — Your inquiry`);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusBanner, setStatusBanner] = useState('');
  const [copied, setCopied] = useState(false);

  // Prompt banner shown AFTER Copy / Open email / Open WhatsApp click
  const [openedAction, setOpenedAction] = useState<{
    channel: ContactChannel;
    label: string;
    externalUrl?: string;
  } | null>(null);
  const [confirmOptOut, setConfirmOptOut] = useState(false);

  // Sync draft text whenever a different AI analysis is selected or its suggested_reply is edited
  if (currentDraftKey !== syncedDraftKey) {
    setSyncedDraftKey(currentDraftKey);
    setMessage(activeAnalysis?.suggested_reply ?? '');
  }

  const isBlocked = leadStatus === 'unsubscribed' || isEmailSuppressed;
  const isEditedFromAi = Boolean(
    activeAnalysis &&
      activeAnalysis.suggested_reply &&
      message.trim() !== activeAnalysis.suggested_reply.trim()
  );

  function triggerExternalAnchor(url: string, newTab: boolean) {
    const anchor = document.createElement('a');
    anchor.href = url;
    if (newTab) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }

  async function handleCopy() {
    setErrorMsg('');
    setStatusBanner('');
    if (!message.trim()) {
      setErrorMsg('Enter a reply message before copying.');
      return;
    }
    try {
      await navigator.clipboard.writeText(message.trim().slice(0, 1500));
    } catch {
      setErrorMsg('Clipboard access was denied. Please select the text and copy manually.');
      return;
    }

    startTransition(async () => {
      const res = await copyReplyAction({
        leadId,
        message,
        aiAnalysisId: activeAnalysis?.id ?? null,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      setOpenedAction({ channel: 'copy', label: 'Reply copied' });
      router.refresh();
    });
  }

  function handleOpenMailto() {
    setErrorMsg('');
    setStatusBanner('');
    startTransition(async () => {
      const res = await openMailtoReplyAction({
        leadId,
        message,
        subject,
        aiAnalysisId: activeAnalysis?.id ?? null,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      triggerExternalAnchor(res.data.url, false);
      setOpenedAction({
        channel: 'email',
        label: 'Email draft opened',
        externalUrl: res.data.url,
      });
      router.refresh();
    });
  }

  function handleOpenWhatsApp() {
    setErrorMsg('');
    setStatusBanner('');
    startTransition(async () => {
      const res = await openWhatsAppReplyAction({
        leadId,
        message,
        aiAnalysisId: activeAnalysis?.id ?? null,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      triggerExternalAnchor(res.data.url, true);
      setOpenedAction({
        channel: 'whatsapp',
        label: 'WhatsApp click-to-chat opened',
        externalUrl: res.data.url,
      });
      router.refresh();
    });
  }

  function handleConfirmContacted() {
    if (!openedAction) return;
    setErrorMsg('');
    startTransition(async () => {
      const res = await markLeadContactedAction({
        leadId,
        channel: openedAction.channel,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setOpenedAction(null);
      setStatusBanner(
        res.data.reminderScheduled
          ? 'Lead marked as contacted and follow-up reminder scheduled.'
          : 'Lead marked as contacted.'
      );
      router.refresh();
    });
  }

  function handleLeadReplied() {
    setErrorMsg('');
    setStatusBanner('');
    startTransition(async () => {
      const res = await markLeadRepliedAction({ leadId });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setStatusBanner('Customer reply recorded and pending follow-up reminders cancelled.');
      router.refresh();
    });
  }

  function handleUnsubscribe() {
    setErrorMsg('');
    setStatusBanner('');
    startTransition(async () => {
      const res = await unsubscribeLeadAction({ leadId });
      if (!res.ok) {
        setErrorMsg(res.error);
        setConfirmOptOut(false);
        return;
      }
      setConfirmOptOut(false);
      setOpenedAction(null);
      setStatusBanner(
        res.data.suppressedEmail
          ? `Lead marked "Do not contact", ${res.data.suppressedEmail} added to suppression list, and reminders cancelled.`
          : 'Lead marked "Do not contact" and reminders cancelled.'
      );
      router.refresh();
    });
  }

  return (
    <section className="order-2 lg:order-2 min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Reply Composer</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Edit the draft below, then copy or open it in email or WhatsApp. Messages are never sent
            automatically.
          </p>
        </div>

        {activeAnalysis && activeAnalysis.suggested_reply && isEditedFromAi && !isBlocked && (
          <button
            type="button"
            onClick={() => setMessage(activeAnalysis.suggested_reply ?? '')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset to AI draft</span>
          </button>
        )}
      </div>

      {isBlocked ? (
        <div
          role="alert"
          className="wrap-anywhere rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900 space-y-1"
        >
          <p className="font-semibold">Replies disabled — Do not contact</p>
          <p className="text-xs">
            {leadStatus === 'unsubscribed'
              ? 'This lead has been marked unsubscribed / Do not contact. Outbound replies and follow-up reminders are blocked.'
              : 'This lead’s email address is on the workspace suppression list. Outbound replies and follow-up reminders are blocked.'}
          </p>
        </div>
      ) : (
        <>
          {errorMsg && (
            <div
              role="alert"
              className="wrap-anywhere rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {errorMsg}
            </div>
          )}

          {statusBanner && (
            <div
              role="status"
              className="wrap-anywhere rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm text-teal-900"
            >
              {statusBanner}
            </div>
          )}

          {openedAction && (
            <div
              role="status"
              className="wrap-anywhere rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">Did you send it? Mark as contacted</p>
                  <p className="text-xs text-amber-900">
                    {openedAction.label}. Confirm below once you have sent the reply so follow-up
                    tracking stays accurate.
                  </p>
                </div>
                <div className="flex w-full sm:w-auto flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleConfirmContacted}
                    className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark as contacted</span>
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => setOpenedAction(null)}
                    className="min-h-11 flex-1 sm:flex-none rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-amber-950 hover:bg-amber-100"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
              {openedAction.externalUrl && openedAction.channel === 'whatsapp' && (
                <p className="text-xs">
                  If the tab did not open automatically:{' '}
                  <a
                    href={openedAction.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-semibold underline hover:text-teal-900"
                  >
                    Open WhatsApp chat
                  </a>
                </p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="composer-subject" className="block text-xs font-medium text-slate-700">
              Email subject (used for Open email)
            </label>
            <input
              id="composer-subject"
              type="text"
              maxLength={200}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="composer-body" className="block text-xs font-medium text-slate-700">
                Message
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                {message.length} / 1,500{isEditedFromAi ? ' · Edited from AI draft' : ''}
              </span>
            </div>
            <textarea
              id="composer-body"
              rows={6}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              dir={baseLang === 'ur' ? 'rtl' : 'ltr'}
              placeholder="Write a reply or generate an AI draft above..."
              className={`mt-1 block min-h-36 w-full rounded-lg border border-slate-300 px-3.5 text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 ${
                baseLang === 'ur'
                  ? 'urdu-text py-3 text-base'
                  : 'py-2.5 text-base md:text-sm leading-relaxed'
              }`}
            />
          </div>

          {/* Primary Reply Helper Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isPending || !message.trim()}
              onClick={() => void handleCopy()}
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isPending || !message.trim() || !leadEmail}
              title={!leadEmail ? 'Lead has no email address' : undefined}
              onClick={handleOpenMailto}
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open email (mailto)</span>
            </button>

            <button
              type="button"
              disabled={isPending || !message.trim() || !leadPhone}
              title={!leadPhone ? 'Lead has no phone number' : undefined}
              onClick={handleOpenWhatsApp}
              className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open WhatsApp</span>
            </button>
          </div>

          {(!leadEmail || !leadPhone) && (
            <p className="text-xs text-slate-500">
              {!leadPhone && 'No phone saved (WhatsApp unavailable). '}
              {!leadEmail && 'No email saved (Email unavailable).'}
            </p>
          )}
        </>
      )}

      {/* Outcome Actions: Lead Replied + Do Not Contact */}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5">
          {leadStatus !== 'unsubscribed' && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleLeadReplied}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <MessageSquare className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>Lead replied</span>
            </button>
          )}

          {leadStatus !== 'unsubscribed' && !confirmOptOut && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => setConfirmOptOut(true)}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Do not contact</span>
            </button>
          )}
        </div>

        {confirmOptOut && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 space-y-2.5">
            <p className="text-xs font-medium text-red-900">
              Mark this lead as unsubscribed (&quot;Do not contact&quot;)? Their email will be
              added to your suppression list, pending reminders will be cancelled, and future
              replies will be blocked.
            </p>
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={handleUnsubscribe}
                className="min-h-11 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {isPending ? 'Saving...' : 'Confirm Do not contact'}
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirmOptOut(false)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
