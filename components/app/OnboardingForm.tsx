'use client';

import { useActionState, useState } from 'react';
import {
  createWorkspaceAction,
  type OnboardingActionState,
} from '@/app/app/onboarding/actions';
import {
  BUSINESS_TYPES,
  DEFAULT_LANGUAGES,
  slugifyWorkspaceName,
  TIMEZONES,
} from '@/lib/validation/workspace';

const initialState: OnboardingActionState = {};

export function OnboardingForm() {
  const [state, formAction, isPending] = useActionState(
    createWorkspaceAction,
    initialState
  );
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);

  function handleNameChange(value: string) {
    setName(value);
    if (!slugEdited) {
      setSlug(slugifyWorkspaceName(value));
    }
  }

  function handleSlugChange(value: string) {
    const cleaned = value.toLowerCase().replace(/[^a-z0-9-]/g, '');
    setSlug(cleaned);
    setSlugEdited(cleaned.length > 0);
  }

  return (
    <form action={formAction} className="space-y-5">
      {state.error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {state.error}
        </div>
      )}

      <div>
        <label
          htmlFor="name"
          className="block text-sm font-medium text-slate-800"
        >
          Business name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          minLength={2}
          maxLength={100}
          value={name}
          onChange={(e) => handleNameChange(e.target.value)}
          placeholder="Al-Noor Properties Lahore"
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        />
      </div>

      <div>
        <label
          htmlFor="slug"
          className="block text-sm font-medium text-slate-800"
        >
          Workspace slug
        </label>
        <input
          id="slug"
          name="slug"
          type="text"
          required
          minLength={2}
          maxLength={63}
          pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
          value={slug}
          onChange={(e) => handleSlugChange(e.target.value)}
          placeholder="al-noor-properties-lahore"
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        />
        <p className="mt-1.5 text-xs text-slate-500">
          Use lowercase letters, numbers, and hyphens only.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor="businessType"
            className="block text-sm font-medium text-slate-800"
          >
            Business type
          </label>
          <select
            id="businessType"
            name="businessType"
            defaultValue="real_estate"
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
          >
            {BUSINESS_TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="timezone"
            className="block text-sm font-medium text-slate-800"
          >
            Timezone
          </label>
          <select
            id="timezone"
            name="timezone"
            defaultValue="Asia/Karachi"
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
          >
            {TIMEZONES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label
          htmlFor="defaultLanguage"
          className="block text-sm font-medium text-slate-800"
        >
          Default reply language
        </label>
        <select
          id="defaultLanguage"
          name="defaultLanguage"
          defaultValue="en"
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        >
          {DEFAULT_LANGUAGES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <p className="mt-1.5 text-xs text-slate-500">
          AI reply drafts automatically match the lead&apos;s language when possible,
          falling back to this default.
        </p>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? 'Creating workspace...' : 'Create workspace'}
      </button>
    </form>
  );
}
