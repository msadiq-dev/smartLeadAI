import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { listTenantActivityFeed } from '@/lib/reminders/queries';

export const dynamic = 'force-dynamic';

const ACTIVITY_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All activity' },
  { value: 'note', label: 'Lead notes' },
  { value: 'log', label: 'Automation logs' },
  { value: 'email', label: 'Emails' },
];

const VALID_TYPES = new Set<string>(ACTIVITY_TYPE_OPTIONS.map((o) => o.value));

function buildActivityQuery(params: {
  type?: string;
  from?: string;
  to?: string;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (params.type && params.type !== 'all') sp.set('type', params.type);
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  if (params.page && params.page > 1) sp.set('page', String(params.page));
  const qs = sp.toString();
  return qs ? `/activity?${qs}` : '/activity';
}

function formatEventMetadata(metadata: Record<string, unknown>): string | null {
  const parts: string[] = [];
  if (typeof metadata.channel === 'string' && metadata.channel) {
    parts.push(`Channel: ${metadata.channel}`);
  }
  if (typeof metadata.edited_from_ai === 'boolean') {
    parts.push(metadata.edited_from_ai ? 'Edited from AI draft' : 'Used AI draft');
  }
  if (typeof metadata.reason === 'string' && metadata.reason) {
    parts.push(`Reason: ${metadata.reason.replace(/_/g, ' ')}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const sp = await searchParams;
  const rawType = typeof sp.type === 'string' ? sp.type : 'all';
  const typeFilter = VALID_TYPES.has(rawType) ? rawType : 'all';
  const fromDate = typeof sp.from === 'string' ? sp.from.trim() : '';
  const toDate = typeof sp.to === 'string' ? sp.to.trim() : '';
  const parsedPage = typeof sp.page === 'string' ? Number.parseInt(sp.page, 10) : 1;
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const feed = await listTenantActivityFeed({
    tenantId: context.workspace.tenantId,
    page,
    pageSize: 25,
    type: typeFilter,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
  });

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Activity log</h1>
          <p className="mt-1 text-sm text-slate-600">
            Paginated timeline of lead events, reply helper clicks, AI runs, and reminder changes for{' '}
            {context.workspace.name}.
          </p>
        </div>

        {/* Filters */}
        <form
          method="get"
          action="/activity"
          className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-end gap-3"
        >
          <div className="w-full sm:w-auto sm:min-w-44 sm:flex-1">
            <label
              htmlFor="activity-type"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Event type
            </label>
            <select
              id="activity-type"
              name="type"
              defaultValue={typeFilter}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
            >
              {ACTIVITY_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-auto">
            <label
              htmlFor="activity-from"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              From date
            </label>
            <input
              id="activity-from"
              name="from"
              type="date"
              defaultValue={fromDate}
              className="w-full sm:w-auto min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
            />
          </div>

          <div className="w-full sm:w-auto">
            <label
              htmlFor="activity-to"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              To date
            </label>
            <input
              id="activity-to"
              name="to"
              type="date"
              defaultValue={toDate}
              className="w-full sm:w-auto min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
            />
          </div>

          <div className="flex w-full sm:w-auto items-center gap-2">
            <button
              type="submit"
              className="min-h-11 flex-1 sm:flex-none rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Apply
            </button>
            {(typeFilter !== 'all' || fromDate || toDate) && (
              <Link
                href="/activity"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset
              </Link>
            )}
          </div>
        </form>

        {/* Feed */}
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 sm:px-5 py-3 text-xs text-slate-500">
            <span>
              Showing {feed.items.length} of {feed.totalCount} events
            </span>
            <span className="font-mono tabular-nums">
              Page {feed.page} of {feed.totalPages}
            </span>
          </div>

          {feed.items.length === 0 ? (
            <div className="p-6 sm:p-8 text-center">
              <p className="text-sm font-medium text-slate-700">No activity matching these filters</p>
              <p className="mt-1 text-xs text-slate-500">
                Adjust the date range or event type, or interact with a lead to generate events.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {feed.items.map((item) => {
                const metaLine = formatEventMetadata(item.metadata);
                return (
                  <li key={item.id} className="px-4 sm:px-5 py-4 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                        <span className="font-semibold text-slate-900 capitalize">
                          {item.action.replace(/[._]/g, ' ')}
                        </span>
                        <span className="text-slate-400">·</span>
                        <Link
                          href={`/leads/${item.lead_id}`}
                          className="inline-flex min-h-11 items-center wrap-anywhere font-medium text-teal-800 hover:underline"
                        >
                          {item.lead_name}
                        </Link>
                        <span className="wrap-anywhere text-xs text-slate-500">
                          by {item.actor_display_name ?? 'Team member'}
                        </span>
                      </div>
                      <time
                        dateTime={item.created_at}
                        className="font-mono text-xs tabular-nums text-slate-500"
                      >
                        {new Date(item.created_at).toLocaleString('en-PK', {
                          timeZone: context.workspace!.timezone,
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </time>
                    </div>
                    {item.body && (
                      <p className="whitespace-pre-wrap wrap-anywhere text-sm text-slate-700">
                        {item.body}
                      </p>
                    )}
                    {metaLine && <p className="wrap-anywhere text-xs text-slate-500">{metaLine}</p>}
                  </li>
                );
              })}
            </ul>
          )}

          {feed.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 sm:px-5 py-3">
              <div>
                {feed.page > 1 && (
                  <Link
                    href={buildActivityQuery({
                      type: typeFilter,
                      from: fromDate,
                      to: toDate,
                      page: feed.page - 1,
                    })}
                    className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Previous
                  </Link>
                )}
              </div>
              <div>
                {feed.page < feed.totalPages && (
                  <Link
                    href={buildActivityQuery({
                      type: typeFilter,
                      from: fromDate,
                      to: toDate,
                      page: feed.page + 1,
                    })}
                    className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
