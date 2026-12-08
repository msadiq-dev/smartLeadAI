'use client';

import { useEffect, useMemo, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  BookOpen,
  Check,
  Info,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  createKnowledgeItemAction,
  deleteKnowledgeItemAction,
  seedSampleKnowledgeAction,
  toggleKnowledgeApprovedAction,
  updateKnowledgeItemAction,
} from '@/app/app/knowledge/actions';
import { useToast } from '@/components/ui/ToastProvider';
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  KNOWLEDGE_LANGUAGE_OPTIONS,
  knowledgeItemSchema,
  type KnowledgeCategory,
  type KnowledgeLanguage,
} from '@/lib/validation/knowledge';

export interface KnowledgeItemRow {
  id: string;
  category: string;
  question: string;
  answer: string;
  language: string;
  approved: boolean;
  created_at: string;
}

interface KnowledgeBaseManagerProps {
  items: KnowledgeItemRow[];
  isOwner: boolean;
}

function getCategoryLabel(category: string): string {
  return (
    KNOWLEDGE_CATEGORY_OPTIONS.find((item) => item.value === category)?.label ??
    category
  );
}

function getLanguageLabel(language: string): string {
  return (
    KNOWLEDGE_LANGUAGE_OPTIONS.find((item) => item.value === language)?.label ??
    language
  );
}

export function KnowledgeBaseManager({
  items,
  isOwner,
}: KnowledgeBaseManagerProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [category, setCategory] = useState<KnowledgeCategory>('faq');
  const [language, setLanguage] = useState<KnowledgeLanguage>('en');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [approved, setApproved] = useState(true);

  useEffect(() => {
    if (!dialogOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isPending) {
        setDialogOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialogOpen, isPending]);

  const filteredItems = useMemo(() => {
    if (categoryFilter === 'all') return items;
    return items.filter((item) => item.category === categoryFilter);
  }, [items, categoryFilter]);

  const approvedCount = useMemo(
    () => items.filter((item) => item.approved).length,
    [items]
  );

  function openCreateDialog() {
    setEditingId(null);
    setCategory('faq');
    setLanguage('en');
    setQuestion('');
    setAnswer('');
    setApproved(true);
    setFormError(null);
    setDialogOpen(true);
  }

  function openEditDialog(item: KnowledgeItemRow) {
    setEditingId(item.id);
    setCategory(
      (KNOWLEDGE_CATEGORY_OPTIONS.find((c) => c.value === item.category)
        ?.value ?? 'faq') as KnowledgeCategory
    );
    setLanguage(
      (KNOWLEDGE_LANGUAGE_OPTIONS.find((l) => l.value === item.language)
        ?.value ?? 'en') as KnowledgeLanguage
    );
    setQuestion(item.question);
    setAnswer(item.answer);
    setApproved(item.approved);
    setFormError(null);
    setDialogOpen(true);
  }

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOwner || isPending) return;

    setFormError(null);
    const parsed = knowledgeItemSchema.safeParse({
      category,
      question,
      answer,
      language,
      approved,
    });

    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? 'Please check the item fields.'
      );
      return;
    }

    startTransition(async () => {
      const result = editingId
        ? await updateKnowledgeItemAction({
            id: editingId,
            ...parsed.data,
          })
        : await createKnowledgeItemAction(parsed.data);

      if (!result.ok) {
        setFormError(result.message);
        showToast(result.message, 'error');
        return;
      }

      showToast(result.message, 'success');
      setDialogOpen(false);
      router.refresh();
    });
  }

  function handleToggleApproved(item: KnowledgeItemRow) {
    if (!isOwner || isPending) return;
    startTransition(async () => {
      const result = await toggleKnowledgeApprovedAction({
        id: item.id,
        approved: !item.approved,
      });
      showToast(result.message, result.ok ? 'success' : 'error');
      if (result.ok) router.refresh();
    });
  }

  function handleDelete(id: string) {
    if (!isOwner || isPending) return;
    startTransition(async () => {
      const result = await deleteKnowledgeItemAction({ id });
      showToast(result.message, result.ok ? 'success' : 'error');
      setConfirmDeleteId(null);
      if (result.ok) router.refresh();
    });
  }

  function handleSeedExamples() {
    if (!isOwner || isPending) return;
    startTransition(async () => {
      const result = await seedSampleKnowledgeAction();
      showToast(result.message, result.ok ? 'success' : 'error');
      if (result.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {/* Grounding policy banner */}
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 text-sm text-emerald-950">
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
          aria-hidden="true"
        />
        <p>
          The AI may only use approved items. If a fact is not here, the AI will
          say your team will confirm.
        </p>
      </div>

      {/* Staff read-only banner */}
      {!isOwner && (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-700">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
            aria-hidden="true"
          />
          <p>
            Read-only access: only workspace owners can add, edit, approve, or
            delete knowledge base items.
          </p>
        </div>
      )}

      {/* Toolbar: filter + owner actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            <option value="all">All categories ({items.length})</option>
            {KNOWLEDGE_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-600 tabular-nums">
            {approvedCount} approved · {items.length - approvedCount} unapproved
          </span>
        </div>

        {isOwner && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isPending}
              onClick={handleSeedExamples}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Seed 6 sample FAQs</span>
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={openCreateDialog}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add item</span>
            </button>
          </div>
        )}
      </div>

      {/* Knowledge list */}
      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <BookOpen
            className="mx-auto h-8 w-8 text-slate-400"
            aria-hidden="true"
          />
          <h2 className="mt-3 text-base font-medium text-slate-900">
            {items.length === 0
              ? 'No knowledge base items yet'
              : 'No items in this category'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {items.length === 0
              ? 'Add approved facts about your areas, services, pricing policies, and hours so AI drafts stay accurate.'
              : 'Try selecting All categories or adding a new entry here.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredItems.map((item) => (
            <li
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {getCategoryLabel(item.category)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getLanguageLabel(item.language)}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={clsx(
                        'font-medium',
                        item.approved ? 'text-emerald-700' : 'text-amber-700'
                      )}
                    >
                      {item.approved ? 'Approved for AI' : 'Unapproved draft'}
                    </span>
                  </div>

                  <h2 className="text-base font-semibold text-slate-900">
                    {item.question}
                  </h2>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {item.answer}
                  </p>
                </div>

                {isOwner && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleToggleApproved(item)}
                      className={clsx(
                        'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600',
                        item.approved
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{item.approved ? 'Approved' : 'Approve'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => openEditDialog(item)}
                      aria-label={`Edit ${item.question}`}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>

                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleDelete(item.id)}
                          className="inline-flex min-h-[40px] items-center rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-red-700"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setConfirmDeleteId(null)}
                          className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label={`Delete ${item.question}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 whitespace-nowrap hover:border-red-200 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Owner Add/Edit dialog */}
      {isOwner && dialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="knowledge-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => {
              if (!isPending) setDialogOpen(false);
            }}
          />

          <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <h2
                id="knowledge-dialog-title"
                className="text-lg font-semibold text-slate-900"
              >
                {editingId ? 'Edit knowledge item' : 'Add knowledge item'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (!isPending) setDialogOpen(false);
                }}
                aria-label="Close dialog"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave} noValidate className="mt-5 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="kb-category"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Category
                  </label>
                  <select
                    id="kb-category"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as KnowledgeCategory)
                    }
                    className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {KNOWLEDGE_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="kb-language"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Language
                  </label>
                  <select
                    id="kb-language"
                    value={language}
                    onChange={(e) =>
                      setLanguage(e.target.value as KnowledgeLanguage)
                    }
                    className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {KNOWLEDGE_LANGUAGE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="kb-question"
                  className="block text-sm font-medium text-slate-800"
                >
                  Question or topic <span className="text-red-600">*</span>
                </label>
                <input
                  id="kb-question"
                  type="text"
                  required
                  maxLength={500}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g. Which societies do you cover in Lahore?"
                  className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div>
                <label
                  htmlFor="kb-answer"
                  className="block text-sm font-medium text-slate-800"
                >
                  Approved answer <span className="text-red-600">*</span>
                </label>
                <textarea
                  id="kb-answer"
                  rows={4}
                  required
                  maxLength={4000}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Write only verified facts your team stands behind..."
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <label
                htmlFor="kb-approved"
                className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-800"
              >
                <input
                  id="kb-approved"
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Approved for AI reply drafting</span>
              </label>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setDialogOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {isPending
                    ? 'Saving...'
                    : editingId
                      ? 'Save changes'
                      : 'Add item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
