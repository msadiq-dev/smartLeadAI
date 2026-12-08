'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  forgotPasswordSchema,
  getSafeRedirectPath,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from '@/lib/validation/auth';

export interface AuthActionState {
  error?: string;
  message?: string;
}

// Resolve canonical base URL for email confirmation and password reset links.
async function getSiteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }

  const headerList = await headers();
  const rawHost = (
    headerList.get('x-forwarded-host') ||
    headerList.get('host') ||
    ''
  )
    .split(',')[0]
    ?.trim();
  const rawProto = headerList.get('x-forwarded-proto')?.split(',')[0]?.trim();

  if (rawHost && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(rawHost)) {
    const isLocal =
      rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
    const proto =
      rawProto === 'http' || rawProto === 'https'
        ? rawProto
        : isLocal
          ? 'http'
          : 'https';
    return `${proto}://${rawHost}`;
  }

  return 'http://localhost:3000';
}

// Route signed-in users to the dashboard if they have a workspace, or setup if not.
async function getPostAuthRedirectPath(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string
): Promise<string> {
  const { data: membership } = await supabase
    .from('tenant_members')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();

  return membership ? '/app' : '/app/onboarding';
}

export async function signUpAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse({
    displayName: formData.get('displayName'),
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please check your details.' };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        display_name: parsed.data.displayName,
      },
    },
  });

  if (error) {
    console.error('[auth:signup] Supabase sign-up failed', {
      code: error.code ?? null,
      status: error.status ?? null,
      message: error.message,
    });

    if (
      error.code === 'user_already_exists' ||
      /already registered|already exists/i.test(error.message)
    ) {
      return { error: 'Email already registered. Please sign in instead.' };
    }
    if (error.code === 'weak_password') {
      return { error: 'Password is too weak. Please choose at least 8 characters.' };
    }
    if (error.code === 'email_address_invalid') {
      return { error: 'Please enter a valid email address.' };
    }
    if (
      error.status === 429 ||
      error.code === 'over_request_rate_limit' ||
      error.code === 'over_email_send_rate_limit'
    ) {
      return { error: 'Too many signup attempts. Please wait a moment and try again.' };
    }
    return {
      error: 'Unable to create your account. Please check your details and try again.',
    };
  }

  // Supabase returns an empty identities array when signing up with an existing email.
  if (
    data.user &&
    Array.isArray(data.user.identities) &&
    data.user.identities.length === 0
  ) {
    return { error: 'Email already registered. Please sign in instead.' };
  }

  // Do not leave the user signed in after registration; require explicit login.
  if (data.session) {
    await supabase.auth.signOut();
  }

  redirect('/login?registered=1');
}

export async function signInAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = signInSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
    next: formData.get('next') ?? undefined,
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please enter your email and password.' };
  }

  const supabase = await createClient();
  const { data: authData, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !authData.user) {
    console.error('[auth:login] Supabase sign-in failed', {
      code: error?.code ?? null,
      status: error?.status ?? null,
      message: error?.message ?? 'No user returned',
    });

    if (error?.code === 'email_not_confirmed') {
      return {
        error: 'Please confirm your email address before signing in.',
      };
    }
    if (error?.status === 429 || error?.code === 'over_request_rate_limit') {
      return {
        error: 'Too many sign-in attempts. Please wait a moment and try again.',
      };
    }
    return {
      error: 'Invalid email or password.',
    };
  }

  const requestedNext = getSafeRedirectPath(parsed.data.next, '/app');
  if (requestedNext === '/app') {
    const destination = await getPostAuthRedirectPath(supabase, authData.user.id);
    redirect(destination);
  }

  redirect(requestedNext);
}

export async function forgotPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get('email'),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please enter a valid email address.' };
  }

  const supabase = await createClient();
  const siteUrl = await getSiteUrl();

  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    {
      redirectTo: `${siteUrl}/auth/callback?next=/reset-password`,
    }
  );

  if (error) {
    console.error('[auth:forgot-password] Reset email failed', {
      code: error.code ?? null,
      status: error.status ?? null,
      message: error.message,
    });

    if (
      error.status === 429 ||
      error.code === 'over_email_send_rate_limit' ||
      error.code === 'over_request_rate_limit' ||
      /rate limit/i.test(error.message)
    ) {
      return {
        error: 'Too many reset email requests. Please wait a minute and try again.',
      };
    }
  }

  // Always show a generic message so account existence cannot be enumerated.
  return {
    message:
      'If an account exists for that email address, we have sent a password reset link.',
  };
}

export async function resetPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Please check your new password.' };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    if (userError) {
      console.error('[auth:reset-password] Recovery session check failed', {
        code: userError.code ?? null,
        status: userError.status ?? null,
        message: userError.message,
      });
    }
    return {
      error: 'Your password reset link has expired. Please request a new reset link.',
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    console.error('[auth:reset-password] Password update failed', {
      code: error.code ?? null,
      status: error.status ?? null,
      message: error.message,
    });

    if (error.code === 'same_password') {
      return {
        error: 'Your new password must be different from your current password.',
      };
    }
    if (error.code === 'weak_password') {
      return { error: 'Password is too weak. Please choose a stronger password.' };
    }
    if (
      error.status === 401 ||
      error.status === 403 ||
      error.code === 'session_expired'
    ) {
      return {
        error: 'Your password reset link has expired. Please request a new reset link.',
      };
    }
    if (error.status === 429 || error.code === 'over_request_rate_limit') {
      return {
        error: 'Too many attempts. Please wait a moment and try again.',
      };
    }
    return { error: 'Unable to update password. Please try again.' };
  }

  // Sign out the recovery session so the user signs in explicitly with the new password.
  await supabase.auth.signOut();
  redirect('/login');
}

export async function signOutAction(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}