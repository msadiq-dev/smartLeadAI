'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Edit3, Plus, Save } from 'lucide-react';
import { savePlanAdminAction } from '@/actions/admin';
import { formatLimitNumber, formatPlanPrice } from '@/lib/billing/format';
import {
  readCsvExportEnabled,
  readPlanFeatures,
  readSeatLimit,
  tryReadCanonicalPlanLimit,
} from '@/lib/plans/limits';
import type {
  BillingInterval,
  CanonicalPlanFeatures,
  CanonicalPlanLimits,
  PlanCode,
} from '@/types/database';

export interface AdminPlanRow {
  id: string;
  code: PlanCode;
  name: string;
  price: number;
  currency: string;
  billingInterval: BillingInterval;
  limitsJson: CanonicalPlanLimits;
  featuresJson: CanonicalPlanFeatures;
  active: boolean;
  sortOrder: number;
}

interface PlanFormState {
  id?: string;
  code: string;
  name: string;
  price: string;
  currency: string;
  billingInterval: BillingInterval;
  leadsPerMonth: string;
  aiCallsPerMonth: string;
  emailsPerMonth: string;
  seats: string;
  csvExport: boolean;
  aiQualification?: boolean;
  autoSend?: boolean;
  followups?: boolean;
  digest?: boolean;
  sortOrder: string;
  active: boolean;
}

function createEmptyForm(): PlanFormState {
  return {
    code: '',
    name: '',
    price: '0',
    currency: 'USD',
    billingInterval: 'month',
    leadsPerMonth: '500',
    aiCallsPerMonth: '500',
    emailsPerMonth: '1000',
    seats: '5',
    csvExport: true,
    sortOrder: '50',
    active: true,
  };
}

function planToForm(plan: AdminPlanRow): PlanFormState {
  const f = plan.featuresJson ?? {};
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    price: String(plan.price),
    currency: plan.currency,
    billingInterval: plan.billingInterval,
    leadsPerMonth: String(tryReadCanonicalPlanLimit(plan.limitsJson, 'leads_per_month') ?? 0),
    aiCallsPerMonth: String(tryReadCanonicalPlanLimit(plan.limitsJson, 'ai_calls_per_month') ?? 0),
    emailsPerMonth: String(tryReadCanonicalPlanLimit(plan.limitsJson, 'emails_per_month') ?? 0),
    seats: String(readSeatLimit(plan.limitsJson) ?? 1),
    csvExport: readCsvExportEnabled(plan.featuresJson),
    aiQualification: typeof f.ai_qualification === 'boolean' ? f.ai_qualification : undefined,
    autoSend: typeof f.auto_send === 'boolean' ? f.auto_send : undefined,
    followups: typeof f.followups === 'boolean' ? f.followups : undefined,
    digest: typeof f.digest === 'boolean' ? f.digest : undefined,
    sortOrder: String(plan.sortOrder),
    active: plan.active,
  };
}

export function PlansManager({ plans }: { plans: AdminPlanRow[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState<PlanFormState>(() =>
    plans.length > 0 ? planToForm(plans[0]) : createEmptyForm()
  );
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const previewPrice = Number.parseFloat(form.price || '0');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isPending) return;
    setFeedback(null);

    const payload = {
      id: form.id,
      code: form.code.trim().toLowerCase(),
      name: form.name.trim(),
      price: Number.parseFloat(form.price),
      currency: form.currency.trim().toUpperCase(),
      billingInterval: form.billingInterval,
      leadsPerMonth: Number.parseInt(form.leadsPerMonth, 10),
      aiCallsPerMonth: Number.parseInt(form.aiCallsPerMonth, 10),
      emailsPerMonth: Number.parseInt(form.emailsPerMonth, 10),
      seats: Number.parseInt(form.seats, 10),
      csvExport: form.csvExport,
      ...(form.aiQualification !== undefined ? { aiQualification: form.aiQualification } : {}),
      ...(form.autoSend !== undefined ? { autoSend: form.autoSend } : {}),
      ...(form.followups !== undefined ? { followups: form.followups } : {}),
      ...(form.digest !== undefined ? { digest: form.digest } : {}),
      sortOrder: Number.parseInt(form.sortOrder, 10),
      active: form.active,
    };

    startTransition(async () => {
      const res = await savePlanAdminAction(payload);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setFeedback({
        type: 'ok',
        text: `Plan "${res.data.code}" ${res.data.mode}. Pricing & billing catalogs refreshed.`,
      });
      if (res.data.mode === 'created') {
        setForm(createEmptyForm());
      }
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      {/* Existing Plans List */}
      <section className="lg:col-span-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Catalog plans ({plans.length})</h2>
          <button
            type="button"
            onClick={() => {
              setFeedback(null);
              setForm(createEmptyForm());
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>New plan</span>
          </button>
        </div>

        {plans.map((plan) => {
          const isEditing = form.id === plan.id;
          const leads = tryReadCanonicalPlanLimit(plan.limitsJson, 'leads_per_month');
          const ai = tryReadCanonicalPlanLimit(plan.limitsJson, 'ai_calls_per_month');
          const emails = tryReadCanonicalPlanLimit(plan.limitsJson, 'emails_per_month');
          const seats = readSeatLimit(plan.limitsJson);
          const planFeatures = readPlanFeatures(plan.featuresJson);

          return (
            <article
              key={plan.id}
              className={`rounded-xl border bg-white p-4 space-y-3 ${
                isEditing ? 'border-teal-600 ring-1 ring-teal-600/20' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{plan.name}</h3>
                    <span className="font-mono text-xs text-slate-500">{plan.code}</span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                        plan.active
                          ? 'bg-teal-50 text-teal-900 border border-teal-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {plan.active ? 'Active' : 'Inactive'}
                    </span>
                    <span className="font-mono text-xs text-slate-500">
                      Order #{plan.sortOrder}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900">
                    {formatPlanPrice(plan.price, plan.currency, plan.code, plan.billingInterval)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setForm(planToForm(plan));
                  }}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5 text-xs text-slate-600 sm:grid-cols-5">
                <div>
                  <dt>Leads / mo</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatLimitNumber(leads)}
                  </dd>
                </div>
                <div>
                  <dt>AI calls / mo</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatLimitNumber(ai)}
                  </dd>
                </div>
                <div>
                  <dt>Emails / mo</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatLimitNumber(emails)}
                  </dd>
                </div>
                <div>
                  <dt>Team seats</dt>
                  <dd className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatLimitNumber(seats)}
                  </dd>
                </div>
                <div>
                  <dt>Features</dt>
                  <dd className="font-semibold text-slate-900">
                    {planFeatures
                      .filter((f) => f.enabled)
                      .map((f) => f.label)
                      .join(', ') || 'None'}
                  </dd>
                </div>
              </dl>
            </article>
          );
        })}
      </section>

      {/* Friendly Create / Edit Plan Form */}
      <section className="lg:col-span-2">
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 lg:sticky lg:top-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              {form.id ? `Edit plan: ${form.code}` : 'Create new plan'}
            </h2>
            {form.id && (
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setForm(createEmptyForm());
                }}
                className="inline-flex min-h-11 items-center px-2 text-xs font-medium text-teal-800 hover:underline"
              >
                Switch to new
              </button>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="plan-name" className="mb-1 block text-xs font-medium text-slate-700">
                Display name
              </label>
              <input
                id="plan-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Growth"
                className="w-full min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-base md:text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="plan-code" className="mb-1 block text-xs font-medium text-slate-700">
                Plan code
              </label>
              <input
                id="plan-code"
                type="text"
                required
                pattern="[a-z0-9][a-z0-9_-]{1,39}"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toLowerCase() }))}
                placeholder="e.g. growth"
                className="w-full min-h-11 rounded-lg border border-slate-300 px-3 py-2 font-mono text-base md:text-sm text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="plan-price" className="mb-1 block text-xs font-medium text-slate-700">
                Price
              </label>
              <input
                id="plan-price"
                type="number"
                required
                min={0}
                step="0.01"
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                className="w-full min-h-11 rounded-lg border border-slate-300 px-3 py-2 font-mono text-base md:text-sm text-slate-900"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Preview:{' '}
                {Number.isFinite(previewPrice)
                  ? formatPlanPrice(
                      previewPrice,
                      form.currency || 'USD',
                      form.code,
                      form.billingInterval
                    )
                  : '—'}
              </p>
            </div>

            <div>
              <label htmlFor="plan-currency" className="mb-1 block text-xs font-medium text-slate-700">
                Currency (ISO)
              </label>
              <input
                id="plan-currency"
                type="text"
                required
                maxLength={3}
                value={form.currency}
                onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value.toUpperCase() }))}
                placeholder="USD"
                className="w-full min-h-11 rounded-lg border border-slate-300 px-3 py-2 font-mono text-base md:text-sm text-slate-900"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="plan-interval" className="mb-1 block text-xs font-medium text-slate-700">
                Billing interval
              </label>
              <select
                id="plan-interval"
                value={form.billingInterval}
                onChange={(e) =>
                  setForm((f) => ({ ...f, billingInterval: e.target.value as BillingInterval }))
                }
                className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
              >
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>

          <fieldset className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-3">
            <legend className="px-1 text-xs font-semibold text-slate-700">
              Quota limits (limits_json, -1 = unlimited)
            </legend>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label
                  htmlFor="limit-leads"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Leads / month
                </label>
                <input
                  id="limit-leads"
                  type="number"
                  required
                  min={-1}
                  value={form.leadsPerMonth}
                  onChange={(e) => setForm((f) => ({ ...f, leadsPerMonth: e.target.value }))}
                  className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="limit-ai" className="mb-1 block text-xs font-medium text-slate-700">
                  AI calls / month
                </label>
                <input
                  id="limit-ai"
                  type="number"
                  required
                  min={-1}
                  value={form.aiCallsPerMonth}
                  onChange={(e) => setForm((f) => ({ ...f, aiCallsPerMonth: e.target.value }))}
                  className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="limit-emails"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Emails / month
                </label>
                <input
                  id="limit-emails"
                  type="number"
                  required
                  min={-1}
                  value={form.emailsPerMonth}
                  onChange={(e) => setForm((f) => ({ ...f, emailsPerMonth: e.target.value }))}
                  className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="limit-seats"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Max team seats
                </label>
                <input
                  id="limit-seats"
                  type="number"
                  required
                  min={-1}
                  value={form.seats}
                  onChange={(e) => setForm((f) => ({ ...f, seats: e.target.value }))}
                  className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
                />
              </div>
            </div>

            <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.csvExport}
                onChange={(e) => setForm((f) => ({ ...f, csvExport: e.target.checked }))}
                className="h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700"
              />
              <span>Allow CSV lead export (features_json.csv_export)</span>
            </label>

            <div className="grid gap-2 md:grid-cols-2">
              {(
                [
                  { key: 'aiQualification', label: 'AI qualification' },
                  { key: 'autoSend', label: 'Auto-send replies' },
                  { key: 'followups', label: 'Follow-up reminders' },
                  { key: 'digest', label: 'Daily digest' },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.key}
                  className="flex min-h-11 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form[opt.key])}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, [opt.key]: e.target.checked }))
                    }
                    className="h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-3 md:grid-cols-2 md:items-end">
            <div>
              <label
                htmlFor="plan-sort-order"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Sort order
              </label>
              <input
                id="plan-sort-order"
                type="number"
                required
                min={0}
                value={form.sortOrder}
                onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
                className="w-full min-h-11 rounded-lg border border-slate-300 px-3 py-2 font-mono text-base md:text-sm text-slate-900"
              />
            </div>

            <label className="flex min-h-11 items-center gap-2.5 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
                className="h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700"
              />
              <span>Plan is active</span>
            </label>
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
            disabled={isPending}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isPending ? 'Saving...' : form.id ? 'Save plan changes' : 'Create plan'}</span>
          </button>
        </form>
      </section>
    </div>
  );
}
