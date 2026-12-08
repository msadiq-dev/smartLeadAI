'use client';

import { useActionState, useEffect, useRef } from 'react';
import {
  addLeadNoteAction,
  type LeadActionResult,
} from '@/app/app/leads/[id]/actions';
import { useToast } from '@/components/ui/ToastProvider';

export function LeadNoteForm({ leadId }: { leadId: string }) {
  const { showToast } = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const lastToastRef = useRef<number | undefined>(undefined);

  const [state, formAction, isPending] = useActionState<
    LeadActionResult | null,
    FormData
  >(addLeadNoteAction, null);

  useEffect(() => {
    if (!state) return;
    if (state.ok && state.timestamp !== lastToastRef.current) {
      lastToastRef.current = state.timestamp;
      formRef.current?.reset();
      showToast(state.message, 'success');
    } else if (!state.ok) {
      showToast(state.message, 'error');
    }
  }, [state, showToast]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className="rounded-xl border border-slate-200 bg-white p-5"
    >
      <input type="hidden" name="leadId" value={leadId} />
      <label
        htmlFor="lead-note"
        className="block text-sm font-semibold text-slate-900"
      >
        Add internal note
      </label>
      <textarea
        id="lead-note"
        name="note"
        rows={3}
        required
        maxLength={2000}
        placeholder="Log a call summary, budget details, or follow-up reminder..."
        className="mt-2.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
      />
      <div className="mt-3 flex justify-end">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-[44px] rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? 'Saving note...' : 'Save note'}
        </button>
      </div>
    </form>
  );
}
