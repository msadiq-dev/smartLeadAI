'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, CheckCircle2, Search } from 'lucide-react';
import { setTenantStatusAdminAction } from '@/actions/admin';
import type { PlanCode, SubscriptionStatus, TenantStatus } from '@/types/database';

export interface AdminTenantRow {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  businessType: string;
  timezone: string;
  createdAt: string;
  planCode: PlanCode;
  planName: string;
  subscriptionStatus: SubscriptionStatus;
  activeMembersCount: number;
  leadsThisMonth: number;
  aiCallsThisMonth: number;
}

export function TenantsManager({ tenants }: { tenants: AdminTenantRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TenantStatus>('all');
  const [reasonInput, setReasonInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.planName.toLowerCase().includes(q)
      );
    });
  }, [tenants, search, statusFilter]);

  function handleStatusChange(tenantId: string, nextStatus: TenantStatus) {
    if (isPending) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await setTenantStatusAdminAction({
        tenantId,
        status: nextStatus,
        reason: reasonInput.trim() || undefined,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setReasonInput('');
      setFeedback({
        type: 'ok',
        text: `Workspace ${res.data.tenantSlug} is now ${res.data.status}.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Filter & Reason Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid gap-3 md:grid-cols-3">
        <div>
          <label htmlFor="tenant-search" className="mb-1 block text-xs font-medium text-slate-600">
            Search workspace
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="tenant-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, slug, or plan"
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white ps-9 pe-3 py-2 text-base md:text-sm text-slate-900"
            />
          </div>
        </div>

        <div>
          <label htmlFor="tenant-status-filter" className="mb-1 block text-xs font-medium text-slate-600">
            Status filter
          </label>
          <select
            id="tenant-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TenantStatus)}
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          >
            <option value="all">All workspaces ({tenants.length})</option>
            <option value="active">
              Active ({tenants.filter((t) => t.status === 'active').length})
            </option>
            <option value="suspended">
              Suspended ({tenants.filter((t) => t.status === 'suspended').length})
            </option>
          </select>
        </div>

        <div>
          <label htmlFor="tenant-action-reason" className="mb-1 block text-xs font-medium text-slate-600">
            Audit reason (optional)
          </label>
          <input
            id="tenant-action-reason"
            type="text"
            maxLength={300}
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder="e.g. Unpaid invoice or verified settlement"
            className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
          />
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            feedback.type === 'ok'
              ? 'border-teal-200 bg-teal-50 text-teal-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Tenants List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No workspaces match the current filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((tenant) => {
            const isSuspended = tenant.status === 'suspended';
            return (
              <article
                key={tenant.id}
                className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900 wrap-anywhere">
                      {tenant.name}
                    </h2>
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${
                        isSuspended
                          ? 'bg-red-50 text-red-800 border border-red-200'
                          : 'bg-teal-50 text-teal-900 border border-teal-200'
                      }`}
                    >
                      {tenant.status}
                    </span>
                    <span className="text-xs font-mono text-slate-500 wrap-anywhere">
                      {tenant.slug}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600">
                    Plan: <span className="font-medium text-slate-900">{tenant.planName}</span> ({tenant.subscriptionStatus}) ·{' '}
                    Seats: <span className="font-mono tabular-nums">{tenant.activeMembersCount}</span> ·{' '}
                    Leads this mo: <span className="font-mono tabular-nums">{tenant.leadsThisMonth}</span> ·{' '}
                    AI calls this mo: <span className="font-mono tabular-nums">{tenant.aiCallsThisMonth}</span>
                  </p>
                  <p className="text-[11px] font-mono text-slate-400">
                    ID: {tenant.id} · Created{' '}
                    {new Date(tenant.createdAt).toLocaleDateString('en-PK', {
                      dateStyle: 'medium',
                    })}
                  </p>
                </div>

                <div className="flex w-full sm:w-auto flex-wrap items-center gap-2 shrink-0">
                  {isSuspended ? (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(tenant.id, 'active')}
                      className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Reactivate</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleStatusChange(tenant.id, 'suspended')}
                      className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Ban className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Suspend</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
