import clsx from 'clsx';
import { signOutAction } from '@/app/(auth)/actions';

interface SignOutButtonProps {
  className?: string;
}

// Server Action form so sign-out works without client-side JavaScript.
export function SignOutButton({ className }: SignOutButtonProps) {
  return (
    <form action={signOutAction}>
      <button
        type="submit"
        className={clsx(
          'inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2',
          className
        )}
      >
        Sign out
      </button>
    </form>
  );
}
