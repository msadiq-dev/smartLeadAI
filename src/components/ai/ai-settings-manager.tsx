'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import {
  deleteKnowledgeItemAction,
  toggleKnowledgeApprovalAction,
  updateAiSettingsAction,
  upsertKnowledgeItemAction,
} from '@/actions/ai';
import type {
  BusinessKnowledgeRecord,
  KnowledgeCategory,
} from '@/types/database';

const CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  faq: 'FAQ',
  service: 'Service',
  property_info: 'Property Info',
  policy: 'Policy',
};

export function AiSettingsManager({
  isOwner,
  initialSettings,
  initialKnowledge,
  approvedCount,
  approvedChars,
  exceedsPromptCap,
  aiUsage,
}: {
  isOwner: boolean;
  initialSettings: {
    aiEnabled: boolean;
    autoSendEnabled: boolean;
    notifyEmail: string;
    followupEnabled: boolean;
    delayHours: number;
  };
  initialKnowledge: BusinessKnowledgeRecord[];
  approvedCount: number;
  approvedChars: number;
  exceedsPromptCap: boolean;
  aiUsage: {
    aiCallsUsed: number;
    aiCallsLimit: number | null;
  };
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [aiEnabled, setAiEnabled] = useState(initialSettings.aiEnabled);
  const [notifyEmail, setNotifyEmail] = useState(initialSettings.notifyEmail);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [settingsErr, setSettingsErr] = useState('');

  // Knowledge form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<KnowledgeCategory>('property_info');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [approved, setApproved] = useState(true);
  const [kbErr, setKbErr] = useState('');
  const [kbMsg, setKbMsg] = useState('');

  function resetKnowledgeForm() {
    setEditingId(null);
    setCategory('property_info');
    setQuestion('');
    setAnswer('');
    setApproved(true);
    setKbErr('');
  }

  function startEditItem(item: BusinessKnowledgeRecord) {
    setEditingId(item.id);
    const cat = (
      item.category in CATEGORY_LABELS ? item.category : 'faq'
    ) as KnowledgeCategory;
    setCategory(cat);
    setQuestion(item.question);
    setAnswer(item.answer);
    setApproved(item.approved);
    setKbErr('');
    setKbMsg('');
  }

  function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettingsErr('');
    setSettingsMsg('');

    startTransition(async () => {
      const res = await updateAiSettingsAction({
        aiEnabled,
        notifyEmail,
      });
      if (!res.ok) {
        setSettingsErr(res.error);
        return;
      }
      setNotifyEmail(res.data.notifyEmail);
      setSettingsMsg('AI settings saved.');
      router.refresh();
    });
  }

  function handleSaveKnowledge(e: React.FormEvent) {
    e.preventDefault();
    setKbErr('');
    setKbMsg('');

    startTransition(async () => {
      const res = await upsertKnowledgeItemAction({
        ...(editingId ? { id: editingId } : {}),
        category,
        question,
        answer,
        approved,
      });

      if (!res.ok) {
        setKbErr(res.error);
        return;
      }

      setKbMsg(editingId ? 'Knowledge item updated.' : 'Knowledge item added.');
      resetKnowledgeForm();
      router.refresh();
    });
  }

  function handleToggleApproval(item: BusinessKnowledgeRecord) {
    setKbErr('');
    setKbMsg('');
    startTransition(async () => {
      const res = await toggleKnowledgeApprovalAction({
        id: item.id,
        approved: !item.approved,
      });
      if (!res.ok) {
        setKbErr(res.error);
        return;
      }
      router.refresh();
    });
  }

  function handleDeleteItem(id: string) {
    setKbErr('');
    setKbMsg('');
    startTransition(async () => {
      const res = await deleteKnowledgeItemAction({ id });
      if (!res.ok) {
        setKbErr(res.error);
        return;
      }
      if (editingId === id) resetKnowledgeForm();
      setKbMsg('Knowledge item deleted.');
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {!isOwner && (
        <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-700">
          Read-only view. Only the workspace owner can modify AI settings or manage business
          knowledge entries.
        </div>
      )}

      {/* AI Settings + Quota Summary */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              AI Qualification &amp; Draft Settings
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Configure automated inquiry qualification and brand tone guidelines.
            </p>
          </div>
          <p className="text-xs font-mono tabular-nums text-slate-600">
            Monthly AI usage: {aiUsage.aiCallsUsed} /{' '}
            {aiUsage.aiCallsLimit !== null ? aiUsage.aiCallsLimit : 'Unconfigured'} calls
          </p>
        </div>

        <form onSubmit={handleSaveSettings} className="mt-5 space-y-4">
          {settingsErr && (
            <div
              role="alert"
              className="wrap-anywhere rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {settingsErr}
            </div>
          )}
          {settingsMsg && (
            <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm text-teal-900">
              {settingsMsg}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex min-h-11 items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 cursor-pointer">
              <input
                type="checkbox"
                checked={aiEnabled}
                disabled={!isOwner || isPending}
                onChange={(e) => setAiEnabled(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>
                <span className="block text-sm font-medium text-slate-900">
                  Enable AI qualification &amp; reply drafting
                </span>
                <span className="block text-xs text-slate-500">
                  Automatically qualifies new hosted form leads and allows manual drafts.
                </span>
              </span>
            </label>

            <div className="flex min-h-11 flex-col justify-center rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <label
                htmlFor="ai-notify-email"
                className="block text-sm font-medium text-slate-900"
              >
                Notification email (optional)
              </label>
              <input
                id="ai-notify-email"
                type="email"
                inputMode="email"
                disabled={!isOwner || isPending}
                value={notifyEmail}
                onChange={(e) => setNotifyEmail(e.target.value)}
                placeholder="leads-review@agency.pk"
                className="mt-1.5 w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-600"
              />
              <p className="mt-1 text-xs text-slate-500">
                Receives alerts when high-priority or flagged inquiries need review.
              </p>
            </div>
          </div>

          {isOwner && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-1 sm:gap-3 text-xs text-slate-500">
                <Link
                  href="/settings/email"
                  className="inline-flex min-h-11 items-center font-medium text-teal-800 hover:underline"
                >
                  Manage sender &amp; auto-send in Email settings
                </Link>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <Link
                  href="/settings/followups"
                  className="inline-flex min-h-11 items-center font-medium text-teal-800 hover:underline"
                >
                  Configure reminder cadence in Follow-ups
                </Link>
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {isPending ? 'Saving...' : 'Save AI settings'}
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Review Rules Explanation */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              How AI human-review rules protect your workspace
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Every AI-generated draft runs through deterministic server checks before it can be
              trusted. Any draft matching these conditions is marked{' '}
              <span className="font-semibold text-slate-800">Requires human review</span>:
            </p>
          </div>
        </div>
        <ul className="grid gap-2.5 md:grid-cols-2 text-xs text-slate-700 pt-1">
          <li className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <span className="font-semibold text-slate-900">Ungrounded numbers or prices:</span>{' '}
            Claims mentioning prices, percentages, dates, or phone numbers absent from your
            approved knowledge are replaced with a safe holding reply.
          </li>
          <li className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <span className="font-semibold text-slate-900">Low confidence or unclear text:</span>{' '}
            Drafts with confidence under 70% or unrecognized language are held for manual checking.
          </li>
          <li className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <span className="font-semibold text-slate-900">Sensitive or legal topics:</span>{' '}
            Inquiries mentioning refunds, disputes, legal/police matters, fraud, or financial/tax
            advice automatically flag human review.
          </li>
          <li className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
            <span className="font-semibold text-slate-900">Prompt injection &amp; complaints:</span>{' '}
            Attempts to override pricing instructions, spam, or complaints never bypass review.
          </li>
        </ul>
      </section>

      {/* Approved Knowledge Prompt Budget */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Approved Business Knowledge Base
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Only <strong>Approved</strong> entries are sent to the AI model so drafts stay
              grounded in verified facts.
            </p>
          </div>
          <div className="text-start sm:text-end font-mono text-xs tabular-nums text-slate-600">
            <p>{approvedCount} / 50 approved items</p>
            <p>{approvedChars.toLocaleString()} / 12,000 characters</p>
          </div>
        </div>

        {exceedsPromptCap && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">Approved knowledge limit exceeded</p>
              <p className="mt-0.5 text-xs">
                At most 50 approved items and 12,000 total characters are sent to the model.
                Unapprove or shorten older entries so critical facts are never truncated.
              </p>
            </div>
          </div>
        )}

        {kbErr && (
          <div
            role="alert"
            className="wrap-anywhere rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {kbErr}
          </div>
        )}
        {kbMsg && (
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-sm text-teal-900">
            {kbMsg}
          </div>
        )}

        {/* Owner Add/Edit Form */}
        {isOwner && (
          <form
            onSubmit={handleSaveKnowledge}
            className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingId ? 'Edit knowledge entry' : 'Add knowledge entry'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetKnowledgeForm}
                  className="inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-900"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="kb-category" className="block text-xs font-medium text-slate-700">
                  Category
                </label>
                <select
                  id="kb-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                  className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
                >
                  <option value="property_info">Property Info</option>
                  <option value="faq">FAQ</option>
                  <option value="service">Service</option>
                  <option value="policy">Policy</option>
                </select>
              </div>

              <div className="flex items-end">
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={approved}
                    onChange={(e) => setApproved(e.target.checked)}
                    className="h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                  />
                  <span>Approved for AI use</span>
                </label>
              </div>
            </div>

            <div>
              <label htmlFor="kb-question" className="block text-xs font-medium text-slate-700">
                Question / Topic <span className="text-red-600">*</span>
              </label>
              <input
                id="kb-question"
                type="text"
                required
                minLength={2}
                maxLength={300}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. Office timings & viewing appointments in DHA Lahore"
                className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="kb-answer" className="block text-xs font-medium text-slate-700">
                Verified Answer / Fact <span className="text-red-600">*</span>
              </label>
              <textarea
                id="kb-answer"
                rows={3}
                required
                minLength={2}
                maxLength={2000}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="e.g. Site visits are scheduled Mon–Sat from 10 AM to 6 PM. Commission is 1% on resale transactions."
                className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{editingId ? 'Update entry' : 'Add entry'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Knowledge Items List (plain-text rendering only) */}
        {initialKnowledge.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-6 sm:p-8 text-center">
            <p className="text-sm font-medium text-slate-700">No knowledge entries yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Add verified agency FAQs, office hours, and active project details so AI drafts do
              not have to defer every question.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {initialKnowledge.map((item) => (
              <li key={item.id} className="py-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-800">
                      {CATEGORY_LABELS[item.category as KnowledgeCategory] ?? item.category}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={
                        item.approved ? 'font-medium text-teal-800' : 'text-slate-500'
                      }
                    >
                      {item.approved ? 'Approved' : 'Draft / Unapproved'}
                    </span>
                  </div>

                  {isOwner && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleApproval(item)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{item.approved ? 'Unapprove' : 'Approve'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => startEditItem(item)}
                        className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Delete ${item.question}`}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <p className="wrap-anywhere text-sm font-semibold text-slate-900">
                  {item.question}
                </p>
                <p className="whitespace-pre-wrap wrap-anywhere text-sm text-slate-700">
                  {item.answer}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
