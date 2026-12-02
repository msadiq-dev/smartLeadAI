'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CalendarClock, XCircle } from 'lucide-react';
import {
  cancelLeadRemindersAction,
  scheduleManualReminderAction,
} from '@/actions/sending';
import { isLeadEligibleForReminders } from '@/lib/reminders/rules';
import type { AutomationJobRecord, LeadStatus } from '@/types/database';

export function LeadReminderCard({
  leadId,
  leadStatus,
  isArchived,
  isEmailSuppressed,
  pendingReminder,
  workspaceTimezone,
}: {
  leadId: string;
  leadStatus: LeadStatus;
  isArchived: boolean;
  isEmailSuppressed: boolean;
  pendingReminder: AutomationJobRecord | null;
  workspaceTimezone: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [nowMs] = useState(() => Date.now());
  const [customDateTime, setCustomDateTime] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const eligibility = isLeadEligibleForReminders({
    status: leadStatus,
    archivedAt: isArchived ? 'archived' : null,
    isEmailSuppressed,
  });

  const isOverdue = pendingReminder
    ? new Date(pendingReminder.run_after).getTime() <= nowMs
    : false;

  function schedule(mode: 'tomorrow_10am' | 'in_3_days' | 'custom') {
    setFeedback(null);
    let customIso: string | undefined;
    if (mode === 'custom') {
      if (!customDateTime) {
        setFeedback({ type: 'error', text: 'Select a date and time first.' });
        return;
      }
      const parsed = new Date(customDateTime);
      if (Number.isNaN(parsed.getTime())) {
        setFeedback({ type: 'error', text: 'Enter a valid date and time.' });
        return;
      }
      customIso = parsed.toISOString();
    }

    startTransition(async () => {
      const res = await scheduleManualReminderAction({
        leadId,
        mode,
        customIso,
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setCustomDateTime('');
      setFeedback({ type: 'ok', text: 'Follow-up reminder scheduled.' });
      router.refresh();
    });
  }

  function handleCancel() {
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelLeadRemindersAction({ leadId });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }
      setFeedback({ type: 'ok', text: 'Pending reminder cancelled.' });
      router.refresh();
    });
  }

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">In-app reminder</h2>
        </div>
        {pendingReminder && (
          <span
            className={`text-xs font-medium ${
              isOverdue ? 'text-amber-800' : 'text-teal-800'
            }`}
          >
            {isOverdue ? 'Overdue' : 'Scheduled'}
          </span>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`wrap-anywhere rounded-lg border px-3 py-2 text-xs ${
            feedback.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {pendingReminder ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">Next reminder</span>
            <time
              dateTime={pendingReminder.run_after}
              className="font-mono font-medium tabular-nums text-slate-900"
            >
              {new Date(pendingReminder.run_after).toLocaleString('en-PK', {
                timeZone: workspaceTimezone,
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </time>
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={handleCancel}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cancel reminder</span>
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          {leadStatus === 'follow_up_due'
            ? 'Follow-up is currently due. Log a contact or schedule the next reminder below.'
            : 'No pending reminder scheduled.'}
        </p>
      )}

      {!eligibility.eligible ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Reminders are disabled for this lead ({eligibility.ineligibleReason?.replace(/_/g, ' ')}).
        </p>
      ) : (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs font-medium text-slate-700">Remind me</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => schedule('tomorrow_10am')}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tomorrow 10:00</span>
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => schedule('in_3_days')}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <span>In 3 days</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="custom-reminder-dt" className="block text-xs font-medium text-slate-600">
              Custom reminder date and time
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                id="custom-reminder-dt"
                type="datetime-local"
                value={customDateTime}
                disabled={isPending}
                onChange={(e) => setCustomDateTime(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 sm:flex-1"
              />
              <button
                type="button"
                disabled={isPending || !customDateTime}
                onClick={() => schedule('custom')}
                className="min-h-11 w-full sm:w-auto rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Set custom
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
