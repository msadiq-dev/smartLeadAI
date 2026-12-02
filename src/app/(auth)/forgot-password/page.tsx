import { ForgotPasswordForm } from '@/components/auth/auth-forms';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

export default function ForgotPasswordPage() {
  return (
    <div>
      <h1 className="text-xl font-bold tracking-tight text-slate-900">
        {enCopy.auth.forgotTitle}
      </h1>
      <p className="mt-1.5 text-sm text-slate-600">
        We&apos;ll send a recovery link to your registered email address.
      </p>
      <div className="mt-6">
        <ForgotPasswordForm />
      </div>
    </div>
  );
}
