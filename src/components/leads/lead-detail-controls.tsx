'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Eraser, Trash2 } from 'lucide-react';
import {
  addLeadNoteAction,
  archiveLeadAction,
  assignLeadAction,
  deleteLeadAction,
  updateLeadStatusAction,
} from '@/actions/leads';
import {
  ALLOWED_STATUS_TRANSITIONS,
  LEAD_STATUS_LABELS,
  type LeadStatus,
} from '@/lib/leads/lifecycle';
import type { TenantMemberOption, TenantRole } from '@/types/database';

export function LeadDetailControls({
  leadId,
  currentStatus,
  currentAssignedTo,
  isArchived,
  isErased = false,
  userRole,
  members,
}: {
  leadId: string;
  currentStatus: LeadStatus;
  currentAssignedTo: string | null;
  isArchived: boolean;
  isErased?: boolean;
  userRole: TenantRole;
  members: TenantMemberOption[];
}) {
  const router = useRouter();
  const [status, setStatus] = useState<LeadStatus>(currentStatus);
  const [assignedTo, setAssignedTo] = useState<string>(currentAssignedTo ?? '');
  const [noteType, setNoteType] = useState<'note' | 'call'>('note');
  const [noteBody, setNoteBody] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmEraseOpen, setConfirmEraseOpen] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const nextStatuses = ALLOWED_STATUS_TRANSITIONS[currentStatus];

  function handleStatusChange(newStatus: LeadStatus) {
    setFeedback(null);
    setStatus(newStatus);
    startTransition(async () => {
      const res = await updateLeadStatusAction({ leadId, status: newStatus });
      if (!res.ok) {
        setStatus(currentStatus);
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({ type: 'ok', text: `Status updated to ${LEAD_STATUS_LABELS[newStatus]}.` });
      router.refresh();
    });
  }

  function handleAssignChange(memberId: string) {
    setFeedback(null);
    setAssignedTo(memberId);
    startTransition(async () => {
      const res = await assignLeadAction({
        leadId,
        assignedTo: memberId === '' ? null : memberId,
      });
      if (!res.ok) {
        setAssignedTo(currentAssignedTo ?? '');
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({ type: 'ok', text: 'Assignee updated.' });
      router.refresh();
    });
  }

  function handleArchiveToggle() {
    setFeedback(null);
    startTransition(async () => {
      const res = await archiveLeadAction({ leadId, archive: !isArchived });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({
        type: 'ok',
        text: res.data.archived ? 'Lead archived.' : 'Lead restored.',
      });
      router.refresh();
    });
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const trimmed = noteBody.trim();
    const formattedBody =
      noteType === 'call' && trimmed ? `Phone call: ${trimmed}` : trimmed;
    startTransition(async () => {
      const res = await addLeadNoteAction({
        leadId,
        body: formattedBody,
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setNoteBody('');
      setFeedback({
        type: 'ok',
        text: noteType === 'call' ? 'Call log added.' : 'Note added.',
      });
      router.refresh();
    });
  }

  function handleHardDelete() {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteLeadAction({ leadId });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        setConfirmDeleteOpen(false);
        return;
      }
      router.push('/leads');
      router.refresh();
    });
  }

  async function handleErasePersonalData() {
    if (userRole !== 'owner' || isErased || erasing) return;
    setErasing(true);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/app/leads/${encodeURIComponent(leadId)}/erase`,
        {
          method: 'POST',
        }
      );
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
      };

      if (!response.ok || !payload.ok) {
        setFeedback({
          type: 'error',
          text: payload.error || 'Unable to erase lead personal data.',
        });
        setConfirmEraseOpen(false);
        return;
      }

      setConfirmEraseOpen(false);
      setFeedback({
        type: 'ok',
        text: 'Personal data erased and pending reminders cancelled.',
      });
      router.refresh();
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error while erasing personal data.',
      });
    } finally {
      setErasing(false);
    }
  }

  return (
    <div className="space-y-6">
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

      {/* Status & Assignment */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Lead controls</h2>

        <div>
          <label htmlFor="lead-status" className="block text-xs font-medium text-slate-600">
            Lifecycle status
          </label>
          <select
            id="lead-status"
            value={status}
            disabled={isPending || nextStatuses.length === 0}
            onChange={(e) => handleStatusChange(e.target.value as LeadStatus)}
            className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-100"
          >
            <option value={currentStatus}>{LEAD_STATUS_LABELS[currentStatus]}</option>
            {nextStatuses.map((next) => (
              <option key={next} value={next}>
                {LEAD_STATUS_LABELS[next]}
              </option>
            ))}
          </select>
          {nextStatuses.length === 0 && (
            <p className="mt-1 text-xs text-slate-500">
              Unsubscribed leads cannot be moved back to active follow-up.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="lead-assignee" className="block text-xs font-medium text-slate-600">
            Assigned to
          </label>
          <select
            id="lead-assignee"
            value={assignedTo}
            disabled={isPending}
            onChange={(e) => handleAssignChange(e.target.value)}
            className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName} ({m.role})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={isPending}
            onClick={handleArchiveToggle}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {isArchived ? 'Restore lead' : 'Archive lead'}
          </button>

          {userRole === 'owner' && !confirmEraseOpen && !isErased && (
            <button
              type="button"
              disabled={isPending || erasing}
              onClick={() => {
                setConfirmDeleteOpen(false);
                setConfirmEraseOpen(true);
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950 hover:bg-amber-100"
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Erase personal data</span>
            </button>
          )}

          {userRole === 'owner' && !confirmDeleteOpen && (
            <button
              type="button"
              disabled={isPending || erasing}
              onClick={() => {
                setConfirmEraseOpen(false);
                setConfirmDeleteOpen(true);
              }}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete permanently</span>
            </button>
          )}
        </div>

        {userRole === 'owner' && confirmEraseOpen && (
          <div
            role="dialog"
            aria-label="Confirm erase personal data"
            className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 space-y-3"
          >
            <p className="text-xs font-semibold text-amber-950">
              Erase all personal data for this lead?
            </p>
            <p className="text-xs text-amber-900">
              This permanently scrubs the contact&apos;s name, email, phone number, inquiry text,
              AI draft replies, and timeline note bodies while retaining anonymized audit records.
              This action cannot be undone.
            </p>
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
              <button
                type="button"
                disabled={erasing}
                onClick={handleErasePersonalData}
                className="min-h-11 rounded-lg bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
              >
                {erasing ? 'Erasing...' : 'Confirm erase personal data'}
              </button>
              <button
                type="button"
                disabled={erasing}
                onClick={() => setConfirmEraseOpen(false)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {userRole === 'owner' && confirmDeleteOpen && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 space-y-3">
            <p className="text-xs font-medium text-red-900">
              Permanently delete this lead and all associated notes/events? This cannot be undone.
            </p>
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={handleHardDelete}
                className="min-h-11 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {isPending ? 'Deleting...' : 'Confirm permanent delete'}
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirmDeleteOpen(false)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Add Note or Call Log */}
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-slate-900">Add note or call log</h2>
        <form onSubmit={handleAddNote} className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setNoteType('note')}
              className={`min-h-11 flex-1 sm:flex-none rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                noteType === 'note'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Internal note
            </button>
            <button
              type="button"
              onClick={() => setNoteType('call')}
              className={`min-h-11 flex-1 sm:flex-none rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                noteType === 'call'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Phone call log
            </button>
          </div>

          <div>
            <label htmlFor="lead-note-body" className="block text-xs font-medium text-slate-600">
              Note details
            </label>
            <textarea
              id="lead-note-body"
              rows={3}
              required
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder={
                noteType === 'call'
                  ? 'Summarise the call outcome and buyer budget...'
                  : 'Add an internal note for your team...'
              }
              className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="min-h-11 w-full sm:w-auto rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {isPending ? 'Saving...' : noteType === 'call' ? 'Log call' : 'Save note'}
          </button>
        </form>
      </section>
    </div>
  );
}
