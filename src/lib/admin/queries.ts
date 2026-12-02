import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { readSeatLimit, tryReadCanonicalPlanLimit } from '@/lib/plans/limits';
import type {
  BillingInterval,
  CanonicalPlanFeatures,
  CanonicalPlanLimits,
  PlanCode,
  SubscriptionProvider,
  SubscriptionStatus,
  TenantStatus,
} from '@/types/database';

export interface AdminOverviewStats {
  currentPeriodStart: string;
  tenantsCount: number;
  activeTenantsCount: number;
  suspendedTenantsCount: number;
  activeSubscriptionsCount: number;
  leadsThisMonth: number;
  aiCallsThisMonth: number;
  emailsThisMonth: number;
  failedJobsCount: number;
  recentAuditLogs: AdminAuditLogItem[];
}

export interface AdminTenantSummary {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  businessType: string;
  timezone: string;
  ownerUserId: string;
  createdAt: string;
  planCode: PlanCode;
  planName: string;
  subscriptionStatus: SubscriptionStatus;
  activeMembersCount: number;
  leadsThisMonth: number;
  aiCallsThisMonth: number;
}

export interface AdminPlanItem {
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
  createdAt: string;
}

export interface AdminSubscriptionItem {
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

export interface AdminManualBillingRequestItem {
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

export interface AdminUsageItem {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantStatus: TenantStatus;
  periodStart: string;
  planName: string;
  leadsCount: number;
  leadsLimit: number | null;
  aiCalls: number;
  aiCallsLimit: number | null;
  emailsSent: number;
  emailsLimit: number | null;
  seatsLimit: number | null;
  updatedAt: string;
}

export interface AdminAuditLogItem {
  id: string;
  actorUserId: string | null;
  actorDisplayName: string | null;
  tenantId: string | null;
  tenantName: string | null;
  tenantSlug: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

function getCurrentMonthStartIso(): string {
  return `${new Date().toISOString().slice(0, 7)}-01`;
}

export async function getAdminOverviewStats(
  adminClient: SupabaseClient = createAdminClient()
): Promise<AdminOverviewStats> {
  const currentPeriodStart = getCurrentMonthStartIso();

  const [
    { count: tenantsCount },
    { count: suspendedTenantsCount },
    { count: activeSubscriptionsCount },
    { data: usageRows },
    { count: failedJobsCount },
    recentAuditLogs,
  ] = await Promise.all([
    adminClient.from('tenants').select('id', { count: 'exact', head: true }).neq('status', 'deleted'),
    adminClient
      .from('tenants')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'suspended'),
    adminClient
      .from('subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'active'),
    adminClient
      .from('usage_monthly')
      .select('leads_count, ai_calls, emails_sent')
      .eq('period_start', currentPeriodStart),
    adminClient
      .from('automation_jobs')
      .select('id', { count: 'exact', head: true })
      .in('status', ['failed', 'dead_letter']),
    listAdminAuditLogs({ limit: 8 }, adminClient),
  ]);

  let leadsThisMonth = 0;
  let aiCallsThisMonth = 0;
  let emailsThisMonth = 0;

  for (const row of usageRows ?? []) {
    leadsThisMonth += Number(row.leads_count ?? 0);
    aiCallsThisMonth += Number(row.ai_calls ?? 0);
    emailsThisMonth += Number(row.emails_sent ?? 0);
  }

  const totalTenants = tenantsCount ?? 0;
  const suspendedCount = suspendedTenantsCount ?? 0;

  return {
    currentPeriodStart,
    tenantsCount: totalTenants,
    activeTenantsCount: Math.max(0, totalTenants - suspendedCount),
    suspendedTenantsCount: suspendedCount,
    activeSubscriptionsCount: activeSubscriptionsCount ?? 0,
    leadsThisMonth,
    aiCallsThisMonth,
    emailsThisMonth,
    failedJobsCount: failedJobsCount ?? 0,
    recentAuditLogs,
  };
}

export async function listAdminTenants(
  adminClient: SupabaseClient = createAdminClient()
): Promise<AdminTenantSummary[]> {
  const currentPeriodStart = getCurrentMonthStartIso();

  const [{ data: tenants }, { data: subscriptions }, { data: members }, { data: usageRows }] =
    await Promise.all([
      adminClient
        .from('tenants')
        .select('id, name, slug, status, business_type, timezone, owner_user_id, created_at')
        .neq('status', 'deleted')
        .order('created_at', { ascending: false }),
      adminClient
        .from('subscriptions')
        .select('tenant_id, status, plans(code, name)'),
      adminClient
        .from('tenant_members')
        .select('tenant_id, status')
        .in('status', ['active', 'invited']),
      adminClient
        .from('usage_monthly')
        .select('tenant_id, leads_count, ai_calls')
        .eq('period_start', currentPeriodStart),
    ]);

  const subMap = new Map<
    string,
    { planCode: PlanCode; planName: string; status: SubscriptionStatus }
  >();
  for (const row of subscriptions ?? []) {
    const joinedPlan = Array.isArray(row.plans) ? row.plans[0] : row.plans;
    const planObj = joinedPlan as { code?: string; name?: string } | null;
    subMap.set(row.tenant_id as string, {
      planCode: (planObj?.code as PlanCode | undefined) ?? 'free',
      planName: planObj?.name ?? 'Free Pilot',
      status: (row.status as SubscriptionStatus | undefined) ?? 'active',
    });
  }

  const memberCountMap = new Map<string, number>();
  for (const m of members ?? []) {
    const tId = m.tenant_id as string;
    memberCountMap.set(tId, (memberCountMap.get(tId) ?? 0) + 1);
  }

  const usageMap = new Map<string, { leadsCount: number; aiCalls: number }>();
  for (const u of usageRows ?? []) {
    usageMap.set(u.tenant_id as string, {
      leadsCount: Number(u.leads_count ?? 0),
      aiCalls: Number(u.ai_calls ?? 0),
    });
  }

  return (tenants ?? []).map((t) => {
    const id = t.id as string;
    const sub = subMap.get(id);
    const usage = usageMap.get(id);
    return {
      id,
      name: t.name as string,
      slug: t.slug as string,
      status: (t.status as TenantStatus | undefined) ?? 'active',
      businessType: (t.business_type as string) ?? 'other',
      timezone: (t.timezone as string) ?? 'UTC',
      ownerUserId: t.owner_user_id as string,
      createdAt: t.created_at as string,
      planCode: sub?.planCode ?? 'free',
      planName: sub?.planName ?? 'Free Pilot',
      subscriptionStatus: sub?.status ?? 'active',
      activeMembersCount: memberCountMap.get(id) ?? 0,
      leadsThisMonth: usage?.leadsCount ?? 0,
      aiCallsThisMonth: usage?.aiCalls ?? 0,
    };
  });
}

export async function listAdminPlans(
  adminClient: SupabaseClient = createAdminClient()
): Promise<AdminPlanItem[]> {
  const { data } = await adminClient
    .from('plans')
    .select(
      'id, code, name, price, currency, billing_interval, limits_json, features_json, active, sort_order, created_at'
    )
    .order('sort_order', { ascending: true })
    .order('price', { ascending: true });

  return (data ?? []).map((row) => ({
    id: row.id as string,
    code: row.code as PlanCode,
    name: row.name as string,
    price: Number(row.price ?? 0),
    currency: (row.currency as string) || 'USD',
    billingInterval: ((row.billing_interval as BillingInterval | undefined) ?? 'month'),
    limitsJson: ((row.limits_json as CanonicalPlanLimits | null) ?? {}) as CanonicalPlanLimits,
    featuresJson: ((row.features_json as CanonicalPlanFeatures | null) ?? {}) as CanonicalPlanFeatures,
    active: Boolean(row.active),
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 100,
    createdAt: row.created_at as string,
  }));
}

export async function listAdminSubscriptions(
  adminClient: SupabaseClient = createAdminClient()
): Promise<{
  subscriptions: AdminSubscriptionItem[];
  tenants: Array<{ id: string; name: string; slug: string; status: TenantStatus }>;
  plans: AdminPlanItem[];
  pendingManualRequests: AdminManualBillingRequestItem[];
}> {
  const [{ data: subRows }, { data: tenantRows }, plans, { data: requestRows }, { data: activatedRows }] =
    await Promise.all([
      adminClient
        .from('subscriptions')
        .select(
          'id, tenant_id, plan_id, provider, status, current_period_start, current_period_end, manual_reference, updated_at'
        )
        .order('updated_at', { ascending: false }),
      adminClient
        .from('tenants')
        .select('id, name, slug, status')
        .neq('status', 'deleted')
        .order('name', { ascending: true }),
      listAdminPlans(adminClient),
      adminClient
        .from('audit_logs')
        .select('id, tenant_id, metadata, created_at')
        .eq('action', 'billing.manual_request')
        .order('created_at', { ascending: false })
        .limit(20),
      adminClient
        .from('audit_logs')
        .select('metadata')
        .eq('action', 'billing.manual_activated')
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

  const tenantMap = new Map(
    (tenantRows ?? []).map((t) => [
      t.id as string,
      {
        id: t.id as string,
        name: t.name as string,
        slug: t.slug as string,
        status: (t.status as TenantStatus | undefined) ?? 'active',
      },
    ])
  );

  const planMap = new Map(plans.map((p) => [p.id, p]));

  const subscriptions: AdminSubscriptionItem[] = (subRows ?? []).map((s) => {
    const tenant = tenantMap.get(s.tenant_id as string);
    const plan = planMap.get(s.plan_id as string);
    return {
      id: s.id as string,
      tenantId: s.tenant_id as string,
      tenantName: tenant?.name ?? 'Unknown workspace',
      tenantSlug: tenant?.slug ?? 'unknown',
      tenantStatus: tenant?.status ?? 'active',
      planId: s.plan_id as string,
      planCode: plan?.code ?? 'free',
      planName: plan?.name ?? 'Unknown plan',
      provider: (s.provider as SubscriptionProvider | undefined) ?? 'internal',
      status: (s.status as SubscriptionStatus | undefined) ?? 'active',
      currentPeriodStart: (s.current_period_start as string | null) ?? s.updated_at as string,
      currentPeriodEnd: (s.current_period_end as string | null) ?? null,
      manualReference: (s.manual_reference as string | null | undefined) ?? null,
      updatedAt: s.updated_at as string,
    };
  });

  const fulfilledRequestIds = new Set<string>();
  for (const act of activatedRows ?? []) {
    const meta = (act.metadata as Record<string, unknown> | null) ?? {};
    if (typeof meta.request_id === 'string' && meta.request_id.length > 0) {
      fulfilledRequestIds.add(meta.request_id);
    }
  }

  const pendingManualRequests: AdminManualBillingRequestItem[] = (requestRows ?? [])
    .filter((row) => {
      const meta = (row.metadata as Record<string, unknown> | null) ?? {};
      const reqId = typeof meta.request_id === 'string' ? meta.request_id : null;
      return !reqId || !fulfilledRequestIds.has(reqId);
    })
    .map((row) => {
      const meta = (row.metadata as Record<string, unknown> | null) ?? {};
      const tenant = row.tenant_id ? tenantMap.get(row.tenant_id as string) : undefined;
      return {
        id: row.id as string,
        tenantId: (row.tenant_id as string | null) ?? null,
        tenantName: tenant?.name ?? null,
        tenantSlug:
          tenant?.slug ?? (typeof meta.tenant_slug === 'string' ? meta.tenant_slug : null),
        planId: typeof meta.plan_id === 'string' ? meta.plan_id : null,
        planCode: typeof meta.plan_code === 'string' ? (meta.plan_code as PlanCode) : null,
        planName: typeof meta.plan_name === 'string' ? meta.plan_name : null,
        requestId: typeof meta.request_id === 'string' ? meta.request_id : null,
        manualReference:
          typeof meta.manual_reference === 'string' ? meta.manual_reference : null,
        createdAt: row.created_at as string,
      };
    });

  return {
    subscriptions,
    tenants: Array.from(tenantMap.values()),
    plans,
    pendingManualRequests,
  };
}

export async function listAdminUsageMonthly(
  periodStartFilter?: string,
  adminClient: SupabaseClient = createAdminClient()
): Promise<{
  selectedPeriod: string;
  availablePeriods: string[];
  rows: AdminUsageItem[];
}> {
  const currentPeriod = getCurrentMonthStartIso();
  const validPeriod =
    periodStartFilter && /^\d{4}-\d{2}-01$/.test(periodStartFilter)
      ? periodStartFilter
      : currentPeriod;

  const [{ data: periodRows }, { data: usageRows }, { data: tenantRows }, { data: subRows }] =
    await Promise.all([
      adminClient
        .from('usage_monthly')
        .select('period_start')
        .order('period_start', { ascending: false })
        .limit(120),
      adminClient
        .from('usage_monthly')
        .select('id, tenant_id, period_start, leads_count, ai_calls, emails_sent, updated_at')
        .eq('period_start', validPeriod)
        .order('leads_count', { ascending: false }),
      adminClient.from('tenants').select('id, name, slug, status'),
      adminClient
        .from('subscriptions')
        .select('tenant_id, plans(name, limits_json)'),
    ]);

  const periodSet = new Set<string>([currentPeriod, validPeriod]);
  for (const p of periodRows ?? []) {
    if (typeof p.period_start === 'string') {
      periodSet.add(p.period_start);
    }
  }
  const availablePeriods = Array.from(periodSet).sort((a, b) => b.localeCompare(a));

  const tenantMap = new Map(
    (tenantRows ?? []).map((t) => [
      t.id as string,
      {
        name: t.name as string,
        slug: t.slug as string,
        status: (t.status as TenantStatus | undefined) ?? 'active',
      },
    ])
  );

  const planLimitMap = new Map<
    string,
    { planName: string; limits: CanonicalPlanLimits }
  >();
  for (const s of subRows ?? []) {
    const joined = Array.isArray(s.plans) ? s.plans[0] : s.plans;
    const planObj = joined as {
      name?: string;
      limits_json?: CanonicalPlanLimits;
    } | null;
    planLimitMap.set(s.tenant_id as string, {
      planName: planObj?.name ?? 'Free Pilot',
      limits: (planObj?.limits_json ?? {}) as CanonicalPlanLimits,
    });
  }

  const rows: AdminUsageItem[] = (usageRows ?? []).map((u) => {
    const tenantId = u.tenant_id as string;
    const tenant = tenantMap.get(tenantId);
    const planInfo = planLimitMap.get(tenantId);
    const limits = planInfo?.limits ?? {};

    return {
      id: u.id as string,
      tenantId,
      tenantName: tenant?.name ?? 'Unknown workspace',
      tenantSlug: tenant?.slug ?? 'unknown',
      tenantStatus: tenant?.status ?? 'active',
      periodStart: u.period_start as string,
      planName: planInfo?.planName ?? 'Free Pilot',
      leadsCount: Number(u.leads_count ?? 0),
      leadsLimit: tryReadCanonicalPlanLimit(limits, 'leads_per_month'),
      aiCalls: Number(u.ai_calls ?? 0),
      aiCallsLimit: tryReadCanonicalPlanLimit(limits, 'ai_calls_per_month'),
      emailsSent: Number(u.emails_sent ?? 0),
      emailsLimit: tryReadCanonicalPlanLimit(limits, 'emails_per_month'),
      seatsLimit: readSeatLimit(limits),
      updatedAt: u.updated_at as string,
    };
  });

  return {
    selectedPeriod: validPeriod,
    availablePeriods,
    rows,
  };
}

export async function listAdminAuditLogs(
  filters: { actionPrefix?: string; tenantId?: string; limit?: number } = {},
  adminClient: SupabaseClient = createAdminClient()
): Promise<AdminAuditLogItem[]> {
  const limit = Math.min(Math.max(filters.limit ?? 100, 1), 200);

  let query = adminClient
    .from('audit_logs')
    .select('id, actor_user_id, tenant_id, action, target_type, target_id, metadata, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (filters.tenantId) {
    query = query.eq('tenant_id', filters.tenantId);
  }
  if (filters.actionPrefix) {
    query = query.ilike('action', `${filters.actionPrefix}%`);
  }

  const { data: logs } = await query;
  const rows = logs ?? [];

  const tenantIds = Array.from(
    new Set(rows.map((r) => r.tenant_id).filter((v): v is string => typeof v === 'string'))
  );
  const actorIds = Array.from(
    new Set(rows.map((r) => r.actor_user_id).filter((v): v is string => typeof v === 'string'))
  );

  const [{ data: tenants }, { data: profiles }] = await Promise.all([
    tenantIds.length > 0
      ? adminClient.from('tenants').select('id, name, slug').in('id', tenantIds)
      : Promise.resolve({ data: [] }),
    actorIds.length > 0
      ? adminClient.from('profiles').select('id, display_name').in('id', actorIds)
      : Promise.resolve({ data: [] }),
  ]);

  const tenantMap = new Map(
    (tenants ?? []).map((t) => [t.id as string, { name: t.name as string, slug: t.slug as string }])
  );
  const profileMap = new Map(
    (profiles ?? []).map((p) => [p.id as string, (p.display_name as string) || null])
  );

  return rows.map((r) => {
    const tenant = r.tenant_id ? tenantMap.get(r.tenant_id as string) : undefined;
    const actorId = (r.actor_user_id as string | null) ?? null;
    return {
      id: r.id as string,
      actorUserId: actorId,
      actorDisplayName: actorId ? (profileMap.get(actorId) ?? null) : null,
      tenantId: (r.tenant_id as string | null) ?? null,
      tenantName: tenant?.name ?? null,
      tenantSlug: tenant?.slug ?? null,
      action: r.action as string,
      targetType: (r.target_type as string | null) ?? 'unknown',
      targetId: (r.target_id as string | null) ?? '',
      metadata: (r.metadata as Record<string, unknown> | null) ?? {},
      createdAt: r.created_at as string,
    };
  });
}
