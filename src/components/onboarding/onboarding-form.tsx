'use client';

import { useState, useTransition } from 'react';
import { createWorkspaceAction } from '@/actions/onboarding';
import {
  COMMON_TIMEZONES,
  type CreateWorkspaceInput,
} from '@/lib/validation/workspace';
import { enCopy } from '@/lib/i18n/en';

const BUSINESS_TYPE_LABELS: Array<{ value: CreateWorkspaceInput['businessType']; label: string }> = [
  { value: 'real_estate', label: 'Real Estate Agency / Brokerage' },
  { value: 'property_developer', label: 'Property Developer / Builder' },
  { value: 'rental_agency', label: 'Rental & Property Management' },
  { value: 'service_business', label: 'Local Service Business' },
  { value: 'other', label: 'Other' },
];

export function OnboardingForm({ defaultEmail }: { defaultEmail?: string | null }) {
  const [name, setName] = useState('');
  const [businessType, setBusinessType] =
    useState<CreateWorkspaceInput['businessType']>('real_estate');
  const [timezone, setTimezone] = useState('Asia/Karachi');
  const [supportEmail, setSupportEmail] = useState(defaultEmail ?? '');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    startTransition(async () => {
      const result = await createWorkspaceAction({
        name,
        businessType,
        timezone,
        supportEmail,
      });

      if (result && !result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="ws-name" className="block text-sm font-medium text-slate-700">
          Agency or business name
        </label>
        <input
          id="ws-name"
          type="text"
          enterKeyHint="next"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g., Crescent Estate & Builders"
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
        {fieldErrors.name && (
          <p className="mt-1 text-xs text-red-700">{fieldErrors.name}</p>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label htmlFor="ws-type" className="block text-sm font-medium text-slate-700">
            Business type
          </label>
          <select
            id="ws-type"
            value={businessType}
            onChange={(e) =>
              setBusinessType(e.target.value as CreateWorkspaceInput['businessType'])
            }
            className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          >
            {BUSINESS_TYPE_LABELS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="ws-timezone" className="block text-sm font-medium text-slate-700">
            Timezone
          </label>
          <select
            id="ws-timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          >
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="ws-support-email" className="block text-sm font-medium text-slate-700">
          Support / reply-to email (optional)
        </label>
        <input
          id="ws-support-email"
          type="email"
          inputMode="email"
          enterKeyHint="done"
          autoComplete="email"
          value={supportEmail}
          onChange={(e) => setSupportEmail(e.target.value)}
          placeholder="sales@agency.pk"
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
        {fieldErrors.supportEmail && (
          <p className="mt-1 text-xs text-red-700">{fieldErrors.supportEmail}</p>
        )}
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full min-h-11 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        {isPending ? 'Creating workspace...' : enCopy.onboarding.submit}
      </button>
    </form>
  );
}
