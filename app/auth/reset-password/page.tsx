import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Reset Password',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const isExpired = params.error === 'expired';
  let hasSession = false;

  // Verify the user arrived via a valid password recovery link before rendering the form.
  if (
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    hasSession = Boolean(user);
  }

  if (!hasSession) {
    return (
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          {isExpired ? 'Reset link expired' : 'Reset link required'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {isExpired
            ? 'This password reset link is invalid or has expired. Please request a new reset link below.'
            : 'Open the password reset link from your email, or request a new one below.'}
        </p>
        <div className="mt-6">
          <Link
            href="/forgot-password"
            className="inline-flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            Request reset link
          </Link>
        </div>
      </div>
    );
  }

  return <ResetPasswordForm />;
}