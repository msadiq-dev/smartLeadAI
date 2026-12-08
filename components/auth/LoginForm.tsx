'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { signInAction, type AuthActionState } from '@/app/(auth)/actions';

const initialState: AuthActionState = {};

interface LoginFormProps {
  nextPath?: string;
  initialError?: string;
  initialMessage?: string;
}

export function LoginForm({
  nextPath,
  initialError,
  initialMessage,
}: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    initialState
  );

  const errorMessage = state.error || initialError;

  return (
    <div>
      <h1 className="text-xl font-semibold text-slate-900">Sign in</h1>
      <p className="mt-1 text-sm text-slate-600">
        Access your SmartLead AI workspace.
      </p>

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {!errorMessage && initialMessage && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          {initialMessage}
        </div>
      )}

      <form action={formAction} className="mt-6 space-y-4">
        {nextPath ? <input type="hidden" name="next" value={nextPath} /> : null}

        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-slate-700"
          >
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="ahmed@agency.pk"
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="password"
              className="block text-sm font-medium text-slate-700"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="rounded text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="min-h-[44px] w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600">
        New to SmartLead AI?{' '}
        <Link
          href="/signup"
          className="font-medium text-slate-900 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}