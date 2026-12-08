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

export default async function ResetPasswordPage() {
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
          Reset link required
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Open the password reset link from your email, or request a new one
          below.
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
