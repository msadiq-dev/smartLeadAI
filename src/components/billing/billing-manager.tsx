'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  activateManualBillingAction,
  createBillingCheckoutAction,
} from '@/actions/billing';
import { formatLimitNumber, formatPlanPrice } from '@/lib/billing/format';
import {
  readPlanFeatures,
  readSeatLimit,
  tryReadCanonicalPlanLimit,
} from '@/lib/plans/limits';
import type {
  BillingInterval,
  CanonicalPlanFeatures,
  CanonicalPlanLimits,
  ManualBankInstructions,
  PlanCode,
  SubscriptionProvider,
  TenantRole,
} from '@/types/database';

export interface BillingPlanOption {
  id: string;
  code: PlanCode;
  name: string;
  price: number;
  currency: string;
  billingInterval: BillingInterval;
  limitsJson: CanonicalPlanLimits;
  featuresJson: CanonicalPlanFeatures;
}

export interface BillingRequestLogItem {
  id: string;
  action: string;
  planId: string | null;
  planCode: PlanCode | null;
  planName: string | null;
  requestId: string | null;
  manualReference: string | null;
  status: string;
  createdAt: string;
}

export function BillingManager({
  tenantSlug,
  timezone,
  callerRole,
  isPlatformAdmin,
  configuredProvider,
  currentPlanCode,
  plans,
  recentRequests,
  initialInstructions,
}: {
  tenantSlug: string;
  timezone: string;
  callerRole: TenantRole;
  isPlatformAdmin: boolean;
  configuredProvider: SubscriptionProvider;
  currentPlanCode: PlanCode;
  plans: BillingPlanOption[];
  recentRequests: BillingRequestLogItem[];
  initialInstructions: ManualBankInstructions | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedPlanForAdmin, setSelectedPlanForAdmin] = useState<PlanCode>(
    plans.find((p) => p.code === 'starter')?.code ?? plans[0]?.code ?? 'starter'
  );
  const [transferReferenceInput, setTransferReferenceInput] = useState('');
  const [adminManualReference, setAdminManualReference] = useState('');
  const [adminRequestId, setAdminRequestId] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<ManualBankInstructions | null>(
    initialInstructions
  );
  const [checkoutInfo, setCheckoutInfo] = useState<{
    type: 'ok' | 'error';
    text: string;
    url?: string;
    provider?: SubscriptionProvider;
  } | null>(null);
  const [adminFeedback, setAdminFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  const canManageBilling = callerRole === 'owner' || callerRole === 'admin';
  const hasPendingManualRequest = recentRequests.some(
    (r) => r.action === 'billing.manual_request' && r.status === 'pending_verification'
  );

  function handleUpgradeRequest(planCode: PlanCode) {
    if (!canManageBilling || isPending) return;
    setCheckoutInfo(null);

    startTransition(async () => {
      const res = await createBillingCheckoutAction({
        tenantSlug,
        planCode,
        ...(configuredProvider === 'manual' && transferReferenceInput.trim().length > 0
          ? { manualReference: transferReferenceInput.trim() }
          : {}),
      });

      if (!res.ok) {
        setCheckoutInfo({ type: 'error', text: res.error });
        return;
      }

      if (res.data.instructions) {
        setInstructions(res.data.instructions);
      }

      setCheckoutInfo({
        type: 'ok',
        url: res.data.url,
        provider: res.data.provider,
        text:
          res.data.provider === 'manual'
            ? `Upgrade request recorded (Ref: ${res.data.requestId.slice(0, 8)}). Complete bank transfer using the instructions below; a Super Admin will activate your plan after payment verification.`
            : `Hosted checkout session stub initialized (Ref: ${res.data.requestId.slice(0, 8)}). Plan changes activate only after a verified payment webhook.`,
      });
      setTransferReferenceInput('');
      router.refresh();
    });
  }

  function handleAdminActivate(planCode: PlanCode, requestId?: string | null) {
    if (!isPlatformAdmin || isPending) return;
    setAdminFeedback(null);

    startTransition(async () => {
      const res = await activateManualBillingAction({
        tenantSlug,
        planCode,
        requestId: requestId ?? adminRequestId ?? undefined,
        ...(adminManualReference.trim().length >= 2
          ? { manualReference: adminManualReference.trim() }
          : {}),
        periodDays: 30,
      });

      if (!res.ok) {
        setAdminFeedback({ type: 'error', text: res.error });
        return;
      }

      setAdminFeedback({
        type: 'ok',
        text: `Subscription activated on ${res.data.planCode} (Ref: ${res.data.manualReference}) until ${new Date(
          res.data.currentPeriodEnd
        ).toLocaleDateString('en-PK', { timeZone: timezone, dateStyle: 'medium' })}.`,
      });
      setAdminManualReference('');
      setAdminRequestId(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Upgrade Plans Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Available plans</h2>
            <p className="mt-1 text-xs text-slate-500">
              {configuredProvider === 'manual'
                ? 'Manual bank transfer workflow: submit a request below, transfer via bank instructions, and Super Admin activates after verification.'
                : 'Gateway checkout mode: checkout sessions redirect cleanly and activate strictly via verified webhook events.'}
            </p>
          </div>
        </div>

        {checkoutInfo && (
          <div
            role="status"
            className={`wrap-anywhere rounded-lg border px-3.5 py-2.5 text-xs ${
              checkoutInfo.type === 'ok'
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <p>{checkoutInfo.text}</p>
            {checkoutInfo.url && checkoutInfo.provider === 'gateway' && (
              <p className="mt-1 font-mono text-[11px] text-teal-950">
                Checkout stub URL: {checkoutInfo.url}
              </p>
            )}
          </div>
        )}

        {canManageBilling && configuredProvider === 'manual' && (
          <div className="max-w-md">
            <label
              htmlFor="manual-transfer-ref"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Bank transfer / slip reference (optional)
            </label>
            <input
              id="manual-transfer-ref"
              type="text"
              maxLength={200}
              disabled={isPending}
              value={transferReferenceInput}
              onChange={(e) => setTransferReferenceInput(e.target.value)}
              placeholder="e.g. MEEZAN-TXN-84920"
              className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
            />
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {plans.map((plan) => {
            const isCurrent = plan.code === currentPlanCode;
            const leadsLimit = tryReadCanonicalPlanLimit(plan.limitsJson, 'leads_per_month');
            const aiLimit = tryReadCanonicalPlanLimit(plan.limitsJson, 'ai_calls_per_month');
            const emailsLimit = tryReadCanonicalPlanLimit(plan.limitsJson, 'emails_per_month');
            const seatsLimit = readSeatLimit(plan.limitsJson);
            const planFeatures = readPlanFeatures(plan.featuresJson);

            return (
              <div
                key={plan.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                  isCurrent ? 'border-teal-600 bg-teal-50/30' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{plan.name}</h3>
                      <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900">
                        {formatPlanPrice(plan.price, plan.currency, plan.code, plan.billingInterval)}
                      </p>
                    </div>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Current
                      </span>
                    )}
                  </div>

                  <dl className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <dt>Leads / month</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {formatLimitNumber(leadsLimit)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>AI calls / month</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {formatLimitNumber(aiLimit)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>Emails / month</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {formatLimitNumber(emailsLimit)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt>Team seats</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {formatLimitNumber(seatsLimit)}
                      </dd>
                    </div>
                    {planFeatures.map((feature) => (
                      <div key={feature.key} className="flex items-center justify-between">
                        <dt>{feature.label}</dt>
                        <dd className="font-medium text-slate-900">
                          {feature.enabled ? 'Included' : 'Not included'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                {canManageBilling ? (
                  <button
                    type="button"
                    disabled={isPending || isCurrent}
                    onClick={() => handleUpgradeRequest(plan.code)}
                    className={`inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                      isCurrent
                        ? 'border border-slate-200 bg-slate-50 text-slate-500 cursor-default'
                        : 'bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50'
                    }`}
                  >
                    <span>
                      {isCurrent
                        ? 'Active plan'
                        : configuredProvider === 'manual'
                          ? `Request ${plan.name}`
                          : `Upgrade to ${plan.name}`}
                    </span>
                    {!isCurrent && <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </button>
                ) : (
                  <p className="text-xs text-slate-500">Owner/admin required to change plan.</p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bank Transfer Instructions (visible to owner/admin when configured or requested) */}
      {canManageBilling &&
        (instructions?.configured ||
          hasPendingManualRequest ||
          checkoutInfo?.provider === 'manual') && (
          <section
            id="manual-instructions"
            className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Bank transfer instructions
            </h2>
            {instructions?.configured ? (
              <dl className="grid gap-3 border-t border-slate-100 pt-3 text-sm md:grid-cols-2">
                {instructions.bankName && (
                  <div>
                    <dt className="text-xs text-slate-500">Bank name</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">{instructions.bankName}</dd>
                  </div>
                )}
                {instructions.accountTitle && (
                  <div>
                    <dt className="text-xs text-slate-500">Account title</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {instructions.accountTitle}
                    </dd>
                  </div>
                )}
                {instructions.accountNumber && (
                  <div>
                    <dt className="text-xs text-slate-500">Account number</dt>
                    <dd className="mt-0.5 font-mono text-slate-900">
                      {instructions.accountNumber}
                    </dd>
                  </div>
                )}
                {instructions.iban && (
                  <div>
                    <dt className="text-xs text-slate-500">IBAN</dt>
                    <dd className="mt-0.5 font-mono text-slate-900 wrap-anywhere">
                      {instructions.iban}
                    </dd>
                  </div>
                )}
                {instructions.instructions && (
                  <div className="md:col-span-2">
                    <dt className="text-xs text-slate-500">Reference &amp; verification notes</dt>
                    <dd className="mt-0.5 text-slate-700 wrap-anywhere">
                      {instructions.instructions}
                    </dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="border-t border-slate-100 pt-3 text-xs text-slate-600">
                Your billing request has been logged. Bank transfer details are being finalized by
                the platform operator; include your workspace slug ({tenantSlug}) when submitting
                payment proof for Super Admin activation.
              </p>
            )}
          </section>
        )}

      {/* Super Admin Manual Activation Panel (strictly visible to platform_admins) */}
      {isPlatformAdmin && (
        <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 sm:p-6 space-y-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-800" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Super Admin: Manual subscription activation
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Activate this workspace&apos;s plan for 30 days after verifying payment receipt.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-auto sm:min-w-44">
              <label
                htmlFor="super-admin-plan"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Target plan
              </label>
              <select
                id="super-admin-plan"
                disabled={isPending}
                value={selectedPlanForAdmin}
                onChange={(e) => setSelectedPlanForAdmin(e.target.value as PlanCode)}
                className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.name} ({p.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="w-full sm:w-auto sm:min-w-52 sm:flex-1">
              <label
                htmlFor="super-admin-manual-ref"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Manual reference (bank receipt / slip ID)
              </label>
              <input
                id="super-admin-manual-ref"
                type="text"
                maxLength={200}
                disabled={isPending}
                value={adminManualReference}
                onChange={(e) => setAdminManualReference(e.target.value)}
                placeholder="e.g. BANK-TXN-84920"
                className="w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-base md:text-sm text-slate-900"
              />
            </div>

            <button
              type="button"
              disabled={isPending}
              onClick={() => handleAdminActivate(selectedPlanForAdmin)}
              className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {isPending ? 'Activating...' : 'Verify payment & activate'}
            </button>
          </div>

          {adminFeedback && (
            <p
              role="status"
              className={`text-xs ${
                adminFeedback.type === 'ok' ? 'text-teal-900' : 'text-red-800'
              }`}
            >
              {adminFeedback.text}
            </p>
          )}
        </section>
      )}

      {/* Recent Billing Requests / Audit Events */}
      {canManageBilling && recentRequests.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Recent billing activity</h2>
          <ul className="divide-y divide-slate-100 text-xs">
            {recentRequests.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    {item.action.replace('billing.', '').replace(/_/g, ' ')}
                    {item.planName ? ` · ${item.planName}` : ''}
                  </p>
                  {(item.requestId || item.manualReference) && (
                    <p className="font-mono text-[11px] text-slate-500 wrap-anywhere">
                      {item.requestId ? `Ref: ${item.requestId.slice(0, 8)} · ` : ''}
                      {item.manualReference ? `Slip: ${item.manualReference} · ` : ''}
                      {item.status.replace(/_/g, ' ')}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isPlatformAdmin &&
                    item.action === 'billing.manual_request' &&
                    item.planCode && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPlanForAdmin(item.planCode as PlanCode);
                          setAdminRequestId(item.requestId);
                          setAdminManualReference(
                            item.manualReference ??
                              (item.requestId ? `REQ-${item.requestId.slice(0, 8)}` : '')
                          );
                        }}
                        className="inline-flex min-h-11 items-center rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Load
                      </button>
                    )}
                  <time
                    dateTime={item.createdAt}
                    className="font-mono tabular-nums text-slate-500"
                  >
                  {new Date(item.createdAt).toLocaleString('en-PK', {
                    timeZone: timezone,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                  </time>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
