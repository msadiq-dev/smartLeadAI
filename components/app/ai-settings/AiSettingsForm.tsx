'use client';

import { useEffect, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { AlertTriangle, Lock } from 'lucide-react';
import { updateAutomationSettingsAction } from '@/app/app/ai-settings/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { automationSettingsSchema } from '@/lib/validation/knowledge';

export interface AutomationSettingsValues {
  ai_enabled: boolean;
  auto_send_enabled: boolean;
  followup_enabled: boolean;
  delay_hours: number;
}

interface AiSettingsFormProps {
  initialSettings: AutomationSettingsValues;
  isOwner: boolean;
}

function ToggleSwitch({
  id,
  checked,
  disabled,
  label,
  onToggle,
}: {
  id: string;
  checked: boolean;
  disabled: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={clsx(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2',
        checked
          ? 'border-emerald-700 bg-emerald-700'
          : 'border-slate-300 bg-slate-200',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
      )}
    >
      <span
        className={clsx(
          'inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-6' : 'translate-x-1'
        )}
      />
    </button>
  );
}

export function AiSettingsForm({
  initialSettings,
  isOwner,
}: AiSettingsFormProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [aiEnabled, setAiEnabled] = useState(initialSettings.ai_enabled);
  const [autoSendEnabled, setAutoSendEnabled] = useState(
    initialSettings.auto_send_enabled
  );
  const [autoSendConfirmed, setAutoSendConfirmed] = useState(
    initialSettings.auto_send_enabled
  );
  const [followupEnabled, setFollowupEnabled] = useState(
    initialSettings.followup_enabled
  );
  const [delayHours, setDelayHours] = useState(
    String(initialSettings.delay_hours)
  );
  const [confirmAutoSendOpen, setConfirmAutoSendOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmAutoSendOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setConfirmAutoSendOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmAutoSendOpen]);

  function handleAutoSendToggleClick() {
    if (!isOwner || isPending) return;
    if (autoSendEnabled) {
      setAutoSendEnabled(false);
      return;
    }
    setConfirmAutoSendOpen(true);
  }

  function handleConfirmEnableAutoSend() {
    setAutoSendEnabled(true);
    setAutoSendConfirmed(true);
    setConfirmAutoSendOpen(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOwner || isPending) return;

    setErrorMessage(null);
    const parsed = automationSettingsSchema.safeParse({
      ai_enabled: aiEnabled,
      auto_send_enabled: autoSendEnabled,
      auto_send_confirmed: autoSendConfirmed,
      followup_enabled: followupEnabled,
      delay_hours: delayHours,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? 'Please check your settings.'
      );
      return;
    }

    startTransition(async () => {
      const result = await updateAutomationSettingsAction(parsed.data);
      if (!result.ok) {
        setErrorMessage(result.message);
        showToast(result.message, 'error');
        return;
      }

      showToast(result.message, 'success');
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {!isOwner && (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm text-slate-700">
          <Lock
            className="mt-0.5 h-4 w-4 shrink-0 text-slate-500"
            aria-hidden="true"
          />
          <p>
            Read-only access: only workspace owners can modify AI and automation
            settings.
          </p>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        noValidate
        className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white"
      >
        {errorMessage && (
          <div className="p-5">
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {errorMessage}
            </div>
          </div>
        )}

        {/* AI suggestions toggle */}
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6">
          <div className="space-y-1">
            <label
              htmlFor="toggle-ai-enabled"
              className="block text-sm font-semibold text-slate-900"
            >
              AI qualification and draft replies
            </label>
            <p className="text-sm text-slate-600">
              Automatically summarize new inquiries, detect language (English,
              Urdu, or Roman Urdu), and draft a suggested reply using only
              approved Knowledge Base items.
            </p>
          </div>
          <ToggleSwitch
            id="toggle-ai-enabled"
            checked={aiEnabled}
            disabled={!isOwner || isPending}
            label="Toggle AI qualification and draft replies"
            onToggle={() => setAiEnabled((prev) => !prev)}
          />
        </div>

        {/* Auto-send toggle with explicit red warning */}
        <div className="flex items-start justify-between gap-4 p-5 sm:p-6">
          <div className="space-y-2">
            <label
              htmlFor="toggle-auto-send"
              className="block text-sm font-semibold text-slate-900"
            >
              Auto-send email replies (without human approval)
            </label>
            <p className="text-sm text-slate-600">
              Off by default so a human team member always reviews every draft
              before sending.
            </p>
            <p className="text-sm font-medium text-red-700">
              Warning: Enabling auto-send allows AI-drafted emails to be sent
              automatically without human review. Only enable this if your
              approved Knowledge Base is complete and verified.
            </p>
          </div>
          <ToggleSwitch
            id="toggle-auto-send"
            checked={autoSendEnabled}
            disabled={!isOwner || isPending}
            label="Toggle auto-send email replies"
            onToggle={handleAutoSendToggleClick}
          />
        </div>

        {/* Follow-up reminders toggle + delay hours */}
        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <label
                htmlFor="toggle-followup"
                className="block text-sm font-semibold text-slate-900"
              >
                Follow-up reminders
              </label>
              <p className="text-sm text-slate-600">
                Schedule reminder tasks when an eligible lead has not been
                replied to, closed, or unsubscribed.
              </p>
            </div>
            <ToggleSwitch
              id="toggle-followup"
              checked={followupEnabled}
              disabled={!isOwner || isPending}
              label="Toggle follow-up reminders"
              onToggle={() => setFollowupEnabled((prev) => !prev)}
            />
          </div>

          <div className="max-w-xs">
            <label
              htmlFor="followup-delay-hours"
              className="block text-sm font-medium text-slate-800"
            >
              Follow-up delay (hours)
            </label>
            <input
              id="followup-delay-hours"
              type="number"
              min={1}
              max={720}
              disabled={!isOwner || isPending}
              value={delayHours}
              onChange={(e) => setDelayHours(e.target.value)}
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:bg-slate-50 disabled:text-slate-500"
            />
            <p className="mt-1 text-xs text-slate-500">
              Between 1 and 720 hours after lead creation (default 24 hours).
            </p>
          </div>
        </div>

        {isOwner && (
          <div className="flex justify-end bg-slate-50/60 px-5 py-4 sm:px-6">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPending ? 'Saving...' : 'Save settings'}
            </button>
          </div>
        )}
      </form>

      {/* Auto-send confirmation modal */}
      {isOwner && confirmAutoSendOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-autosend-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setConfirmAutoSendOpen(false)}
          />

          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h2
                  id="confirm-autosend-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Enable auto-send without human review?
                </h2>
                <p className="text-sm leading-relaxed text-slate-600">
                  When auto-send is turned on, eligible leads may receive
                  AI-generated email replies automatically before your team
                  reviews them. Are you sure you want to enable auto-send?
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmAutoSendOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                Keep off
              </button>
              <button
                type="button"
                onClick={handleConfirmEnableAutoSend}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
              >
                Yes, enable auto-send
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
