import Link from 'next/link';
import { ResendVerificationForm } from '@/components/auth/auth-forms';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const params = await searchParams;

  return (
    <div>
      <h1 className="text-xl font-bold tracking-tight text-slate-900">
        {enCopy.auth.verifyTitle}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        We sent a verification link{params.email ? ` to ${params.email}` : ''}. Open the link in
        your inbox to confirm your email and continue to workspace setup.
      </p>
      <div className="mt-6">
        <ResendVerificationForm defaultEmail={params.email} />
      </div>
      <p className="mt-3 text-center text-sm text-slate-600">
        Already verified?{' '}
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-teal-700 hover:text-teal-800">
          Sign in
        </Link>
      </p>
    </div>
  );
}
