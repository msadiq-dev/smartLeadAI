'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';
import {
  LEAD_LANGUAGE_OPTIONS,
  LEAD_PRIORITY_OPTIONS,
  LEAD_SOURCE_OPTIONS,
  LEAD_STATUS_OPTIONS,
} from '@/lib/leads/constants';
import type { TenantMemberOption } from '@/lib/leads/queries';

export interface ActiveLeadFilters {
  q: string;
  status: string;
  source: string;
  priority: string;
  language: string;
  assigned_to: string;
  archived: boolean;
}

interface LeadsFilterBarProps {
  filters: ActiveLeadFilters;
  members: TenantMemberOption[];
}

export function LeadsFilterBar({ filters, members }: LeadsFilterBarProps) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(filters.q);

  function pushFilters(next: Partial<ActiveLeadFilters>) {
    const merged: ActiveLeadFilters = {
      ...filters,
      ...next,
    };

    const params = new URLSearchParams();
    if (merged.q.trim()) params.set('q', merged.q.trim());
    if (merged.status) params.set('status', merged.status);
    if (merged.source) params.set('source', merged.source);
    if (merged.priority) params.set('priority', merged.priority);
    if (merged.language) params.set('language', merged.language);
    if (merged.assigned_to) params.set('assigned_to', merged.assigned_to);
    if (merged.archived) params.set('archived', '1');

    const queryString = params.toString();
    router.push(queryString ? `/app/leads?${queryString}` : '/app/leads');
  }

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    pushFilters({ q: searchText });
  }

  function handleReset() {
    setSearchText('');
    router.push('/app/leads');
  }

  const hasActiveFilters = Boolean(
    filters.q ||
      filters.status ||
      filters.source ||
      filters.priority ||
      filters.language ||
      filters.assigned_to ||
      filters.archived
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            aria-label="Search leads"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search name, email, phone, or inquiry..."
            className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="min-h-[44px] rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
          >
            Search
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </form>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <select
          aria-label="Filter by status"
          value={filters.status}
          onChange={(e) => pushFilters({ status: e.target.value })}
          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        >
          <option value="">All statuses</option>
          {LEAD_STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by source"
          value={filters.source}
          onChange={(e) => pushFilters({ source: e.target.value })}
          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        >
          <option value="">All sources</option>
          {LEAD_SOURCE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by priority"
          value={filters.priority}
          onChange={(e) => pushFilters({ priority: e.target.value })}
          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        >
          <option value="">All priorities</option>
          {LEAD_PRIORITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by language"
          value={filters.language}
          onChange={(e) => pushFilters({ language: e.target.value })}
          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        >
          <option value="">All languages</option>
          {LEAD_LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by assigned member"
          value={filters.assigned_to}
          onChange={(e) => pushFilters({ assigned_to: e.target.value })}
          className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none focus:ring-1 focus:ring-emerald-700"
        >
          <option value="">All assignees</option>
          <option value="unassigned">Unassigned</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.label}
            </option>
          ))}
        </select>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 select-none hover:bg-slate-50">
          <input
            type="checkbox"
            checked={filters.archived}
            onChange={(e) => pushFilters({ archived: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
          />
          <span className="whitespace-nowrap">Show archived</span>
        </label>
      </div>
    </div>
  );
}
