import { redirect } from 'next/navigation';
import { ResetPasswordForm } from '@/components/auth/auth-forms';
import { isPublicEnvConfigured } from '@/lib/env';
import { getAuthenticatedUser } from '@/lib/supabase/server';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage() {
  if (!isPublicEnvConfigured()) {
    redirect('/login');
  }

  const { user } = await getAuthenticatedUser();
  if (!user) {
    redirect('/login?error=Open+the+reset+link+from+your+email+first.');
  }

  return (
    <div>
      <h1 className="text-xl font-bold tracking-tight text-slate-900">
        {enCopy.auth.resetTitle}
      </h1>
      <p className="mt-1.5 text-sm text-slate-600">
        Choose a strong password for your SmartLead AI account.
      </p>
      <div className="mt-6">
        <ResetPasswordForm />
      </div>
    </div>
  );
}
