'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Download, Trash2 } from 'lucide-react';
import { deleteWorkspaceAction } from '@/actions/workspace';
import type { TenantRole } from '@/types/database';

export function WorkspaceDangerZone({
  role,
  slug,
  csvExportAllowed = true,
}: {
  role: TenantRole;
  slug: string;
  csvExportAllowed?: boolean;
}) {
  const router = useRouter();
  const [confirmationSlug, setConfirmationSlug] = useState('');
  const [error, setError] = useState('');
  const [isPending, startTransition] = useTransition();

  if (role !== 'owner') {
    return (
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Data export &amp; deletion</h2>
        <p className="text-sm text-slate-600">
          Only the workspace owner can export all leads as CSV or delete this workspace.
        </p>
      </section>
    );
  }

  function handleDeleteWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    startTransition(async () => {
      const res = await deleteWorkspaceAction({ confirmationSlug });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.push('/');
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Export workspace data</h2>
            <p className="mt-1 text-sm text-slate-600">
              Download all leads visible in your workspace as a formula-safe CSV file (rate-limited to 5 exports every 10 minutes).
            </p>
          </div>
          {csvExportAllowed ? (
            <a
              href="/api/app/leads/export.csv"
              className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export leads (CSV)
            </a>
          ) : (
            <Link
              href={`/app/${encodeURIComponent(slug)}/billing`}
              className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              Upgrade for CSV export
            </Link>
          )}
        </div>
      </section>

      <section className="min-w-0 rounded-xl border border-red-200 bg-white p-4 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-red-900">Delete workspace</h2>
          <p className="mt-1 text-sm text-slate-600">
            Permanently deletes this workspace and cascades removal of all leads, activity events,
            AI drafts, reminders, CSV import history, knowledge items, public forms, and usage
            counters. This action cannot be undone.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="wrap-anywhere rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleDeleteWorkspace} className="space-y-3 max-w-md">
          <div>
            <label
              htmlFor="delete-workspace-slug"
              className="block text-sm font-medium text-slate-700"
            >
              Type <span className="wrap-anywhere font-mono font-semibold text-slate-900">{slug}</span> to confirm
            </label>
            <input
              id="delete-workspace-slug"
              type="text"
              value={confirmationSlug}
              onChange={(e) => setConfirmationSlug(e.target.value)}
              placeholder={slug}
              autoComplete="off"
              className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20"
            />
          </div>
          <button
            type="submit"
            disabled={isPending || confirmationSlug.trim() !== slug}
            className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 transition-colors"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {isPending ? 'Deleting workspace...' : 'Permanently delete workspace'}
          </button>
        </form>
      </section>
    </div>
  );
}
