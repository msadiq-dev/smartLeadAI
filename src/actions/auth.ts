'use server';

import { redirect } from 'next/navigation';
import { formatDevDiagnosticMessage, isProductionRuntime } from '@/lib/env';
import { inspectSignupServerDiagnostics } from '@/lib/env.server';
import { logServerEvent } from '@/lib/observability/logger';
import { createClient } from '@/lib/supabase/server';

const ALLOWED_SIGNUP_REASON_CODES = new Set([
  'ENV_MISSING',
  'ENV_INVALID_FORMAT',
  'FORBIDDEN_PUBLIC_ENV_KEY',
  'SECRET_KEY_IN_PUBLIC_ENV',
  'ENV_CONFIG_ERROR',
  'UNEXPECTED_ERROR',
]);

const GENERIC_SIGNUP_UNAVAILABLE =
  'Sign-up is temporarily unavailable. Please try again later.';

export async function signOutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}

/**
 * Development-only server diagnostic for signup unavailability.
 * Never logs or returns secret values, API keys, or user emails — only reasonCode + env var NAMES.
 * No-ops completely in production.
 */
export async function diagnoseSignUpUnavailableAction(rawHint?: {
  clientReasonCode?: string;
  missingPublicVars?: string[];
}): Promise<{ reasonCode: string; varNames: string[]; message: string }> {
  if (isProductionRuntime()) {
    return {
      reasonCode: 'UNAVAILABLE',
      varNames: [],
      message: GENERIC_SIGNUP_UNAVAILABLE,
    };
  }

  const serverDiag = inspectSignupServerDiagnostics();
  const safeClientReason =
    rawHint?.clientReasonCode && ALLOWED_SIGNUP_REASON_CODES.has(rawHint.clientReasonCode)
      ? rawHint.clientReasonCode
      : 'ENV_CONFIG_ERROR';
  const safeClientVars = (rawHint?.missingPublicVars ?? []).filter((name) =>
    /^[A-Z][A-Z0-9_]{2,63}$/.test(name)
  );

  const reasonCode = serverDiag?.reasonCode ?? safeClientReason;
  const varNames =
    serverDiag && serverDiag.varNames.length > 0 ? serverDiag.varNames : safeClientVars;

  logServerEvent('warn', 'auth.signup.unavailable', {
    reasonCode,
    missingEnvVars: varNames,
  });

  return {
    reasonCode,
    varNames,
    message: formatDevDiagnosticMessage(reasonCode, varNames),
  };
}
