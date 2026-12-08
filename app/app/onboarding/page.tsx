import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SignOutButton } from '@/components/SignOutButton';
import { OnboardingForm } from '@/components/app/OnboardingForm';
import { createClient } from '@/lib/supabase/server';
import { getCurrentTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Create Workspace',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?next=/app/onboarding');
  }

  // If the user already belongs to an active workspace, send them straight to Overview.
  const membership = await getCurrentTenant();
  if (membership) {
    redirect('/app');
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-lg font-semibold tracking-tight text-slate-900">
            SmartLead AI
          </span>
          <SignOutButton />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-slate-900">
            Set up your workspace
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Create an isolated workspace for your agency or service team.
          </p>

          <div className="mt-6">
            <OnboardingForm />
          </div>
        </div>
      </div>
    </div>
  );
}
