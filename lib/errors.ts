// Maps Postgres and Supabase/PostgREST errors to short, safe user-facing messages
// so raw SQL details, stack traces, or internal IDs never reach the browser.

export type AppErrorCode =
  | 'rls_violation'
  | 'unique_violation'
  | 'quota_exceeded'
  | 'consent_required'
  | 'form_not_found'
  | 'rate_limited'
  | 'not_found'
  | 'validation_error'
  | 'unknown_error';

export interface MappedError {
  code: AppErrorCode;
  message: string;
}

interface SupabaseLikeError {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

function asSupabaseError(error: unknown): SupabaseLikeError {
  if (!error || typeof error !== 'object') {
    return { message: typeof error === 'string' ? error : '' };
  }
  const err = error as Record<string, unknown>;
  return {
    code: typeof err.code === 'string' ? err.code : null,
    message: typeof err.message === 'string' ? err.message : null,
    details: typeof err.details === 'string' ? err.details : null,
    hint: typeof err.hint === 'string' ? err.hint : null,
  };
}

export function mapDatabaseError(error: unknown): MappedError {
  const { code, message, details, hint } = asSupabaseError(error);
  const text = `${code ?? ''} ${message ?? ''} ${details ?? ''} ${hint ?? ''}`.toLowerCase();

  if (text.includes('quota_exceeded')) {
    return {
      code: 'quota_exceeded',
      message:
        'Your workspace has reached its monthly plan limit. Visit Usage & Plan to view your limits or request an upgrade.',
    };
  }

  if (text.includes('consent_required')) {
    return {
      code: 'consent_required',
      message: 'Customer consent is required before continuing.',
    };
  }

  if (text.includes('form_not_found')) {
    return {
      code: 'form_not_found',
      message: 'This lead form is unavailable or no longer active.',
    };
  }

  if (text.includes('rate_limited') || text.includes('rate_limit')) {
    return {
      code: 'rate_limited',
      message: 'Too many requests. Please wait a moment and try again.',
    };
  }

  // Postgres 42501 = insufficient_privilege, PostgREST PGRST301 = JWT/RLS permission failure.
  if (
    code === '42501' ||
    code === 'PGRST301' ||
    text.includes('row-level security') ||
    text.includes('permission denied')
  ) {
    return {
      code: 'rls_violation',
      message: 'You do not have permission to perform this action.',
    };
  }

  // Postgres 23505 = unique_violation.
  if (code === '23505' || text.includes('duplicate key value')) {
    return {
      code: 'unique_violation',
      message: 'This record already exists.',
    };
  }

  // Postgres 23503 = foreign_key_violation, 23514 = check_violation.
  if (code === '23503' || code === '23514') {
    return {
      code: 'validation_error',
      message: 'The submitted data could not be saved. Please check your input.',
    };
  }

  // PostgREST PGRST116 = expected a single row, got 0 or more than 1.
  if (code === 'PGRST116') {
    return {
      code: 'not_found',
      message: 'The requested record was not found.',
    };
  }

  return {
    code: 'unknown_error',
    message: 'Something went wrong. Please try again.',
  };
}

export function getSafeErrorMessage(error: unknown): string {
  return mapDatabaseError(error).message;
}
