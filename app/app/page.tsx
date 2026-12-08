import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import clsx from 'clsx';
import { OverviewQuickActions } from '@/components/app/overview/OverviewQuickActions';
import {
  buildEmbedIframeSnippet,
  buildPublicFormUrl,
  getCurrentUtcMonthStart,
  getUsageBarTone,
  parseDashboardStatsRpc,
  parsePlanLimits,
  type DashboardMetrics,
} from '@/lib/dashboard/stats';
import type { Json } from '@/lib/database.types';
import {
  formatInTenantTimezone,
  getSourceLabel,
  getStatusLabel,
  LEAD_STATUS_OPTIONS,
} from '@/lib/leads/constants';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Overview',
  robots: {
    index: false,
    follow: false,
  },
};

function getStatusBarColor(status: string): string {
  switch (status) {
    case 'new':
      return 'bg-sky-600';
    case 'ai_qualified':
      return 'bg-emerald-600';
    case 'contacted':
      return 'bg-indigo-600';
    case 'follow_up_due':
      return 'bg-amber-500';
    case 'converted':
      return 'bg-emerald-700';
    case 'closed_lost':
      return 'bg-slate-400';
    case 'unsubscribed':
      return 'bg-red-500';
    default:
      return 'bg-slate-500';
  }
}

function getActivityLabel(eventType: string, payload: Json | null): string {
  const data =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, Json | undefined>)
      : null;

  switch (eventType) {
    case 'created':
      return 'Lead created';
    case 'ai_analyzed':
      return data?.failed === true
        ? 'AI analysis flagged for manual review'
        : 'AI qualification completed';
    case 'whatsapp_click':
      return 'WhatsApp reply opened';
    case 'email_sent':
      return typeof data?.subject === 'string' && data.subject
        ? `Email sent: ${data.subject}`
        : 'Email reply sent';
    case 'status_change':
      return typeof data?.to === 'string'
        ? `Status updated to ${getStatusLabel(data.to)}`
        : 'Status changed';
    case 'note':
      return typeof data?.note === 'string' && data.note
        ? data.note
        : 'Note added';
    case 'reminder':
      return 'Follow-up reminder due';
    case 'call':
      return 'Call logged';
    default:
      return eventType.replace(/_/g, ' ');
  }
}

async function resolvePublicOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to validated request host fallback.
    }
  }

  const reqHeaders = await headers();
  const forwardedHost = reqHeaders.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || reqHeaders.get('host')?.trim();
  if (host && /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host)) {
    const rawProto = reqHeaders.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const isLocal =
      host.startsWith('localhost') || host.startsWith('127.0.0.1');
    const proto =
      rawProto === 'http' || rawProto === 'https'
        ? rawProto
        : isLocal
          ? 'http'
          : 'https';
    return `${proto}://${host}`;
  }

  return 'http://localhost:3000';
}

export default async function AppOverviewPage() {
  const membership = await requireCurrentTenant();
  const supabase = await createClient();
  const tenantId = membership.tenant.id;
  const currentMonthStart = getCurrentUtcMonthStart();
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  // Run all tenant-scoped RLS queries in parallel so the Overview renders quickly.
  const [
    rpcResponse,
    activeLeadsRes,
    analysesRes,
    recentEventsRes,
    usageRes,
    subscriptionRes,
    publicFormRes,
    origin,
  ] = await Promise.all([
    supabase.rpc('dashboard_stats', { p_tenant: tenantId }),
    supabase
      .from('leads')
      .select('id, status, source, created_at')
      .eq('tenant_id', tenantId)
      .is('archived_at', null),
    supabase
      .from('lead_ai_analyses')
      .select('lead_id, requires_review, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false }),
    supabase
      .from('lead_events')
      .select('id, lead_id, event_type, payload, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('usage_monthly')
      .select('leads_count, ai_calls, emails_sent')
      .eq('tenant_id', tenantId)
      .gte('period_start', currentMonthStart)
      .order('period_start', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('subscriptions')
      .select('plan_id, status, plans(name, limits)')
      .eq('tenant_id', tenantId)
      .in('status', ['active', 'trialing'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('public_forms')
      .select('public_form_id, active')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
    resolvePublicOrigin(),
  ]);

  const activeLeads = activeLeadsRes.data ?? [];
  const activeLeadIds = new Set(activeLeads.map((lead) => lead.id));

  // Build exact RLS fallback metrics matching the Leads list in case any RPC key is omitted.
  const fallbackByStatus: Record<string, number> = {};
  const fallbackBySource: Record<string, number> = {};
  let fallbackNew7d = 0;
  let fallbackAwaiting = 0;

  for (const lead of activeLeads) {
    fallbackByStatus[lead.status] = (fallbackByStatus[lead.status] ?? 0) + 1;
    const normalizedSource = lead.source === 'csv' ? 'csv_import' : lead.source;
    fallbackBySource[normalizedSource] =
      (fallbackBySource[normalizedSource] ?? 0) + 1;

    const createdMs = Date.parse(lead.created_at);
    if (!Number.isNaN(createdMs) && createdMs >= sevenDaysAgoMs) {
      fallbackNew7d += 1;
    }
    if (lead.status === 'new' || lead.status === 'ai_qualified') {
      fallbackAwaiting += 1;
    }
  }

  const latestAnalysisByLead = new Map<string, boolean>();
  for (const row of analysesRes.data ?? []) {
    if (!activeLeadIds.has(row.lead_id)) continue;
    if (!latestAnalysisByLead.has(row.lead_id)) {
      latestAnalysisByLead.set(row.lead_id, row.requires_review);
    }
  }
  let fallbackNeedsReview = 0;
  for (const requiresReview of latestAnalysisByLead.values()) {
    if (requiresReview) fallbackNeedsReview += 1;
  }

  const fallbackMetrics: DashboardMetrics = {
    totalLeads: activeLeads.length,
    newLast7Days: fallbackNew7d,
    needsHumanReview: fallbackNeedsReview,
    awaitingFirstReply: fallbackAwaiting,
    byStatus: fallbackByStatus,
    bySource: fallbackBySource,
  };

  const metrics = rpcResponse.error
    ? fallbackMetrics
    : parseDashboardStatsRpc(rpcResponse.data, fallbackMetrics);

  // Merge any legacy 'csv' source key into 'csv_import' so source bars never split.
  const mergedSources: Record<string, number> = {};
  for (const [src, count] of Object.entries(metrics.bySource)) {
    const key = src === 'csv' ? 'csv_import' : src;
    mergedSources[key] = (mergedSources[key] ?? 0) + count;
  }
  const sourceEntries = Object.entries(mergedSources).sort(
    (a, b) => b[1] - a[1]
  );

  const recentEvents = recentEventsRes.data ?? [];
  const eventLeadIds = Array.from(new Set(recentEvents.map((e) => e.lead_id)));
  const joinedPlanRaw = subscriptionRes.data?.plans ?? null;
  const joinedPlan = Array.isArray(joinedPlanRaw)
    ? (joinedPlanRaw[0] ?? null)
    : joinedPlanRaw;
  const activePlanId = subscriptionRes.data?.plan_id ?? null;

  const [eventLeadsRes, fallbackPlanRes] = await Promise.all([
    eventLeadIds.length > 0
      ? supabase
          .from('leads')
          .select('id, name')
          .eq('tenant_id', tenantId)
          .in('id', eventLeadIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    !joinedPlan && activePlanId
      ? supabase
          .from('plans')
          .select('name, limits')
          .eq('id', activePlanId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const leadNameById: Record<string, string> = {};
  for (const item of eventLeadsRes.data ?? []) {
    leadNameById[item.id] = item.name;
  }

  const resolvedPlan = joinedPlan ?? fallbackPlanRes.data;
  const planName = resolvedPlan?.name ?? 'Starter';
  const planLimits = parsePlanLimits(resolvedPlan?.limits);
  const usageRow = usageRes.data ?? {
    leads_count: 0,
    ai_calls: 0,
    emails_sent: 0,
  };

  const usageMeters = [
    {
      label: 'Leads captured',
      used: usageRow.leads_count,
      limit: planLimits.leads,
    },
    {
      label: 'AI calls',
      used: usageRow.ai_calls,
      limit: planLimits.aiCalls,
    },
    {
      label: 'Emails sent',
      used: usageRow.emails_sent,
      limit: planLimits.emails,
    },
  ];

  const activePublicFormId =
    publicFormRes.data && publicFormRes.data.active
      ? publicFormRes.data.public_form_id
      : publicFormRes.data?.public_form_id ?? null;

  const publicFormUrl = activePublicFormId
    ? buildPublicFormUrl(origin, activePublicFormId)
    : null;
  const embedSnippet = publicFormUrl
    ? buildEmbedIframeSnippet(publicFormUrl, membership.tenant.name)
    : null;

  const maxStatusCount = Math.max(
    1,
    ...LEAD_STATUS_OPTIONS.map((opt) => metrics.byStatus[opt.value] ?? 0)
  );
  const maxSourceCount = Math.max(
    1,
    ...sourceEntries.map(([, count]) => count)
  );

  const monthLabel = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${currentMonthStart}T00:00:00Z`));

  return (
    <section aria-labelledby="overview-heading" className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1
            id="overview-heading"
            className="text-2xl font-semibold tracking-tight text-slate-900"
          >
            Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pipeline summary, recent activity, and monthly plan usage for{' '}
            {membership.tenant.name}.
          </p>
        </div>

        <OverviewQuickActions
          publicFormUrl={publicFormUrl}
          embedSnippet={embedSnippet}
        />
      </div>

      {/* KPI summary cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/app/leads"
          className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
        >
          <p className="text-xs font-medium text-slate-500">Total leads</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {metrics.totalLeads.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">Active in workspace</p>
        </Link>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            New in last 7 days
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {metrics.newLast7Days.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">Recent inquiries</p>
        </div>

        <Link
          href="/app/leads"
          className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
        >
          <p className="text-xs font-medium text-slate-500">
            Needs human review
          </p>
          <p
            className={clsx(
              'mt-2 text-3xl font-semibold tracking-tight tabular-nums',
              metrics.needsHumanReview > 0
                ? 'text-amber-700'
                : 'text-slate-900'
            )}
          >
            {metrics.needsHumanReview.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {metrics.needsHumanReview > 0
              ? 'Flagged for manual check'
              : 'All reviewed'}
          </p>
        </Link>

        <Link
          href="/app/leads?status=new"
          className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
        >
          <p className="text-xs font-medium text-slate-500">
            Awaiting first reply
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-emerald-700 tabular-nums">
            {metrics.awaitingFirstReply.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Status: New or AI Qualified
          </p>
        </Link>
      </div>

      {/* Status bar chart & source breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Leads by status
            </h2>
            <Link
              href="/app/leads"
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              View all
            </Link>
          </div>

          {metrics.totalLeads === 0 ? (
            <p className="mt-6 text-sm text-slate-500">
              No active leads yet. Add a lead or share your public inquiry form
              to see status distribution.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {LEAD_STATUS_OPTIONS.map((opt) => {
                const count = metrics.byStatus[opt.value] ?? 0;
                const widthPct =
                  count > 0
                    ? Math.max(4, Math.round((count / maxStatusCount) * 100))
                    : 0;

                return (
                  <li key={opt.value}>
                    <Link
                      href={`/app/leads?status=${opt.value}`}
                      className="group block rounded-md py-0.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 group-hover:text-slate-900">
                          {opt.label}
                        </span>
                        <span className="font-mono text-slate-600 tabular-nums">
                          {count.toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        {widthPct > 0 && (
                          <div
                            className={clsx(
                              'h-full rounded-full transition-all duration-200',
                              getStatusBarColor(opt.value)
                            )}
                            style={{ width: `${widthPct}%` }}
                          />
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Leads by source
          </h2>

          {sourceEntries.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">
              Lead sources (Hosted Form, Manual Entry, CSV Import) will appear
              here once leads arrive.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {sourceEntries.map(([source, count]) => {
                const widthPct = Math.max(
                  4,
                  Math.round((count / maxSourceCount) * 100)
                );
                const sharePct =
                  metrics.totalLeads > 0
                    ? Math.round((count / metrics.totalLeads) * 100)
                    : 0;

                return (
                  <li key={source} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      href={`/app/leads?source=${encodeURIComponent(source)}`}
                      className="group block"
                    >
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-800 group-hover:text-slate-950">
                          {getSourceLabel(source)}
                        </span>
                        <span className="text-xs text-slate-600 tabular-nums">
                          <span className="font-mono font-medium text-slate-900">
                            {count.toLocaleString()}
                          </span>{' '}
                          <span aria-hidden="true">·</span> {sharePct}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-slate-700"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Monthly usage panel & recent activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Monthly usage
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {planName} plan <span aria-hidden="true">·</span> {monthLabel}
              </p>
            </div>
            <Link
              href="/app/usage"
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              Usage &amp; Plan
            </Link>
          </div>

          <div className="mt-5 space-y-4">
            {usageMeters.map((meter) => {
              const info = getUsageBarTone(meter.used, meter.limit);
              const barColorClass =
                info.tone === 'exceeded'
                  ? 'bg-red-600'
                  : info.tone === 'warning'
                    ? 'bg-orange-500'
                    : 'bg-emerald-700';

              return (
                <div key={meter.label}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700">
                      {meter.label}
                    </span>
                    <div className="flex items-center gap-2 tabular-nums">
                      {info.statusText && (
                        <span
                          className={clsx(
                            'font-medium',
                            info.tone === 'exceeded'
                              ? 'text-red-700'
                              : 'text-orange-700'
                          )}
                        >
                          {info.statusText}
                        </span>
                      )}
                      <span className="font-mono text-slate-900">
                        {meter.used.toLocaleString()} /{' '}
                        {meter.limit.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={meter.label}
                    aria-valuemin={0}
                    aria-valuemax={meter.limit}
                    aria-valuenow={meter.used}
                    className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className={clsx(
                        'h-full rounded-full transition-all duration-200',
                        barColorClass
                      )}
                      style={{ width: `${info.clampedPercent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {usageMeters.some(
            (meter) => getUsageBarTone(meter.used, meter.limit).tone === 'exceeded'
          ) && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              One or more monthly plan limits have been reached.{' '}
              <Link
                href="/app/usage"
                className="font-semibold underline underline-offset-2 hover:text-red-950"
              >
                Review Usage &amp; Plan or request an upgrade
              </Link>
              .
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent activity
            </h2>
            <Link
              href="/app/leads"
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800"
            >
              All leads
            </Link>
          </div>

          {recentEvents.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">
              No lead activity recorded yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {recentEvents.map((event) => {
                const leadName = leadNameById[event.lead_id] || 'Lead';
                return (
                  <li
                    key={event.id}
                    className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/app/leads/${event.lead_id}`}
                        className="text-sm font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                      >
                        {leadName}
                      </Link>
                      <p className="truncate text-xs text-slate-600">
                        {getActivityLabel(event.event_type, event.payload)}
                      </p>
                    </div>
                    <time
                      dateTime={event.created_at}
                      className="shrink-0 text-xs text-slate-500 tabular-nums"
                    >
                      {formatInTenantTimezone(
                        event.created_at,
                        membership.tenant.timezone
                      )}
                    </time>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
