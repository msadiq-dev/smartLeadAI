import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { OverLimitBanner } from '@/components/billing/over-limit-banner';
import { ManualLeadModal } from '@/components/leads/manual-lead-modal';
import { LeadsFilters } from '@/components/leads/leads-filters';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { getOverQuotaLeadsCount, getTenantMembers, listLeads } from '@/lib/leads/queries';
import { getWorkspaceUsageAndTeam } from '@/lib/reminders/queries';
import {
  isLeadDailyCapExceeded,
  isLeadOverQuota,
  isLeadPossibleDuplicate,
} from '@/lib/plans/limits';
import {
  LEAD_PRIORITIES,
  LEAD_PRIORITY_LABELS,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
  LEAD_STATUS_LABELS,
  type LeadPriority,
  type LeadSource,
  type LeadStatus,
} from '@/lib/leads/lifecycle';

export const dynamic = 'force-dynamic';

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    status?: string;
    priority?: string;
    source?: string;
    assigned?: string;
    archived?: string;
  }>;
}) {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const params = await searchParams;
  const page = Math.max(Number(params.page ?? '1') || 1, 1);
  const q = params.q?.trim() ?? '';
  const status =
    params.status && (LEAD_STATUSES as readonly string[]).includes(params.status)
      ? (params.status as LeadStatus)
      : 'all';
  const priority =
    params.priority && (LEAD_PRIORITIES as readonly string[]).includes(params.priority)
      ? (params.priority as LeadPriority)
      : 'all';
  const source =
    params.source && (LEAD_SOURCES as readonly string[]).includes(params.source)
      ? (params.source as LeadSource)
      : 'all';
  const assigned = params.assigned ?? 'all';
  const archived =
    params.archived === 'archived' || params.archived === 'all' ? params.archived : 'active';

  const [{ leads, totalCount, totalPages }, members, overQuotaCount, usageDetails] =
    await Promise.all([
      listLeads({
        tenantId: context.workspace.tenantId,
        page,
        pageSize: 25,
        q,
        status,
        priority,
        source,
        assignedTo: assigned,
        archived,
      }),
      getTenantMembers(context.workspace.tenantId),
      getOverQuotaLeadsCount(context.workspace.tenantId),
      getWorkspaceUsageAndTeam(context.workspace.tenantId),
    ]);

  const memberNames = new Map(members.map((m) => [m.userId, m.displayName]));

  function buildPageHref(targetPage: number): string {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (status !== 'all') sp.set('status', status);
    if (priority !== 'all') sp.set('priority', priority);
    if (source !== 'all') sp.set('source', source);
    if (assigned !== 'all') sp.set('assigned', assigned);
    if (archived !== 'active') sp.set('archived', archived);
    sp.set('page', String(targetPage));
    return `/leads?${sp.toString()}`;
  }

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Leads</h1>
            <p className="mt-1 text-sm text-slate-600 tabular-nums">
              {totalCount} {totalCount === 1 ? 'lead' : 'leads'} matching current filters
            </p>
          </div>
          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5">
            {context.workspace.role === 'owner' &&
              (usageDetails.csvExportAllowed ? (
                <a
                  href="/api/app/leads/export.csv"
                  className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <span>Export CSV</span>
                </a>
              ) : (
                <Link
                  href={`/app/${encodeURIComponent(context.workspace.slug)}/billing`}
                  className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-950 hover:bg-amber-100 transition-colors whitespace-nowrap"
                >
                  <span>Upgrade to export CSV</span>
                </Link>
              ))}
            <ManualLeadModal />
          </div>
        </div>

        <OverLimitBanner
          tenantSlug={context.workspace.slug}
          overQuotaCount={overQuotaCount}
        />

        <LeadsFilters
          initialQ={q}
          initialStatus={status}
          initialPriority={priority}
          initialSource={source}
          initialAssigned={assigned}
          initialArchived={archived}
          members={members}
        />

        {leads.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center">
            <h2 className="text-base font-semibold text-slate-900">No leads found</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Add a lead manually, adjust your filters, or share your hosted inquiry form.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile-first Cards (< md) */}
            <div className="space-y-3 md:hidden">
              {leads.map((lead) => {
                const assigneeLabel = lead.assigned_to
                  ? memberNames.get(lead.assigned_to) ?? 'Assigned'
                  : 'Unassigned';

                return (
                  <article
                    key={lead.id}
                    className="hover-card rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/leads/${lead.id}`}
                        className="inline-flex min-h-11 items-center min-w-0 font-semibold text-slate-900 hover:text-teal-800 wrap-anywhere"
                      >
                        {lead.name}
                      </Link>
                      <span className="inline-flex min-h-11 items-center text-xs font-medium text-teal-800 whitespace-nowrap shrink-0">
                        {LEAD_STATUS_LABELS[lead.status]}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 wrap-anywhere">
                      {lead.phone || lead.email} · {LEAD_SOURCE_LABELS[lead.source]}
                      {lead.priority ? ` · ${LEAD_PRIORITY_LABELS[lead.priority]} priority` : ''}
                      {isLeadPossibleDuplicate(lead) ? ' · Possible duplicate' : ''}
                      {isLeadDailyCapExceeded(lead) ? ' · Daily threshold review' : ''}
                      {isLeadOverQuota(lead) ? ' · Over limit' : ''}
                    </p>

                    <p className="line-clamp-2 text-base sm:text-sm text-slate-700 wrap-anywhere">
                      {lead.inquiry}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <div className="min-w-0 text-xs text-slate-500 space-y-0.5">
                        <p className="truncate">Assignee: {assigneeLabel}</p>
                        <p className="font-mono tabular-nums">
                          {new Date(lead.created_at).toLocaleDateString('en-PK', {
                            timeZone: context.workspace!.timezone,
                          })}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {lead.phone && (
                          <a
                            href={`tel:${lead.phone}`}
                            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Call
                          </a>
                        )}
                        {lead.email && (
                          <a
                            href={`mailto:${lead.email}`}
                            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Email
                          </a>
                        )}
                        <Link
                          href={`/leads/${lead.id}`}
                          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          Open
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop & Portrait-Tablet Table (>= md) */}
            <div className="hidden md:block min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">Lead</th>
                    <th scope="col" className="px-4 py-3">Contact</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Priority</th>
                    <th scope="col" className="px-4 py-3">Source</th>
                    <th scope="col" className="px-4 py-3">Assignee</th>
                    <th scope="col" className="px-4 py-3 text-right">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 max-w-56">
                        <Link
                          href={`/leads/${lead.id}`}
                          className="inline-flex min-h-11 items-center font-medium text-slate-900 hover:text-teal-800 wrap-anywhere"
                        >
                          {lead.name}
                        </Link>
                        {isLeadPossibleDuplicate(lead) && (
                          <p className="text-xs text-amber-700">Possible duplicate</p>
                        )}
                        {isLeadDailyCapExceeded(lead) && (
                          <p className="text-xs text-amber-700">
                            Above daily threshold · Review
                          </p>
                        )}
                        {isLeadOverQuota(lead) && (
                          <p className="text-xs font-medium text-amber-800">Over limit</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-56 wrap-anywhere">
                        {lead.phone && <div className="font-mono text-xs">{lead.phone}</div>}
                        {lead.email && <div className="text-xs">{lead.email}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {LEAD_STATUS_LABELS[lead.status]}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {lead.priority ? LEAD_PRIORITY_LABELS[lead.priority] : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                        {LEAD_SOURCE_LABELS[lead.source]}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {lead.assigned_to
                          ? memberNames.get(lead.assigned_to) ?? 'Assigned'
                          : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(lead.created_at).toLocaleDateString('en-PK', {
                          timeZone: context.workspace!.timezone,
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-sm">
                <p className="font-mono text-xs tabular-nums text-slate-600">
                  Page {page} of {totalPages}
                </p>
                <div className="flex items-center gap-2.5">
                  {page > 1 && (
                    <Link
                      href={buildPageHref(page - 1)}
                      className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Previous
                    </Link>
                  )}
                  {page < totalPages && (
                    <Link
                      href={buildPageHref(page + 1)}
                      className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Next
                    </Link>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
