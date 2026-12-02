'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, ChevronUp, Search, SlidersHorizontal } from 'lucide-react';
import {
  LEAD_PRIORITIES,
  LEAD_PRIORITY_LABELS,
  LEAD_SOURCES,
  LEAD_SOURCE_LABELS,
  LEAD_STATUSES,
  LEAD_STATUS_LABELS,
} from '@/lib/leads/lifecycle';
import type { TenantMemberOption } from '@/types/database';

export function LeadsFilters({
  initialQ,
  initialStatus,
  initialPriority,
  initialSource,
  initialAssigned,
  initialArchived,
  members,
}: {
  initialQ: string;
  initialStatus: string;
  initialPriority: string;
  initialSource: string;
  initialAssigned: string;
  initialArchived: string;
  members: TenantMemberOption[];
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQ);
  const [status, setStatus] = useState(initialStatus);
  const [priority, setPriority] = useState(initialPriority);
  const [source, setSource] = useState(initialSource);
  const [assigned, setAssigned] = useState(initialAssigned);
  const [archived, setArchived] = useState(initialArchived);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeFilterCount =
    (status !== 'all' ? 1 : 0) +
    (priority !== 'all' ? 1 : 0) +
    (source !== 'all' ? 1 : 0) +
    (assigned !== 'all' ? 1 : 0) +
    (archived !== 'active' ? 1 : 0);

  function applyFilters(
    overrides?: Partial<{
      q: string;
      status: string;
      priority: string;
      source: string;
      assigned: string;
      archived: string;
    }>
  ) {
    const next = {
      q: overrides?.q ?? q,
      status: overrides?.status ?? status,
      priority: overrides?.priority ?? priority,
      source: overrides?.source ?? source,
      assigned: overrides?.assigned ?? assigned,
      archived: overrides?.archived ?? archived,
    };

    const params = new URLSearchParams();
    if (next.q.trim()) params.set('q', next.q.trim());
    if (next.status !== 'all') params.set('status', next.status);
    if (next.priority !== 'all') params.set('priority', next.priority);
    if (next.source !== 'all') params.set('source', next.source);
    if (next.assigned !== 'all') params.set('assigned', next.assigned);
    if (next.archived !== 'active') params.set('archived', next.archived);

    const qs = params.toString();
    router.push(qs ? `/leads?${qs}` : '/leads');
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        applyFilters();
      }}
      className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
    >
      {/* Always-visible search row + mobile filter toggle */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
        <div className="flex-1 min-w-0">
          <label
            htmlFor="filter-q"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Search leads
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="filter-q"
              type="search"
              enterKeyHint="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, email, or phone..."
              className="block w-full min-h-11 rounded-lg border border-slate-300 bg-white ps-10 pe-3 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>
        </div>

        <div className="flex w-full sm:w-auto flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            aria-expanded={mobileFiltersOpen}
            aria-controls="leads-filter-panel"
            className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 md:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </span>
            {mobileFiltersOpen ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="submit"
            className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            Apply
          </button>
        </div>
      </div>

      {/* Collapsible Filter Selects on Phones (< md), Always Expanded on Tablets/Desktop (>= md) */}
      <div
        id="leads-filter-panel"
        className={`${
          mobileFiltersOpen ? 'grid' : 'hidden'
        } gap-3 border-t border-slate-100 pt-3 md:grid md:grid-cols-5`}
      >
        <div>
          <label
            htmlFor="filter-status"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Status
          </label>
          <select
            id="filter-status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              applyFilters({ status: e.target.value });
            }}
            className="block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="all">All statuses</option>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {LEAD_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-priority"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Priority
          </label>
          <select
            id="filter-priority"
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              applyFilters({ priority: e.target.value });
            }}
            className="block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="all">All priorities</option>
            {LEAD_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {LEAD_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-source"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Source
          </label>
          <select
            id="filter-source"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              applyFilters({ source: e.target.value });
            }}
            className="block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="all">All sources</option>
            {LEAD_SOURCES.map((src) => (
              <option key={src} value={src}>
                {LEAD_SOURCE_LABELS[src]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-assigned"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Assignee
          </label>
          <select
            id="filter-assigned"
            value={assigned}
            onChange={(e) => {
              setAssigned(e.target.value);
              applyFilters({ assigned: e.target.value });
            }}
            className="block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="all">Any assignee</option>
            <option value="unassigned">Unassigned</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-archived"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Archive state
          </label>
          <select
            id="filter-archived"
            value={archived}
            onChange={(e) => {
              setArchived(e.target.value);
              applyFilters({ archived: e.target.value });
            }}
            className="block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </select>
        </div>
      </div>

      {/* Quick Filter Row */}
      <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={() => {
            const nextStatus = status === 'follow_up_due' ? 'all' : 'follow_up_due';
            setStatus(nextStatus);
            applyFilters({ status: nextStatus });
          }}
          className={`inline-flex min-h-11 items-center rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
            status === 'follow_up_due'
              ? 'border-teal-700 bg-teal-50 text-teal-900'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          Follow-up due
        </button>
      </div>
    </form>
  );
}
