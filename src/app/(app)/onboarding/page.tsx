import { redirect } from 'next/navigation';
import { signOutAction } from '@/actions/auth';
import { OnboardingForm } from '@/components/onboarding/onboarding-form';
import { enCopy } from '@/lib/i18n/en';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    redirect('/login');
  }

  if (context.workspace) {
    redirect('/dashboard');
  }

  if (context.suspendedWorkspace) {
    redirect('/suspended');
  }

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 safe-bottom-pad">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="border-b border-slate-200 bg-white safe-top-bar pb-2 sm:pb-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 sm:px-6">
          <span className="inline-flex min-h-11 items-center text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            {enCopy.brandName}
          </span>
          <form action={signOutAction}>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-10 focus:outline-none">
        <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
          <p className="text-xs font-medium text-slate-500 wrap-anywhere">
            Step 1 of 1 · Signed in as {context.email ?? context.displayName}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {enCopy.onboarding.title}
          </h1>
          <p className="mt-2 text-base sm:text-sm leading-relaxed text-slate-600">
            {enCopy.onboarding.subtitle}
          </p>

          <div className="mt-6">
            <OnboardingForm defaultEmail={context.email} />
          </div>
        </div>
      </main>
    </div>
  );
}
