import Link from 'next/link';
import { requirePlatformAdminOrNotFound } from '@/lib/admin/auth';
import { listAdminAuditLogs, listAdminTenants } from '@/lib/admin/queries';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; tenantId?: string }>;
}) {
  await requirePlatformAdminOrNotFound();
  const params = await searchParams;
  const actionPrefix = params.action?.trim() || undefined;
  const tenantId =
    params.tenantId && /^[0-9a-f-]{36}$/i.test(params.tenantId) ? params.tenantId : undefined;

  const [logs, tenants] = await Promise.all([
    listAdminAuditLogs({ actionPrefix, tenantId, limit: 100 }),
    listAdminTenants(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Audit log viewer</h1>
        <p className="mt-1 text-sm text-slate-600">
          Immutable administrative, billing, and workspace lifecycle events (latest 100 entries).
        </p>
      </div>

      {/* Filters */}
      <form
        method="GET"
        className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 md:grid-cols-3 md:items-end"
      >
        <div>
          <label htmlFor="audit-action" className="mb-1 block text-xs font-medium text-slate-600">
            Action prefix
          </label>
          <input
            id="audit-action"
            name="action"
            type="text"
            defaultValue={actionPrefix ?? ''}
            placeholder="e.g. admin. or billing."
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
          />
        </div>

        <div>
          <label htmlFor="audit-tenant" className="mb-1 block text-xs font-medium text-slate-600">
            Workspace
          </label>
          <select
            id="audit-tenant"
            name="tenantId"
            defaultValue={tenantId ?? ''}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="">All workspaces</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Filter logs
          </button>
          {(actionPrefix || tenantId) && (
            <Link
              href="/admin/audit-logs"
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset
            </Link>
          )}
        </div>
      </form>

      {/* Audit Log Rows */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        {logs.length === 0 ? (
          <p className="text-sm text-slate-500">No audit log entries match your filters.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((entry) => (
              <article key={entry.id} className="py-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-200 rounded px-2 py-0.5">
                      {entry.action}
                    </span>
                    <span className="text-xs font-medium text-slate-700">
                      {entry.tenantName
                        ? `${entry.tenantName} (${entry.tenantSlug})`
                        : 'Platform-wide'}
                    </span>
                  </div>
                  <time
                    dateTime={entry.createdAt}
                    className="font-mono text-xs text-slate-500 tabular-nums"
                  >
                    {new Date(entry.createdAt).toLocaleString('en-PK', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </time>
                </div>

                <p className="text-xs text-slate-600 wrap-anywhere">
                  Actor: <span className="font-medium text-slate-800">{entry.actorDisplayName ?? entry.actorUserId ?? 'System'}</span> ·{' '}
                  Target: <span className="font-mono">{entry.targetType}:{entry.targetId}</span>
                </p>

                {Object.keys(entry.metadata).length > 0 && (
                  <pre className="overflow-x-auto rounded-lg bg-slate-50 border border-slate-100 p-2.5 font-mono text-[11px] text-slate-700">
                    {JSON.stringify(entry.metadata, null, 2)}
                  </pre>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
