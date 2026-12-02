'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateFollowupSettingsAction } from '@/actions/settings';

export function FollowupSettingsForm({
  isOwner,
  initialFollowupEnabled,
  initialDelayHours,
  initialMaxFollowups,
}: {
  isOwner: boolean;
  initialFollowupEnabled: boolean;
  initialDelayHours: number;
  initialMaxFollowups: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [followupEnabled, setFollowupEnabled] = useState(initialFollowupEnabled);
  const [delayHours, setDelayHours] = useState(initialDelayHours);
  const [maxFollowups, setMaxFollowups] = useState(initialMaxFollowups);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || isPending) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await updateFollowupSettingsAction({
        followupEnabled,
        delayHours,
        maxFollowups,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setFollowupEnabled(res.data.followupEnabled);
      setDelayHours(res.data.delayHours);
      setMaxFollowups(res.data.maxFollowups);
      setFeedback({ type: 'ok', text: 'Follow-up settings saved.' });
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSave}
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5"
    >
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-base font-semibold text-slate-900">Follow-up reminder cadence</h2>
        <p className="mt-1 text-xs text-slate-500">
          {isOwner
            ? 'Control automatic in-app follow-up reminders when a lead is contacted and awaiting response.'
            : 'Read-only view. Only the workspace owner can update follow-up cadence rules.'}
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

      <label className="flex min-h-11 items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 cursor-pointer">
        <input
          type="checkbox"
          checked={followupEnabled}
          disabled={!isOwner || isPending}
          onChange={(e) => setFollowupEnabled(e.target.checked)}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
        />
        <span>
          <span className="block text-sm font-medium text-slate-900">
            Enable follow-up reminders
          </span>
          <span className="block text-xs text-slate-500">
            Schedules follow-up reminders automatically after a lead is marked contacted and
            cancels pending reminders when the lead converts, replies, or unsubscribes.
          </span>
        </span>
      </label>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
          <label
            htmlFor="followup-delay-hours"
            className="block text-sm font-medium text-slate-900"
          >
            Delay between follow-ups (hours)
          </label>
          <input
            id="followup-delay-hours"
            type="number"
            inputMode="numeric"
            min={1}
            max={720}
            step={1}
            required
            disabled={!isOwner || isPending || !followupEnabled}
            value={delayHours}
            onChange={(e) => setDelayHours(Number(e.target.value) || 48)}
            className="mt-1.5 block w-full sm:w-40 min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
          />
          <p className="mt-1.5 text-xs text-slate-500">Allowed range: 1 to 720 hours (30 days).</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
          <label
            htmlFor="followup-max-count"
            className="block text-sm font-medium text-slate-900"
          >
            Maximum follow-ups per lead
          </label>
          <input
            id="followup-max-count"
            type="number"
            inputMode="numeric"
            min={0}
            max={5}
            step={1}
            required
            disabled={!isOwner || isPending || !followupEnabled}
            value={maxFollowups}
            onChange={(e) => setMaxFollowups(Math.max(0, Number(e.target.value) || 0))}
            className="mt-1.5 block w-full sm:w-40 min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
          />
          <p className="mt-1.5 text-xs text-slate-500">Allowed range: 0 to 5 reminders.</p>
        </div>
      </div>

      {isOwner && (
        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isPending}
            className="min-h-11 w-full sm:w-auto rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {isPending ? 'Saving...' : 'Save follow-up settings'}
          </button>
        </div>
      )}
    </form>
  );
}
