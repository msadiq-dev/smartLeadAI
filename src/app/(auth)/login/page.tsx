import { SignInForm } from '@/components/auth/auth-forms';
import { isPublicEnvConfigured } from '@/lib/env';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const envReady = isPublicEnvConfigured();
  const initialError =
    params.error && envReady
      ? params.error
      : params.error &&
          !params.error.toLowerCase().includes('supabase') &&
          !params.error.startsWith('Setup needed:') &&
          !params.error.includes('temporarily unavailable')
        ? params.error
        : undefined;

  return (
    <div>
      <h1 className="text-xl font-bold tracking-tight text-slate-900">
        {enCopy.auth.signInTitle}
      </h1>
      <p className="mt-1.5 text-sm text-slate-600">
        Enter your credentials to access your agency leads and reply drafts.
      </p>
      <div className="mt-6">
        <SignInForm initialError={initialError} nextPath={params.next} />
      </div>
    </div>
  );
}
