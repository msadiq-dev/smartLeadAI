'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { diagnoseSignUpUnavailableAction } from '@/actions/auth';
import {
  findForbiddenPublicEnvVars,
  findSecretValuesInPublicEnvVars,
  formatDevDiagnosticMessage,
  getMissingPublicEnvVars,
  getPublicEnv,
  inspectPublicEnvIssues,
  isProductionRuntime,
  isPublicEnvConfigured,
} from '@/lib/env';
import { sanitizeNextPath } from '@/lib/security/redirect';

export const SIGN_IN_UNAVAILABLE_MESSAGE =
  'Sign-in is temporarily unavailable. Please try again later.';
export const SIGN_UP_UNAVAILABLE_MESSAGE =
  'Sign-up is temporarily unavailable. Please try again later.';
export const AUTH_SERVICE_UNAVAILABLE_MESSAGE =
  'This service is temporarily unavailable. Please try again later.';

function isEnvConfigError(err: unknown): boolean {
  try {
    if (!isPublicEnvConfigured()) return true;
  } catch {
    return true;
  }
  if (!(err instanceof Error)) return false;
  return (
    err.message.includes('public environment variables') ||
    err.message.includes('NEXT_PUBLIC_')
  );
}

export async function submitSignInAttempt(params: {
  email: string;
  password: string;
  nextPath?: string;
  envConfigured?: boolean;
  createSupabaseClient?: typeof createClient;
}): Promise<{ ok: true; target: string } | { ok: false; error: string }> {
  const configured = params.envConfigured ?? isPublicEnvConfigured();
  if (!configured) {
    return { ok: false, error: SIGN_IN_UNAVAILABLE_MESSAGE };
  }

  try {
    const supabase = (params.createSupabaseClient ?? createClient)();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: params.email.trim(),
      password: params.password,
    });

    if (authError) {
      return { ok: false, error: authError.message };
    }

    return { ok: true, target: sanitizeNextPath(params.nextPath, '/dashboard') };
  } catch (err) {
    if (isEnvConfigError(err)) {
      return { ok: false, error: SIGN_IN_UNAVAILABLE_MESSAGE };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to sign in.',
    };
  }
}

export async function submitSignUpAttempt(params: {
  displayName: string;
  email: string;
  password: string;
  envConfigured?: boolean;
  isProd?: boolean;
  appUrl?: string;
  createSupabaseClient?: typeof createClient;
  reportDevDiagnostic?: (hint: {
    clientReasonCode: string;
    missingPublicVars: string[];
  }) => Promise<{ message: string } | null | undefined>;
}): Promise<{ ok: true; nextRoute: string } | { ok: false; error: string }> {
  if (params.password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters.' };
  }

  const isProd = params.isProd ?? isProductionRuntime();

  let configured = false;
  let forbiddenVarNames: string[] = [];
  let secretValueVarNames: string[] = [];
  if (params.envConfigured !== undefined) {
    configured = params.envConfigured;
  } else {
    try {
      configured = isPublicEnvConfigured();
    } catch {
      forbiddenVarNames = findForbiddenPublicEnvVars();
      secretValueVarNames = findSecretValuesInPublicEnvVars();
      configured = false;
    }
  }

  if (!configured) {
    if (isProd) {
      return { ok: false, error: SIGN_UP_UNAVAILABLE_MESSAGE };
    }

    let missingVars = forbiddenVarNames;
    let reasonCode = 'ENV_MISSING';
    if (forbiddenVarNames.length > 0) {
      reasonCode = 'FORBIDDEN_PUBLIC_ENV_KEY';
      missingVars = forbiddenVarNames;
    } else if (secretValueVarNames.length > 0) {
      reasonCode = 'SECRET_KEY_IN_PUBLIC_ENV';
      missingVars = secretValueVarNames;
    } else {
      try {
        const issues = inspectPublicEnvIssues();
        if (issues.missing.length > 0) {
          reasonCode = 'ENV_MISSING';
          missingVars = issues.missing;
        } else if (issues.invalidFormat.length > 0) {
          reasonCode = 'ENV_INVALID_FORMAT';
          missingVars = issues.invalidFormat;
        } else {
          reasonCode = 'ENV_CONFIG_ERROR';
          missingVars = [];
        }
      } catch {
        reasonCode = 'ENV_CONFIG_ERROR';
        missingVars = [];
      }
    }

    let devMessage = formatDevDiagnosticMessage(reasonCode, missingVars);
    if (params.reportDevDiagnostic) {
      try {
        const reported = await params.reportDevDiagnostic({
          clientReasonCode: reasonCode,
          missingPublicVars: missingVars,
        });
        if (reported?.message) {
          devMessage = reported.message;
        }
      } catch {
        // Keep local dev diagnostic message if server diagnostic call fails
      }
    }
    return { ok: false, error: devMessage };
  }

  try {
    const supabase = (params.createSupabaseClient ?? createClient)();
    const appUrl = params.appUrl ?? getPublicEnv().NEXT_PUBLIC_APP_URL;
    const { data, error: authError } = await supabase.auth.signUp({
      email: params.email.trim(),
      password: params.password,
      options: {
        data: {
          display_name: params.displayName.trim(),
        },
        emailRedirectTo: `${appUrl.replace(/\/$/, '')}/auth/callback?next=/onboarding`,
      },
    });

    if (authError) {
      return { ok: false, error: authError.message };
    }

    if (data.session) {
      return { ok: true, nextRoute: '/onboarding' };
    }

    return {
      ok: true,
      nextRoute: `/verify-email?email=${encodeURIComponent(params.email.trim())}`,
    };
  } catch (err) {
    const isBrowserSecretKeyErr =
      (err instanceof Error && err.message.includes('secret API key in the browser')) ||
      (err instanceof Error && err.message.startsWith('SECURITY:'));

    if (isEnvConfigError(err) || (!isProd && isBrowserSecretKeyErr)) {
      if (isProd) {
        return { ok: false, error: SIGN_UP_UNAVAILABLE_MESSAGE };
      }

      const detectedSecretVars = findSecretValuesInPublicEnvVars();
      let missingVars =
        detectedSecretVars.length > 0
          ? detectedSecretVars
          : isBrowserSecretKeyErr
            ? ['NEXT_PUBLIC_SUPABASE_ANON_KEY']
            : [];
      let reasonCode = isBrowserSecretKeyErr ? 'SECRET_KEY_IN_PUBLIC_ENV' : 'ENV_CONFIG_ERROR';

      if (!isBrowserSecretKeyErr) {
        try {
          const issues = inspectPublicEnvIssues();
          if (issues.missing.length > 0) {
            reasonCode = 'ENV_MISSING';
            missingVars = issues.missing;
          } else if (issues.invalidFormat.length > 0) {
            reasonCode = 'ENV_INVALID_FORMAT';
            missingVars = issues.invalidFormat;
          } else {
            missingVars = getMissingPublicEnvVars();
          }
        } catch {
          const forbidden = findForbiddenPublicEnvVars();
          const secretVars = findSecretValuesInPublicEnvVars();
          if (secretVars.length > 0) {
            reasonCode = 'SECRET_KEY_IN_PUBLIC_ENV';
            missingVars = secretVars;
          } else if (forbidden.length > 0) {
            reasonCode = 'FORBIDDEN_PUBLIC_ENV_KEY';
            missingVars = forbidden;
          }
        }
      }

      let devMessage = formatDevDiagnosticMessage(reasonCode, missingVars);

      if (params.reportDevDiagnostic) {
        try {
          const reported = await params.reportDevDiagnostic({
            clientReasonCode: reasonCode,
            missingPublicVars: missingVars,
          });
          if (reported?.message) {
            devMessage = reported.message;
          }
        } catch {
          // Keep local dev diagnostic message if server diagnostic call fails
        }
      }

      return { ok: false, error: devMessage };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to create account.',
    };
  }
}

export function SignInForm({
  initialError,
  nextPath,
}: {
  initialError?: string;
  nextPath?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError ?? '');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const result = await submitSignInAttempt({
      email,
      password,
      nextPath,
    });

    if (!result.ok) {
      setError(result.error);
      setSubmitting(false);
      return;
    }

    router.push(result.target);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="signin-email" className="block text-sm font-medium text-slate-700">
          Work email
        </label>
        <input
          id="signin-email"
          type="email"
          inputMode="email"
          enterKeyHint="next"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@agency.pk"
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="signin-password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <Link
            href="/forgot-password"
            className="inline-flex min-h-11 items-center text-xs font-medium text-teal-700 hover:text-teal-800"
          >
            Forgot password?
          </Link>
        </div>
        <input
          id="signin-password"
          type="password"
          enterKeyHint="done"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full min-h-11 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        {submitting ? 'Signing in...' : 'Sign in'}
      </button>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 wrap-anywhere"
        >
          {error}
        </div>
      )}

      <p className="pt-1 text-center text-sm text-slate-600">
        New to SmartLead AI?{' '}
        <Link href="/signup" className="inline-flex min-h-11 items-center font-medium text-teal-700 hover:text-teal-800">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignUpForm({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError ?? '');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const result = await submitSignUpAttempt({
      displayName,
      email,
      password,
      reportDevDiagnostic: isProductionRuntime()
        ? undefined
        : diagnoseSignUpUnavailableAction,
    });

    if (!result.ok) {
      setError(result.error);
      setSubmitting(false);
      return;
    }

    router.push(result.nextRoute);
    if (result.nextRoute === '/onboarding') {
      router.refresh();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="signup-name" className="block text-sm font-medium text-slate-700">
          Your name
        </label>
        <input
          id="signup-name"
          type="text"
          enterKeyHint="next"
          required
          minLength={2}
          autoComplete="name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Ahmed Khan"
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <div>
        <label htmlFor="signup-email" className="block text-sm font-medium text-slate-700">
          Work email
        </label>
        <input
          id="signup-email"
          type="email"
          inputMode="email"
          enterKeyHint="next"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="owner@agency.pk"
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <div>
        <label htmlFor="signup-password" className="block text-sm font-medium text-slate-700">
          Password (8+ characters)
        </label>
        <input
          id="signup-password"
          type="password"
          enterKeyHint="done"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full min-h-11 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        {submitting ? 'Creating account...' : 'Create account'}
      </button>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 wrap-anywhere"
        >
          {error}
        </div>
      )}

      <p className="pt-1 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-teal-700 hover:text-teal-800">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export function ResendVerificationForm({ defaultEmail }: { defaultEmail?: string }) {
  const [email, setEmail] = useState(defaultEmail ?? '');
  const [status, setStatus] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    if (!isPublicEnvConfigured()) {
      setStatus({ type: 'error', text: AUTH_SERVICE_UNAVAILABLE_MESSAGE });
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: `${NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/auth/callback?next=/onboarding`,
        },
      });

      if (error) {
        setStatus({ type: 'error', text: error.message });
      } else {
        setStatus({
          type: 'ok',
          text: 'Verification email sent. Check your inbox and spam folder.',
        });
      }
    } catch (err) {
      setStatus({
        type: 'error',
        text: isEnvConfigError(err)
          ? AUTH_SERVICE_UNAVAILABLE_MESSAGE
          : err instanceof Error
            ? err.message
            : 'Unable to resend verification email.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleResend} className="space-y-4">
      <div>
        <label htmlFor="verify-email-input" className="block text-sm font-medium text-slate-700">
          Email address
        </label>
        <input
          id="verify-email-input"
          type="email"
          inputMode="email"
          enterKeyHint="send"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="owner@agency.pk"
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors"
      >
        {submitting ? 'Sending...' : 'Resend verification email'}
      </button>

      {status && (
        <div
          role={status.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3.5 py-2.5 text-sm ${
            status.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {status.text}
        </div>
      )}
    </form>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    if (!isPublicEnvConfigured()) {
      setStatus({ type: 'error', text: AUTH_SERVICE_UNAVAILABLE_MESSAGE });
      return;
    }

    setSubmitting(true);

    try {
      const supabase = createClient();
      const { NEXT_PUBLIC_APP_URL } = getPublicEnv();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${NEXT_PUBLIC_APP_URL.replace(/\/$/, '')}/auth/callback?next=/reset-password`,
      });

      if (error) {
        setStatus({ type: 'error', text: error.message });
      } else {
        setStatus({
          type: 'ok',
          text: 'If an account matches that email, a password reset link has been sent.',
        });
      }
    } catch (err) {
      setStatus({
        type: 'error',
        text: isEnvConfigError(err)
          ? AUTH_SERVICE_UNAVAILABLE_MESSAGE
          : err instanceof Error
            ? err.message
            : 'Unable to request password reset.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-700">
          Work email
        </label>
        <input
          id="forgot-email"
          type="email"
          inputMode="email"
          enterKeyHint="send"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="owner@agency.pk"
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full min-h-11 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
      >
        {submitting ? 'Sending link...' : 'Send reset link'}
      </button>

      {status && (
        <div
          role={status.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3.5 py-2.5 text-sm wrap-anywhere ${
            status.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {status.text}
        </div>
      )}

      <p className="pt-1 text-center text-sm text-slate-600">
        Remembered your password?{' '}
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-teal-700 hover:text-teal-800">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);

    if (password.length < 8) {
      setStatus({ type: 'error', text: 'Password must be at least 8 characters.' });
      return;
    }

    if (password !== confirm) {
      setStatus({ type: 'error', text: 'Passwords do not match.' });
      return;
    }

    if (!isPublicEnvConfigured()) {
      setStatus({ type: 'error', text: AUTH_SERVICE_UNAVAILABLE_MESSAGE });
      return;
    }

    setSubmitting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        setStatus({ type: 'error', text: error.message });
        setSubmitting(false);
        return;
      }

      setStatus({ type: 'ok', text: 'Password updated. Redirecting to dashboard...' });
      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      setStatus({
        type: 'error',
        text: isEnvConfigError(err)
          ? AUTH_SERVICE_UNAVAILABLE_MESSAGE
          : err instanceof Error
            ? err.message
            : 'Unable to update password.',
      });
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="reset-password" className="block text-sm font-medium text-slate-700">
          New password (8+ characters)
        </label>
        <input
          id="reset-password"
          type="password"
          enterKeyHint="next"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <div>
        <label htmlFor="reset-confirm" className="block text-sm font-medium text-slate-700">
          Confirm new password
        </label>
        <input
          id="reset-confirm"
          type="password"
          enterKeyHint="done"
          required
          minLength={8}
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full min-h-11 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors"
      >
        {submitting ? 'Updating...' : 'Update password'}
      </button>

      {status && (
        <div
          role={status.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3.5 py-2.5 text-sm ${
            status.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {status.text}
        </div>
      )}
    </form>
  );
}
