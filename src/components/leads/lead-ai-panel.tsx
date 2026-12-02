'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Pencil, RefreshCw, Sparkles } from 'lucide-react';
import { runLeadQualificationAction, updateLeadAiAnalysisAction } from '@/actions/ai';
import { LEAD_PRIORITIES, LEAD_PRIORITY_LABELS } from '@/lib/leads/lifecycle';
import type {
  AiStatus,
  LeadAiAnalysisView,
  LeadAiIntent,
  LeadPriority,
  SupportedLanguage,
} from '@/types/database';

const INTENT_LABELS: Record<LeadAiIntent, string> = {
  property_inquiry: 'Property inquiry',
  pricing_question: 'Pricing question',
  booking_request: 'Booking request',
  support: 'Support',
  complaint: 'Complaint',
  partnership: 'Partnership',
  spam: 'Spam',
  other: 'Other',
};

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  ur: 'Urdu Script',
  roman_ur: 'Roman Urdu',
  unknown: 'Uncertain',
};

const REVIEW_REASON_LABELS: Record<string, string> = {
  schema_validation_failed: 'AI output needed fallback validation',
  low_confidence: 'Low confidence score (< 70%)',
  uncertain_language: 'Inquiry language could not be identified confidently',
  prompt_injection_suspected: 'Possible prompt-override instruction in customer message',
  ungrounded_factual_claim:
    'Unverified number, price, percentage, date, or phone removed for safety',
};

function formatReviewReason(reason: string): string {
  if (REVIEW_REASON_LABELS[reason]) return REVIEW_REASON_LABELS[reason];
  if (reason.startsWith('flagged_intent:')) {
    const intent = reason.slice('flagged_intent:'.length);
    return `Intent flagged for manual review (${intent.replace(/_/g, ' ')})`;
  }
  if (reason.startsWith('sensitive_topic:')) {
    const kw = reason.slice('sensitive_topic:'.length);
    return `Sensitive topic mentioned ("${kw}")`;
  }
  if (reason.startsWith('provider:')) {
    return 'AI service returned an error; safe holding draft used';
  }
  return reason.replace(/_/g, ' ');
}

export function LeadAiPanel({
  leadId,
  leadAiStatus,
  dailyCapExceeded = false,
  analyses,
  aiEnabled,
  aiCallsUsed,
  aiCallsLimit,
  workspaceTimezone,
  selectedAnalysisId,
  onSelectAnalysis,
}: {
  leadId: string;
  leadAiStatus: AiStatus;
  dailyCapExceeded?: boolean;
  analyses: LeadAiAnalysisView[];
  aiEnabled: boolean;
  aiCallsUsed: number;
  aiCallsLimit: number | null;
  workspaceTimezone: string;
  selectedAnalysisId: string | null;
  onSelectAnalysis: (analysis: LeadAiAnalysisView) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [editingAnalysisId, setEditingAnalysisId] = useState<string | null>(null);
  const [editSummary, setEditSummary] = useState('');
  const [editPriority, setEditPriority] = useState<LeadPriority>('medium');
  const [editSuggestedReply, setEditSuggestedReply] = useState('');
  const [editRequiresReview, setEditRequiresReview] = useState(false);

  const activeAnalysis =
    analyses.find((a) => a.id === selectedAnalysisId) ?? analyses[0] ?? null;

  const isEditing = Boolean(activeAnalysis && editingAnalysisId === activeAnalysis.id);

  const isLimitMissing = aiCallsLimit === null;
  const isMonthlyQuotaExhausted = aiCallsLimit !== null && aiCallsUsed >= aiCallsLimit;
  const isLimitReached =
    isMonthlyQuotaExhausted || (leadAiStatus === 'limit_reached' && !dailyCapExceeded);

  function startEditing() {
    if (!activeAnalysis) return;
    setErrorMsg('');
    setSaveNotice('');
    setEditSummary(activeAnalysis.summary);
    setEditPriority(activeAnalysis.priority);
    setEditSuggestedReply(activeAnalysis.suggested_reply ?? '');
    setEditRequiresReview(activeAnalysis.requires_review);
    setEditingAnalysisId(activeAnalysis.id);
  }

  function handleSaveEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAnalysis) return;
    setErrorMsg('');
    setSaveNotice('');

    startTransition(async () => {
      const res = await updateLeadAiAnalysisAction({
        leadId,
        analysisId: activeAnalysis.id,
        summary: editSummary,
        priority: editPriority,
        suggestedReply: editSuggestedReply.trim() ? editSuggestedReply : null,
        requiresReview: editRequiresReview,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      setEditingAnalysisId(null);
      setSaveNotice('AI analysis edits saved.');
      router.refresh();
    });
  }

  function handleRunQualification(languageOverride?: SupportedLanguage) {
    setErrorMsg('');
    setSaveNotice('');
    setEditingAnalysisId(null);

    startTransition(async () => {
      const res = await runLeadQualificationAction(leadId, languageOverride ?? null);
      if (!res.ok) {
        setErrorMsg(res.error);
        router.refresh();
        return;
      }
      router.refresh();
    });
  }

  const draftLanguage: SupportedLanguage = activeAnalysis?.reply_language ?? 'en';

  return (
    <section className="order-3 lg:order-1 min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              AI Qualification &amp; Draft Summary
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              Monthly AI usage: {aiCallsUsed} /{' '}
              {aiCallsLimit !== null ? aiCallsLimit : 'Unconfigured'} calls
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isPending || !aiEnabled || isLimitReached || isLimitMissing}
          onClick={() => handleRunQualification()}
          className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {isPending
              ? 'Generating...'
              : activeAnalysis
                ? 'Re-run AI'
                : 'Qualify & Draft'}
          </span>
        </button>
      </div>

      {/* Disabled State */}
      {(!aiEnabled || leadAiStatus === 'disabled') && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p>AI qualification is currently disabled for this workspace.</p>
          <Link
            href="/settings/ai"
            className="mt-1 inline-flex min-h-11 items-center font-medium text-teal-800 hover:underline"
          >
            Manage AI settings
          </Link>
        </div>
      )}

      {/* Missing Plan Limit Fail-Closed State */}
      {isLimitMissing && (
        <div
          role="alert"
          className="wrap-anywhere rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
        >
          <p className="font-semibold">AI quota configuration missing</p>
          <p className="mt-1 text-xs">
            Your plan does not define <span className="font-mono">ai_calls_per_month</span>. AI
            calls are paused safely until plan limits are configured.
          </p>
        </div>
      )}

      {/* Daily Form Threshold Skip Notice (monthly quota still permits manual run) */}
      {!isLimitMissing && dailyCapExceeded && !isMonthlyQuotaExhausted && !activeAnalysis && (
        <div
          role="status"
          className="wrap-anywhere rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">Automatic AI skipped (daily form threshold)</p>
          <p className="mt-1 text-xs">
            This inquiry arrived after your workspace reached its daily hosted-form threshold, so
            automatic AI was paused to protect monthly quota. Click &ldquo;Qualify &amp;
            Draft&rdquo; above if you want to analyze it manually.
          </p>
        </div>
      )}

      {/* Limit Reached State */}
      {!isLimitMissing && isLimitReached && (
        <div
          role="alert"
          className="wrap-anywhere rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">Monthly AI limit reached</p>
          <p className="mt-1 text-xs">
            Your workspace has used {aiCallsUsed} of {aiCallsLimit} AI calls this month. Manual AI
            runs are paused until next month or a plan upgrade.
          </p>
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div
          role="alert"
          className="wrap-anywhere rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {saveNotice && (
        <div
          role="status"
          className="wrap-anywhere rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {saveNotice}
        </div>
      )}

      {/* Empty State */}
      {!activeAnalysis ? (
        <div className="rounded-lg border border-dashed border-slate-200 p-5 sm:p-6 text-center">
          <p className="text-sm font-medium text-slate-800">
            No AI draft generated yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Click &ldquo;Qualify &amp; Draft&rdquo; to summarize this inquiry and prepare a reply in
            English, Urdu, or Roman Urdu.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500">
              {activeAnalysis.edited_at ? (
                <span>
                  Edited{' '}
                  <time dateTime={activeAnalysis.edited_at} className="font-mono tabular-nums">
                    {new Date(activeAnalysis.edited_at).toLocaleString('en-PK', {
                      timeZone: workspaceTimezone,
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </time>
                </span>
              ) : (
                <span>Generated by AI</span>
              )}
            </div>

            {!isEditing && (
              <button
                type="button"
                disabled={isPending}
                onClick={startEditing}
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit AI fields</span>
              </button>
            )}
          </div>
          {/* Needs Human Review Banner */}
          {activeAnalysis.requires_review && (
            <div
              role="alert"
              className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <div className="min-w-0 text-xs space-y-1">
                  <p className="text-sm font-semibold">Needs human review</p>
                  {activeAnalysis.review_reasons.length > 0 && (
                    <ul className="list-disc ps-4 space-y-0.5 wrap-anywhere">
                      {activeAnalysis.review_reasons.map((reason, idx) => (
                        <li key={`${reason}-${idx}`}>{formatReviewReason(reason)}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Qualification Metadata */}
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-slate-500">Intent</dt>
              <dd className="mt-1 wrap-anywhere font-semibold text-slate-900">
                {INTENT_LABELS[activeAnalysis.intent]}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-slate-500">Priority</dt>
              <dd className="mt-1 font-semibold capitalize text-slate-900">
                {activeAnalysis.priority}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-slate-500">Confidence</dt>
              <dd className="mt-1 font-mono font-semibold tabular-nums text-slate-900">
                {Math.round(Number(activeAnalysis.confidence) * 100)}%
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-slate-500">Detected / Reply</dt>
              <dd className="mt-1 wrap-anywhere font-medium text-slate-900">
                {LANGUAGE_LABELS[activeAnalysis.detected_language]} →{' '}
                {LANGUAGE_LABELS[activeAnalysis.reply_language]}
              </dd>
            </div>
          </dl>

          {/* Editable AI Analysis Fields or Read View */}
          {isEditing ? (
            <form
              onSubmit={handleSaveEdits}
              className="rounded-lg border border-teal-200 bg-teal-50/30 p-4 space-y-4"
            >
              <div>
                <label
                  htmlFor="ai-edit-summary"
                  className="block text-xs font-medium text-slate-700"
                >
                  Summary
                </label>
                <textarea
                  id="ai-edit-summary"
                  rows={3}
                  required
                  maxLength={2000}
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>

              <div>
                <label
                  htmlFor="ai-edit-priority"
                  className="block text-xs font-medium text-slate-700"
                >
                  Priority
                </label>
                <select
                  id="ai-edit-priority"
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value as LeadPriority)}
                  className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
                >
                  {LEAD_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {LEAD_PRIORITY_LABELS[p]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="ai-edit-suggested-reply"
                  className="block text-xs font-medium text-slate-700"
                >
                  Suggested reply
                </label>
                <textarea
                  id="ai-edit-suggested-reply"
                  rows={4}
                  maxLength={2000}
                  value={editSuggestedReply}
                  onChange={(e) => setEditSuggestedReply(e.target.value)}
                  dir={draftLanguage === 'ur' ? 'rtl' : 'ltr'}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>

              <label className="flex min-h-11 items-center gap-2.5 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={editRequiresReview}
                  onChange={(e) => setEditRequiresReview(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>Requires human review</span>
              </label>

              <div className="flex flex-col-reverse sm:flex-row flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setEditingAnalysisId(null)}
                  className="min-h-11 w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="min-h-11 w-full sm:w-auto rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  {isPending ? 'Saving...' : 'Save edits'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Summary */}
              <div>
                <h3 className="text-xs font-medium text-slate-500">Summary</h3>
                <p className="mt-1 wrap-anywhere text-sm text-slate-800">
                  {activeAnalysis.summary}
                </p>
              </div>

              {/* Suggested Reply */}
              {activeAnalysis.suggested_reply && (
                <div>
                  <h3 className="text-xs font-medium text-slate-500">Suggested reply</h3>
                  <p
                    dir={draftLanguage === 'ur' ? 'rtl' : 'ltr'}
                    className="mt-1 whitespace-pre-wrap wrap-anywhere rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-sm text-slate-800"
                  >
                    {activeAnalysis.suggested_reply}
                  </p>
                </div>
              )}
            </>
          )}

          {/* Missing Information */}
          {activeAnalysis.missing_information.length > 0 && (
            <div>
              <h3 className="text-xs font-medium text-slate-500">
                Missing information to confirm
              </h3>
              <ul className="mt-1.5 list-disc ps-5 text-sm text-slate-700 space-y-0.5 wrap-anywhere">
                {activeAnalysis.missing_information.map((item, idx) => (
                  <li key={`${idx}-${item}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Language Switcher (triggers server re-draft) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-700">Switch draft language</p>
              <p className="wrap-anywhere text-[11px] text-slate-500">
                Model: <span className="font-mono">{activeAnalysis.model}</span> · Prompt{' '}
                {activeAnalysis.prompt_version}
              </p>
            </div>

            <div
              className="flex w-full sm:w-auto flex-wrap items-center gap-2"
              role="group"
              aria-label="Draft reply language"
            >
              {(['en', 'ur', 'roman_ur'] as const).map((lang) => {
                const isCurrent = draftLanguage === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    disabled={isPending || !aiEnabled || isLimitReached || isLimitMissing}
                    onClick={() => handleRunQualification(lang)}
                    className={`min-h-11 flex-1 sm:flex-none rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                      isCurrent
                        ? 'border-teal-700 bg-teal-50 text-teal-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {LANGUAGE_LABELS[lang]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Previous Analyses History */}
          {analyses.length > 1 && (
            <div className="border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-700">
                Previous AI drafts ({analyses.length})
              </h3>
              <ul className="mt-2 divide-y divide-slate-100 text-xs">
                {analyses.map((item) => {
                  const selected = item.id === activeAnalysis.id;
                  return (
                    <li key={item.id} className="py-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectAnalysis(item)}
                        className={`flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-start transition-colors ${
                          selected
                            ? 'bg-teal-50 text-teal-950 font-medium'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <span className="wrap-anywhere">
                          {LANGUAGE_LABELS[item.reply_language]} ·{' '}
                          {INTENT_LABELS[item.intent]}
                          {item.requires_review ? ' · Needs review' : ''}
                        </span>
                        <time
                          dateTime={item.created_at}
                          className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0"
                        >
                          {new Date(item.created_at).toLocaleString('en-PK', {
                            timeZone: workspaceTimezone,
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </time>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
