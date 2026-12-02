import { SignUpForm } from '@/components/auth/auth-forms';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

export default function SignUpPage() {
  return (
    <div>
      <h1 className="text-xl font-bold tracking-tight text-slate-900">
        {enCopy.auth.signUpTitle}
      </h1>
      <p className="mt-1.5 text-sm text-slate-600">
        Register as a workspace owner. You&apos;ll verify your email before setting up your agency.
      </p>
      <div className="mt-6">
        <SignUpForm />
      </div>
    </div>
  );
}
