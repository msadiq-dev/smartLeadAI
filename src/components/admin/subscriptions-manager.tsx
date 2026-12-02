'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { activateSubscriptionAdminAction } from '@/actions/admin';
import type {
  PlanCode,
  SubscriptionProvider,
  SubscriptionStatus,
  TenantStatus,
} from '@/types/database';

export interface AdminSubscriptionRow {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantStatus: TenantStatus;
  planId: string;
  planCode: PlanCode;
  planName: string;
  provider: SubscriptionProvider;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string | null;
  manualReference: string | null;
  updatedAt: string;
}

export interface AdminManualRequestRow {
  id: string;
  tenantId: string | null;
  tenantName: string | null;
  tenantSlug: string | null;
  planId: string | null;
  planCode: PlanCode | null;
  planName: string | null;
  requestId: string | null;
  manualReference: string | null;
  createdAt: string;
}

function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function SubscriptionsManager({
  subscriptions,
  tenants,
  plans,
  pendingManualRequests,
}: {
  subscriptions: AdminSubscriptionRow[];
  tenants: Array<{ id: string; name: string; slug: string; status: TenantStatus }>;
  plans: Array<{ id: string; code: PlanCode; name: string; active: boolean }>;
  pendingManualRequests: AdminManualRequestRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [tenantId, setTenantId] = useState(tenants[0]?.id ?? '');
  const [planId, setPlanId] = useState(
    plans.find((p) => p.code === 'starter')?.id ?? plans[0]?.id ?? ''
  );
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [periodStart, setPeriodStart] = useState(() => toDateInputValue(new Date()));
  const [periodEnd, setPeriodEnd] = useState(() =>
    toDateInputValue(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000))
  );
  const [manualReference, setManualReference] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  function handlePrefillRequest(req: AdminManualRequestRow) {
    if (req.tenantId) setTenantId(req.tenantId);
    if (req.planId && plans.some((p) => p.id === req.planId)) {
      setPlanId(req.planId);
    }
    setStatus('active');
    if (req.manualReference) {
      setManualReference(req.manualReference);
    } else if (req.requestId) {
      setManualReference(`REQ-${req.requestId.slice(0, 8)}`);
    }
    setFeedback(null);
  }

  function handleActivate(e: React.FormEvent) {
    e.preventDefault();
    if (isPending || !tenantId || !planId) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await activateSubscriptionAdminAction({
        tenantId,
        planId,
        status,
        currentPeriodStart: new Date(`${periodStart}T00:00:00.000Z`).toISOString(),
        currentPeriodEnd: new Date(`${periodEnd}T23:59:59.000Z`).toISOString(),
        manualReference: manualReference.trim(),
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setFeedback({
        type: 'ok',
        text: `Updated ${res.data.tenantSlug} to ${res.data.planCode} (${res.data.status}).`,
      });
      setManualReference('');
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Manual Activation Form */}
      <form
        onSubmit={handleActivate}
        className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-900">Manual subscription activation</h2>
          <p className="mt-1 text-xs text-slate-500">
            Verify bank transfer receipt first, then assign plan, period dates, and payment reference.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="sub-tenant" className="mb-1 block text-xs font-medium text-slate-700">
              Workspace
            </label>
            <select
              id="sub-tenant"
              required
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.slug})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sub-plan" className="mb-1 block text-xs font-medium text-slate-700">
              Plan
            </label>
            <select
              id="sub-plan"
              required
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code}){p.active ? '' : ' [Inactive]'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sub-status" className="mb-1 block text-xs font-medium text-slate-700">
              Subscription status
            </label>
            <select
              id="sub-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as SubscriptionStatus)}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
            >
              <option value="active">active</option>
              <option value="trialing">trialing</option>
              <option value="past_due">past_due</option>
              <option value="canceled">canceled</option>
              <option value="manual_pending">manual_pending</option>
              <option value="paused">paused</option>
            </select>
          </div>

          <div>
            <label htmlFor="sub-start" className="mb-1 block text-xs font-medium text-slate-700">
              Period start
            </label>
            <input
              id="sub-start"
              type="date"
              required
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="sub-end" className="mb-1 block text-xs font-medium text-slate-700">
              Period end
            </label>
            <input
              id="sub-end"
              type="date"
              required
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="sub-ref" className="mb-1 block text-xs font-medium text-slate-700">
              Manual reference
            </label>
            <input
              id="sub-ref"
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={manualReference}
              onChange={(e) => setManualReference(e.target.value)}
              placeholder="e.g. BANK-TXN-84920"
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
            />
          </div>
        </div>

        {feedback && (
          <p
            role="status"
            className={`rounded-lg border px-3 py-2 text-xs ${
              feedback.type === 'ok'
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <button
          type="submit"
          disabled={isPending || tenants.length === 0 || plans.length === 0}
          className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{isPending ? 'Activating...' : 'Save & activate subscription'}</span>
        </button>
      </form>

      {/* Recent Manual Upgrade Requests */}
      {pendingManualRequests.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Recent manual upgrade requests</h2>
          <div className="divide-y divide-slate-100">
            {pendingManualRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 wrap-anywhere">
                    {req.tenantName ?? req.tenantSlug ?? 'Workspace'} →{' '}
                    <span className="text-teal-800">{req.planName ?? req.planCode ?? 'Plan'}</span>
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    {req.requestId ? `Ref: ${req.requestId.slice(0, 8)} · ` : ''}
                    {req.manualReference ? `Slip: ${req.manualReference} · ` : ''}
                    {new Date(req.createdAt).toLocaleString('en-PK', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>

                {req.tenantId && (
                  <button
                    type="button"
                    onClick={() => handlePrefillRequest(req)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Load into form
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Existing Subscriptions */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Workspace subscriptions ({subscriptions.length})
        </h2>

        {subscriptions.length === 0 ? (
          <p className="text-sm text-slate-500">No subscriptions found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead>
                <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 pe-4">Workspace</th>
                  <th className="py-2.5 pe-4">Plan</th>
                  <th className="py-2.5 pe-4">Status</th>
                  <th className="py-2.5 pe-4">Provider</th>
                  <th className="py-2.5 pe-4">Period</th>
                  <th className="py-2.5">Manual Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subscriptions.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-3 pe-4">
                      <p className="font-medium text-slate-900">{sub.tenantName}</p>
                      <p className="font-mono text-xs text-slate-500">{sub.tenantSlug}</p>
                    </td>
                    <td className="py-3 pe-4 font-medium text-slate-900">{sub.planName}</td>
                    <td className="py-3 pe-4">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${
                          sub.status === 'active'
                            ? 'bg-teal-50 text-teal-900 border border-teal-200'
                            : 'bg-amber-50 text-amber-900 border border-amber-200'
                        }`}
                      >
                        {sub.status}
                      </span>
                    </td>
                    <td className="py-3 pe-4 font-mono text-xs text-slate-600">{sub.provider}</td>
                    <td className="py-3 pe-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {new Date(sub.currentPeriodStart).toLocaleDateString('en-PK', {
                        dateStyle: 'medium',
                      })}
                      {' → '}
                      {sub.currentPeriodEnd
                        ? new Date(sub.currentPeriodEnd).toLocaleDateString('en-PK', {
                            dateStyle: 'medium',
                          })
                        : 'Open'}
                    </td>
                    <td className="py-3 font-mono text-xs text-slate-700 wrap-anywhere">
                      {sub.manualReference ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
