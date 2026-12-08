import type { Metadata } from 'next';
import Link from 'next/link';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Upload, Users } from 'lucide-react';
import { LeadsFilterBar } from '@/components/app/leads/LeadsFilterBar';
import { NewLeadDialog } from '@/components/app/leads/NewLeadDialog';
import { getSafeErrorMessage } from '@/lib/errors';
import {
  formatInTenantTimezone,
  getPriorityBadgeClass,
  getPriorityLabel,
  getSourceLabel,
  getStatusBadgeClass,
  getStatusLabel,
} from '@/lib/leads/constants';
import { getActiveTenantMembers } from '@/lib/leads/queries';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import {
  leadListFilterSchema,
  sanitizeSearchForIlike,
  uuidSchema,
} from '@/lib/validation/leads';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Leads',
};

const PAGE_SIZE = 25;

interface LeadsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LeadsListPage({ searchParams }: LeadsPageProps) {
  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const rawParams = await searchParams;
  const parsedFilters = leadListFilterSchema.safeParse({
    status: firstParam(rawParams.status),
    source: firstParam(rawParams.source),
    assigned_to: firstParam(rawParams.assigned_to),
    priority: firstParam(rawParams.priority),
    language: firstParam(rawParams.language),
    q: firstParam(rawParams.q),
    archived: firstParam(rawParams.archived),
    page: firstParam(rawParams.page),
  });

  const filters = parsedFilters.success
    ? parsedFilters.data
    : { page: 1 };

  const showArchived =
    filters.archived === '1' || filters.archived === 'true';

  const members = await getActiveTenantMembers(
    supabase,
    membership.tenant.id,
    membership.user.id,
    membership.user.email
  );
  const memberNameById = new Map(
    members.map((member) => [member.userId, member.label])
  );

  // Build RLS-enforced query for the current tenant, newest first.
  let query = supabase
    .from('leads')
    .select(
      'id, name, email, phone, source, status, priority, assigned_to, language, possible_duplicate_of, archived_at, created_at',
      { count: 'exact' }
    )
    .eq('tenant_id', membership.tenant.id)
    .order('created_at', { ascending: false });

  if (!showArchived) {
    query = query.is('archived_at', null);
  }

  if (filters.status) {
    query = query.eq('status', filters.status);
  }
  if (filters.source) {
    query = query.eq('source', filters.source);
  }
  if (filters.priority) {
    query = query.eq('priority', filters.priority);
  }
  if (filters.language) {
    query = query.eq('language', filters.language);
  }
  if (filters.assigned_to === 'unassigned') {
    query = query.is('assigned_to', null);
  } else if (
    filters.assigned_to &&
    uuidSchema.safeParse(filters.assigned_to).success
  ) {
    query = query.eq('assigned_to', filters.assigned_to);
  }

  if (filters.q) {
    const safeSearch = sanitizeSearchForIlike(filters.q);
    if (safeSearch) {
      const pattern = `%${safeSearch}%`;
      query = query.or(
        `name.ilike.${pattern},email.ilike.${pattern},phone.ilike.${pattern},inquiry.ilike.${pattern}`
      );
    }
  }

  const currentPage = filters.page;
  const from = (currentPage - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const { data: leads, count, error } = await query.range(from, to);

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const hasFilters = Boolean(
    filters.q ||
      filters.status ||
      filters.source ||
      filters.priority ||
      filters.language ||
      filters.assigned_to ||
      showArchived
  );

  function pageHref(targetPage: number): string {
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.status) params.set('status', filters.status);
    if (filters.source) params.set('source', filters.source);
    if (filters.priority) params.set('priority', filters.priority);
    if (filters.language) params.set('language', filters.language);
    if (filters.assigned_to) params.set('assigned_to', filters.assigned_to);
    if (showArchived) params.set('archived', '1');
    if (targetPage > 1) params.set('page', String(targetPage));
    const qs = params.toString();
    return qs ? `/app/leads?${qs}` : '/app/leads';
  }

  return (
    <section aria-labelledby="leads-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            id="leads-heading"
            className="text-2xl font-semibold tracking-tight text-slate-900"
          >
            Leads
          </h1>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            {totalCount} {totalCount === 1 ? 'lead' : 'leads'} in{' '}
            {membership.tenant.name}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            href="/app/import"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Import CSV</span>
          </Link>
          <NewLeadDialog />
        </div>
      </div>

      <LeadsFilterBar
        filters={{
          q: filters.q ?? '',
          status: filters.status ?? '',
          source: filters.source ?? '',
          priority: filters.priority ?? '',
          language: filters.language ?? '',
          assigned_to: filters.assigned_to ?? '',
          archived: showArchived,
        }}
        members={members}
      />

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
        >
          {getSafeErrorMessage(error)}
        </div>
      ) : !leads || leads.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <Users
            aria-hidden="true"
            className="mx-auto h-8 w-8 text-slate-400"
          />
          <h2 className="mt-3 text-base font-medium text-slate-900">
            {hasFilters ? 'No matching leads found' : 'No leads yet'}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {hasFilters
              ? 'Try clearing or adjusting your active search and filters.'
              : 'New inquiries from your public forms, CSV imports, or manual entries will show up here.'}
          </p>
          {hasFilters && (
            <div className="mt-5">
              <Link
                href="/app/leads"
                className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear filters
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-600">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Assigned</th>
                  <th className="px-4 py-3 text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {leads.map((lead) => {
                  const assigneeName = lead.assigned_to
                    ? memberNameById.get(lead.assigned_to) ?? 'Team member'
                    : 'Unassigned';

                  return (
                    <tr
                      key={lead.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/app/leads/${lead.id}`}
                            className="font-medium text-slate-900 hover:text-emerald-700 hover:underline"
                          >
                            {lead.name}
                          </Link>
                          {lead.possible_duplicate_of && (
                            <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 whitespace-nowrap">
                              Possible duplicate
                            </span>
                          )}
                          {lead.archived_at && (
                            <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 whitespace-nowrap">
                              Archived
                            </span>
                          )}
                        </div>
                        {lead.email && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {lead.email}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {lead.phone || '—'}
                      </td>
                      <td className="px-4 py-3.5 align-top text-slate-600 whitespace-nowrap">
                        {getSourceLabel(lead.source)}
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <span
                          className={clsx(
                            'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                            getStatusBadgeClass(lead.status)
                          )}
                        >
                          {getStatusLabel(lead.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <span
                          className={clsx(
                            'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                            getPriorityBadgeClass(lead.priority)
                          )}
                        >
                          {getPriorityLabel(lead.priority)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top text-slate-700 whitespace-nowrap">
                        {assigneeName}
                      </td>
                      <td className="px-4 py-3.5 align-top text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatInTenantTimezone(
                          lead.created_at,
                          membership.tenant.timezone
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked list */}
          <ul className="divide-y divide-slate-200 md:hidden">
            {leads.map((lead) => {
              const assigneeName = lead.assigned_to
                ? memberNameById.get(lead.assigned_to) ?? 'Team member'
                : 'Unassigned';

              return (
                <li key={lead.id}>
                  <Link
                    href={`/app/leads/${lead.id}`}
                    className="block px-4 py-4 transition-colors hover:bg-slate-50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {lead.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {lead.phone || lead.email || 'No phone or email'}
                        </p>
                      </div>
                      <span
                        className={clsx(
                          'shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium',
                          getStatusBadgeClass(lead.status)
                        )}
                      >
                        {getStatusLabel(lead.status)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span>{getSourceLabel(lead.source)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getPriorityLabel(lead.priority)} priority</span>
                      <span aria-hidden="true">·</span>
                      <span>{assigneeName}</span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatInTenantTimezone(
                          lead.created_at,
                          membership.tenant.timezone
                        )}
                      </span>
                      {lead.possible_duplicate_of && (
                        <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                          Possible duplicate
                        </span>
                      )}
                      {lead.archived_at && (
                        <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Archived
                        </span>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Pagination footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
            <p className="tabular-nums">
              Showing {from + 1}–{Math.min(from + leads.length, totalCount)} of{' '}
              {totalCount}
            </p>
            <div className="flex items-center gap-2">
              {currentPage > 1 ? (
                <Link
                  href={pageHref(currentPage - 1)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </Link>
              ) : (
                <span className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-400">
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </span>
              )}
              <span className="px-2 text-xs text-slate-500 tabular-nums">
                Page {currentPage} of {totalPages}
              </span>
              {currentPage < totalPages ? (
                <Link
                  href={pageHref(currentPage + 1)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <span className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-400">
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
