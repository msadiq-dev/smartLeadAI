'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateWorkspaceAction } from '@/actions/workspace';
import {
  BUSINESS_TYPES,
  COMMON_TIMEZONES,
} from '@/lib/validation/workspace';
import type { BusinessType, TenantRole } from '@/types/database';

const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  real_estate: 'Real Estate Agency',
  property_developer: 'Property Developer',
  rental_agency: 'Rental Agency',
  service_business: 'Service Business',
  other: 'Other',
};

export function WorkspaceSettingsForm({
  role,
  initialName,
  slug,
  initialBusinessType,
  initialWebsite,
  initialTimezone,
  initialSupportEmail,
}: {
  role: TenantRole;
  initialName: string;
  slug: string;
  initialBusinessType: BusinessType;
  initialWebsite: string | null;
  initialTimezone: string;
  initialSupportEmail: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [name, setName] = useState(initialName);
  const [businessType, setBusinessType] = useState<BusinessType>(initialBusinessType);
  const [website, setWebsite] = useState(initialWebsite ?? '');
  const [timezone, setTimezone] = useState(initialTimezone);
  const [supportEmail, setSupportEmail] = useState(initialSupportEmail ?? '');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const canManage = role === 'owner' || role === 'admin';

  const timezoneOptions = COMMON_TIMEZONES.includes(
    timezone as (typeof COMMON_TIMEZONES)[number]
  )
    ? [...COMMON_TIMEZONES]
    : [timezone, ...COMMON_TIMEZONES];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await updateWorkspaceAction({
        name,
        businessType,
        website,
        timezone,
        supportEmail,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setFeedback({ type: 'ok', text: 'Workspace profile updated.' });
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">Workspace profile</h2>
          <p className="mt-1 text-xs text-slate-500">
            {canManage
              ? 'Update your agency name, website, timezone, and support email.'
              : 'Read-only for staff members. Only workspace owners or admins can edit these fields.'}
          </p>
        </div>
        <span className="wrap-anywhere font-mono text-xs text-slate-500">Slug: {slug}</span>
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

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label
            htmlFor="ws-name"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Agency / workspace name
          </label>
          <input
            id="ws-name"
            type="text"
            required
            disabled={!canManage || isPending}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>

        <div>
          <label
            htmlFor="ws-business-type"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Business type
          </label>
          <select
            id="ws-business-type"
            disabled={!canManage || isPending}
            value={businessType}
            onChange={(e) => setBusinessType(e.target.value as BusinessType)}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
          >
            {BUSINESS_TYPES.map((bt) => (
              <option key={bt} value={bt}>
                {BUSINESS_TYPE_LABELS[bt]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="ws-timezone"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Timezone
          </label>
          <select
            id="ws-timezone"
            disabled={!canManage || isPending}
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="ws-website"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Website URL (optional)
          </label>
          <input
            id="ws-website"
            type="url"
            inputMode="url"
            disabled={!canManage || isPending}
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://agency.pk"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="ws-support-email"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Support email (optional)
          </label>
          <input
            id="ws-support-email"
            type="email"
            inputMode="email"
            disabled={!canManage || isPending}
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
            placeholder="info@agency.pk"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 disabled:text-slate-600"
          />
        </div>
      </div>

      {canManage && (
        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isPending}
            className="min-h-11 w-full sm:w-auto rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {isPending ? 'Saving...' : 'Save workspace profile'}
          </button>
        </div>
      )}
    </form>
  );
}
