import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { z } from 'zod';
import { ActivatePlanForm } from '@/components/admin/ActivatePlanForm';
import { requireSuperAdmin } from '@/lib/admin/auth';
import { getCurrentUtcMonthStart } from '@/lib/dashboard/stats';
import { formatInTenantTimezone } from '@/lib/leads/constants';
import { formatPlanPrice, normalizePlanRow } from '@/lib/plans/normalize';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Tenant Details',
};

const uuidSchema = z.string().uuid();

export default async function AdminTenantDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSuperAdmin();
  const { id } = await params;

  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const admin = createAdminClient();
  const currentMonthStart = getCurrentUtcMonthStart();

  const [
    tenantRes,
    subRes,
    plansRes,
    usageRes,
    membersCountRes,
    leadsCountRes,
    auditRes,
  ] = await Promise.all([
    admin.from('tenants').select('*').eq('id', id).maybeSingle(),
    admin
      .from('subscriptions')
      .select('*')
      .eq('tenant_id', id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin.from('plans').select('*'),
    admin
      .from('usage_monthly')
      .select('leads_count, ai_calls, emails_sent')
      .eq('tenant_id', id)
      .gte('period_start', currentMonthStart)
      .order('period_start', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from('tenant_members')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', id)
      .eq('status', 'active'),
    admin
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', id)
      .is('archived_at', null),
    admin
      .from('audit_logs')
      .select('id, actor_user_id, action, details, created_at')
      .eq('tenant_id', id)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const tenant = tenantRes.data;
  if (!tenant) {
    notFound();
  }

  const plans = (plansRes.data ?? [])
    .map((row) => normalizePlanRow(row as unknown as Record<string, unknown>))
    .sort((a, b) => a.priceMinor - b.priceMinor || a.name.localeCompare(b.name));

  const currentPlan = subRes.data
    ? plans.find((p) => p.id === subRes.data?.plan_id) ?? null
    : null;

  const usage = usageRes.data ?? {
    leads_count: 0,
    ai_calls: 0,
    emails_sent: 0,
  };

  return (
    <section aria-labelledby="tenant-detail-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to all tenants</span>
          </Link>
          <h1
            id="tenant-detail-heading"
            className="mt-2 text-2xl font-semibold tracking-tight text-slate-900"
          >
            {tenant.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Slug: <span className="font-mono text-slate-800">{tenant.slug}</span>{' '}
            <span aria-hidden="true">·</span>{' '}
            {tenant.business_type.replace(/_/g, ' ')}{' '}
            <span aria-hidden="true">·</span> {tenant.timezone}
          </p>
        </div>
      </div>

      {/* Subscription & Usage Cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Subscription &amp; workspace details
          </h2>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Current plan</dt>
              <dd className="font-medium text-slate-900">
                {currentPlan
                  ? `${currentPlan.name} (${currentPlan.code}) — ${formatPlanPrice(currentPlan.priceMinor, currentPlan.currency)}`
                  : 'None'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Status</dt>
              <dd className="font-medium capitalize text-slate-900">
                {subRes.data?.status?.replace(/_/g, ' ') ?? 'none'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Period ends</dt>
              <dd className="text-slate-900 tabular-nums">
                {subRes.data?.current_period_end
                  ? formatInTenantTimezone(
                      subRes.data.current_period_end,
                      tenant.timezone
                    )
                  : '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Active members / seats</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                {(membersCountRes.count ?? 0).toLocaleString()} /{' '}
                {(currentPlan?.limits.staff_seats ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Total active leads</dt>
              <dd className="font-mono text-slate-900 tabular-nums">
                {(leadsCountRes.count ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">Support email</dt>
              <dd className="text-slate-900">{tenant.support_email || '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            This month&apos;s usage vs limits
          </h2>
          <dl className="divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-600">Leads captured</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {usage.leads_count.toLocaleString()} /{' '}
                {(currentPlan?.limits.leads_per_month ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-600">AI calls</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {usage.ai_calls.toLocaleString()} /{' '}
                {(currentPlan?.limits.ai_calls_per_month ?? 0).toLocaleString()}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-slate-600">Emails sent</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {usage.emails_sent.toLocaleString()} /{' '}
                {(currentPlan?.limits.emails_per_month ?? 0).toLocaleString()}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Activate Plan Action */}
      <ActivatePlanForm
        tenantId={tenant.id}
        tenantTimezone={tenant.timezone}
        currentPlanCode={currentPlan?.code ?? null}
        plans={plans}
      />

      {/* Tenant Audit History */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Recent audit entries for {tenant.name}
          </h2>
          <Link
            href="/admin/audit"
            className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
          >
            All audit logs
          </Link>
        </div>

        {(auditRes.data ?? []).length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            No audit entries recorded for this workspace yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-4 py-3">When</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(auditRes.data ?? []).map((entry) => (
                  <tr key={entry.id} className="align-top">
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatInTenantTimezone(entry.created_at, tenant.timezone)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {entry.details ? JSON.stringify(entry.details) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
