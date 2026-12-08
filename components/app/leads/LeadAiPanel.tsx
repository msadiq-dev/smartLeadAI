'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import {
  logCopiedReplyAction,
  reanalyzeLeadAction,
  recordWhatsAppClickAction,
  regenerateLeadReplyAction,
} from '@/app/app/leads/[id]/actions';
import { useToast } from '@/components/ui/ToastProvider';
import type { AiLanguage } from '@/lib/ai/schema';
import {
  formatInTenantTimezone,
  getLanguageLabel,
  getPriorityBadgeClass,
  getPriorityLabel,
} from '@/lib/leads/constants';
import {
  buildWhatsAppUrl,
  extractWhatsAppDigits,
  isFailedAiAnalysis,
} from '@/lib/leads/whatsapp';

export interface LeadAiAnalysisRow {
  id: string;
  summary: string;
  intent: string;
  priority: string;
  suggested_reply: string;
  confidence: number;
  requires_review: boolean;
  detected_language: string;
  reply_language: string;
  model: string;
  prompt_version: string;
  created_at: string;
}

interface LeadAiPanelProps {
  leadId: string;
  leadPhone: string | null;
  timezone: string;
  analysis: LeadAiAnalysisRow | null;
  missingInformation: string[];
  onDraftChange?: (draft: string, replyLanguage: AiLanguage) => void;
}

const LANGUAGE_SWITCH_OPTIONS: Array<{ value: AiLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'ur', label: 'Urdu' },
  { value: 'roman_ur', label: 'Roman Urdu' },
];

function normalizeReplyLanguage(raw: string | null | undefined): AiLanguage {
  if (raw === 'ur') return 'ur';
  if (raw === 'roman_ur' || raw === 'roman_urdu') return 'roman_ur';
  return 'en';
}

function formatIntentLabel(intent: string): string {
  const cleaned = intent.trim().replace(/_/g, ' ');
  if (!cleaned) return 'General inquiry';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function LeadAiPanel({
  leadId,
  leadPhone,
  timezone,
  analysis,
  missingInformation,
  onDraftChange,
}: LeadAiPanelProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [isRegenerating, startRegenerateTransition] = useTransition();
  const [isReanalyzing, startReanalyzeTransition] = useTransition();
  const [isLoggingAction, setIsLoggingAction] = useState(false);

  const [baseDraft, setBaseDraft] = useState(analysis?.suggested_reply ?? '');
  const [draft, setDraft] = useState(analysis?.suggested_reply ?? '');
  const [replyLanguage, setReplyLanguage] = useState<AiLanguage>(
    normalizeReplyLanguage(analysis?.reply_language)
  );
  const [requiresReview, setRequiresReview] = useState<boolean>(
    analysis?.requires_review ?? false
  );
  const [copiedRecently, setCopiedRecently] = useState(false);
  const [quotaBanner, setQuotaBanner] = useState<string | null>(null);
  const [pendingLanguageSwitch, setPendingLanguageSwitch] =
    useState<AiLanguage | null>(null);

  useEffect(() => {
    const nextDraft = analysis?.suggested_reply ?? '';
    const nextLang = normalizeReplyLanguage(analysis?.reply_language);
    setBaseDraft(nextDraft);
    setDraft(nextDraft);
    setReplyLanguage(nextLang);
    setRequiresReview(analysis?.requires_review ?? false);
    onDraftChange?.(nextDraft, nextLang);
  }, [
    analysis?.id,
    analysis?.suggested_reply,
    analysis?.reply_language,
    analysis?.requires_review,
    onDraftChange,
  ]);

  const analysisFailed = isFailedAiAnalysis(analysis);
  const hasPhone = Boolean(extractWhatsAppDigits(leadPhone));
  const whatsappUrl = buildWhatsAppUrl(leadPhone, draft);
  const confidencePercent = analysis
    ? Math.max(0, Math.min(100, Math.round(analysis.confidence * 100)))
    : 0;

  const confidenceBarColor =
    confidencePercent >= 75
      ? 'bg-emerald-700'
      : confidencePercent >= 50
        ? 'bg-amber-600'
        : 'bg-red-600';

  function executeRegenerate(targetLanguage: AiLanguage) {
    startRegenerateTransition(async () => {
      const result = await regenerateLeadReplyAction({
        leadId,
        replyLanguage: targetLanguage,
      });

      if (!result.ok || result.suggestedReply === undefined) {
        if (result.reason === 'quota_exceeded') {
          setQuotaBanner(result.message);
        }
        showToast(result.message, 'error');
        return;
      }
      setQuotaBanner(null);

      const nextLang = result.replyLanguage ?? targetLanguage;
      setBaseDraft(result.suggestedReply);
      setDraft(result.suggestedReply);
      setReplyLanguage(nextLang);
      onDraftChange?.(result.suggestedReply, nextLang);
      if (typeof result.requiresReview === 'boolean') {
        setRequiresReview(result.requiresReview);
      }
      showToast(result.message, 'success');
      router.refresh();
    });
  }

  function handleLanguageClick(targetLanguage: AiLanguage) {
    if (isRegenerating || isReanalyzing) return;

    const hasUserEdits = draft !== baseDraft;
    if (hasUserEdits) {
      setPendingLanguageSwitch(targetLanguage);
      return;
    }

    executeRegenerate(targetLanguage);
  }

  function handleConfirmLanguageSwitch() {
    if (!pendingLanguageSwitch) return;
    const chosen = pendingLanguageSwitch;
    setPendingLanguageSwitch(null);
    executeRegenerate(chosen);
  }

  function handleAnalyzeAgain() {
    if (isReanalyzing || isRegenerating) return;
    startReanalyzeTransition(async () => {
      const result = await reanalyzeLeadAction({ leadId });
      if (!result.ok) {
        if (result.reason === 'quota_exceeded') {
          setQuotaBanner(result.message);
        }
        showToast(result.message, 'error');
      } else {
        setQuotaBanner(null);
        showToast(result.message, 'success');
      }
      router.refresh();
    });
  }

  async function handleCopyReply() {
    const trimmed = draft.trim();
    if (!trimmed) {
      showToast('Please write or generate a reply before copying.', 'error');
      return;
    }

    try {
      await navigator.clipboard.writeText(draft);
    } catch {
      showToast('Could not access clipboard. Please copy the text manually.', 'error');
      return;
    }

    setCopiedRecently(true);
    setTimeout(() => setCopiedRecently(false), 2000);

    setIsLoggingAction(true);
    try {
      const result = await logCopiedReplyAction({ leadId, body: draft });
      if (!result.ok) {
        showToast(result.message, 'error');
      } else {
        showToast(result.message, 'success');
        router.refresh();
      }
    } finally {
      setIsLoggingAction(false);
    }
  }

  function handleWhatsAppClick() {
    if (!hasPhone) return;
    // Allow the anchor target="_blank" navigation to open WhatsApp immediately, then log click & status transition.
    setIsLoggingAction(true);
    void recordWhatsAppClickAction({ leadId, body: draft })
      .then((result) => {
        if (!result.ok) {
          showToast(result.message, 'error');
        } else {
          showToast(result.message, 'success');
          router.refresh();
        }
      })
      .finally(() => {
        setIsLoggingAction(false);
      });
  }

  return (
    <div
      aria-labelledby="ai-qualification-heading"
      className="rounded-xl border border-slate-200 bg-white p-5 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="ai-qualification-heading"
                className="text-sm font-semibold text-slate-900"
              >
                AI Qualification &amp; Draft Reply
              </h2>
              {analysis && (
                <span
                  className={clsx(
                    'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                    getPriorityBadgeClass(analysis.priority)
                  )}
                >
                  {getPriorityLabel(analysis.priority)} priority
                </span>
              )}
            </div>

            {analysis ? (
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span>
                  Detected: {getLanguageLabel(analysis.detected_language)}
                </span>
                <span aria-hidden="true">·</span>
                <span>Intent: {formatIntentLabel(analysis.intent)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatInTenantTimezone(analysis.created_at, timezone)}
                </span>
              </p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                No AI analysis has been completed for this lead yet.
              </p>
            )}
          </div>
        </div>

        {(!analysis || analysisFailed) && (
          <button
            type="button"
            onClick={handleAnalyzeAgain}
            disabled={isReanalyzing || isRegenerating}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60"
          >
            {isReanalyzing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isReanalyzing ? 'Analyzing…' : 'Analyze again'}</span>
          </button>
        )}
      </div>

      {quotaBanner && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          <span>{quotaBanner}</span>
          <Link
            href="/app/usage"
            className="text-xs font-semibold text-red-900 underline underline-offset-2 hover:text-red-950 whitespace-nowrap"
          >
            View Usage &amp; Plan
          </Link>
        </div>
      )}

      {!analysis ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <p>
            Run AI qualification to summarize this inquiry, detect the
            prospect&apos;s language, and prepare a grounded reply draft using
            your approved Knowledge Base facts. Running an analysis uses 1 AI
            call from your monthly quota.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {requiresReview && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Needs human review</p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-800">
                  Verify all facts, pricing, or sensitive details before sending
                  a response to this lead.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-medium text-slate-500">Summary</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-800">
                {analysis.summary}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">Confidence</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {confidencePercent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="AI analysis confidence"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={confidencePercent}
                className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className={clsx(
                    'h-full rounded-full transition-all duration-200',
                    confidenceBarColor
                  )}
                  style={{ width: `${confidencePercent}%` }}
                />
              </div>
            </div>

            {missingInformation.length > 0 && (
              <div>
                <h3 className="text-xs font-medium text-slate-500">
                  Missing information to confirm
                </h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {missingInformation.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label
                htmlFor="ai-draft-reply"
                className="text-sm font-semibold text-slate-900"
              >
                Draft reply
              </label>

              <div
                role="group"
                aria-label="Draft reply language"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
              >
                {LANGUAGE_SWITCH_OPTIONS.map((option) => {
                  const isActive = replyLanguage === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => handleLanguageClick(option.value)}
                      disabled={isRegenerating || isReanalyzing}
                      aria-pressed={isActive}
                      className={clsx(
                        'min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-60',
                        isActive
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {isRegenerating && (
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Generating reply in {getLanguageLabel(replyLanguage)}…</span>
              </p>
            )}

            <textarea
              id="ai-draft-reply"
              rows={5}
              value={draft}
              onChange={(e) => {
                const next = e.target.value;
                setDraft(next);
                onDraftChange?.(next, replyLanguage);
              }}
              dir={replyLanguage === 'ur' ? 'rtl' : 'ltr'}
              lang={replyLanguage === 'ur' ? 'ur' : undefined}
              placeholder="Write or regenerate a polite reply for this lead..."
              className={clsx(
                'block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700',
                replyLanguage === 'ur'
                  ? 'font-urdu text-base'
                  : 'text-sm leading-relaxed'
              )}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="tabular-nums">
                {draft.length.toLocaleString()} characters
                {draft !== baseDraft ? ' · Edited' : ''}
              </span>
              <span>Review carefully before sending. Never auto-sent.</span>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {hasPhone && whatsappUrl ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleWhatsAppClick}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Open in WhatsApp</span>
                </a>
              ) : (
                <span
                  title="This lead has no phone number on file."
                  className="group relative inline-flex"
                >
                  <button
                    type="button"
                    disabled
                    aria-describedby="whatsapp-no-phone-tip"
                    className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-4 py-2 text-sm font-medium text-slate-400 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Open in WhatsApp</span>
                  </button>
                  <span
                    id="whatsapp-no-phone-tip"
                    role="tooltip"
                    className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-sm group-hover:block group-focus-within:block"
                  >
                    No phone number on file for this lead
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={handleCopyReply}
                disabled={isLoggingAction || !draft.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {copiedRecently ? (
                  <Check
                    className="h-4 w-4 text-emerald-700"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{copiedRecently ? 'Copied' : 'Copy reply'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingLanguageSwitch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-switch-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <h3
              id="confirm-switch-title"
              className="text-base font-semibold text-slate-900"
            >
              Replace your edited draft?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              You have made edits to the current reply. Switching to{' '}
              <span className="font-medium text-slate-900">
                {getLanguageLabel(pendingLanguageSwitch)}
              </span>{' '}
              will generate a new AI draft and replace the text in the editor.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingLanguageSwitch(null)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={handleConfirmLanguageSwitch}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                Replace draft
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
