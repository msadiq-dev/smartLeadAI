import { AlertTriangle } from 'lucide-react';
import { signOutAction } from '@/actions/auth';
import { enCopy } from '@/lib/i18n/en';

export function AccountSuspendedView({
  workspaceName,
  userEmail,
  supportEmail,
  role,
}: {
  workspaceName: string;
  userEmail: string | null;
  supportEmail: string | null;
  role: 'owner' | 'admin' | 'staff';
}) {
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

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center justify-center px-3 py-6 sm:px-6 sm:py-10 focus:outline-none"
      >
        <div className="w-full max-w-xl rounded-xl border border-amber-200 bg-white p-4 sm:p-8 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                Workspace unavailable
              </p>
              <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Account suspended
              </h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-700 wrap-anywhere">
            The workspace <strong>{workspaceName}</strong> is currently suspended, so dashboard
            access, lead workflows, and hosted inquiry forms are paused.
          </p>

          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 space-y-1.5 wrap-anywhere">
            {userEmail && (
              <p>
                Signed in as <span className="font-medium text-slate-900">{userEmail}</span> (role:{' '}
                <span className="font-medium text-slate-900 capitalize">{role}</span>)
              </p>
            )}
            <p>
              {role === 'owner'
                ? 'Please contact platform support to review billing or account status and restore access.'
                : 'Please contact your workspace owner or platform support to restore access.'}
            </p>
            {supportEmail && (
              <p>
                Workspace contact:{' '}
                <a
                  href={`mailto:${supportEmail}`}
                  className="inline-flex min-h-11 items-center font-medium text-teal-800 underline underline-offset-2"
                >
                  {supportEmail}
                </a>
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            <form action={signOutAction} className="w-full sm:w-auto">
              <button
                type="submit"
                className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
