import type { Metadata } from 'next';
import { LoginForm } from '@/components/auth/LoginForm';
import { getSafeRedirectPath } from '@/lib/validation/auth';

export const metadata: Metadata = {
  title: 'Login',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; registered?: string }>;
}) {
  const params = await searchParams;
  const safeNext = params.next
    ? getSafeRedirectPath(params.next, '/app')
    : undefined;

  const initialError =
    params.error === 'auth_callback_failed'
      ? 'That sign-in or reset link is invalid or has expired. Please try again.'
      : undefined;

  const initialMessage =
    params.registered === '1'
      ? 'Account created successfully. Please sign in.'
      : undefined;

  return (
    <LoginForm
      nextPath={safeNext}
      initialError={initialError}
      initialMessage={initialMessage}
    />
  );
}