import 'server-only';
import { createClient as createAnonSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicEnv, isPublicEnvConfigured } from '@/lib/env';
import {
  getConfiguredBillingProviderName,
  getManualBillingInstructions,
  type ManualBankInstructions,
} from '@/lib/env.server';
import {
  readCsvExportEnabled,
  readSeatLimit,
  tryReadCanonicalPlanLimit,
} from '@/lib/plans/limits';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type {
  BillingInterval,
  CanonicalPlanFeatures,
  CanonicalPlanLimits,
  MemberStatus,
  PlanCode,
  PlanRecord,
  SubscriptionProvider,
  SubscriptionStatus,
  TenantRole,
} from '@/types/database';

export interface PublicPlanSummary {
  id: string;
  code: PlanCode;
  name: string;
  price: number;
  currency: string;
  billingInterval: BillingInterval;
  limitsJson: CanonicalPlanLimits;
  featuresJson: CanonicalPlanFeatures;
}

export async function listActivePublicPlans(): Promise<{
  configured: boolean;
  plans: PublicPlanSummary[];
}> {
  if (!isPublicEnvConfigured()) {
    return { configured: false, plans: [] };
  }

  try {
    const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = getPublicEnv();
    const anonClient = createAnonSupabaseClient(
      NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const { data, error } = await anonClient
      .from('plans')
      .select('id, code, name, price, currency, billing_interval, limits_json, features_json, active, sort_order')
      .eq('active', true)
      .order('sort_order', { ascending: true })
      .order('price', { ascending: true });

    if (error || !data) {
      return { configured: true, plans: [] };
    }

    const order: Record<string, number> = { free: 10, starter: 20, pro: 30, business: 40 };
    const mapped: PublicPlanSummary[] = data
      .map((row) => ({
        id: row.id as string,
        code: row.code as PlanCode,
        name: row.name as string,
        price: Number(row.price ?? 0),
        currency: (row.currency as string) || 'USD',
        billingInterval: ((row.billing_interval as BillingInterval | undefined) ?? 'month'),
        limitsJson: ((row.limits_json as CanonicalPlanLimits | null) ?? {}) as CanonicalPlanLimits,
        featuresJson: ((row.features_json as CanonicalPlanFeatures | null) ?? {}) as CanonicalPlanFeatures,
        sortOrder:
          typeof row.sort_order === 'number'
            ? row.sort_order
            : (order[row.code as string] ?? 100),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.price - b.price)
      .map((plan) => ({
        id: plan.id,
        code: plan.code,
        name: plan.name,
        price: plan.price,
        currency: plan.currency,
        billingInterval: plan.billingInterval,
        limitsJson: plan.limitsJson,
        featuresJson: plan.featuresJson,
      }));

    return { configured: true, plans: mapped };
  } catch {
    return { configured: true, plans: [] };
  }
}

export interface BillingAuditRequestSummary {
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

export interface BillingTeamMemberSummary {
  userId: string;
  displayName: string;
  role: TenantRole;
  status: MemberStatus;
  joinedAt: string;
}

export interface TenantBillingOverview {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  timezone: string;
  callerRole: TenantRole;
  isPlatformAdmin: boolean;
  configuredProvider: SubscriptionProvider;
  currentPlan: PublicPlanSummary;
  subscriptionStatus: SubscriptionStatus;
  subscriptionProvider: SubscriptionProvider;
  currentPeriodStart: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  graceUntil: string | null;
  manualReference: string | null;
  usage: {
    leadsUsed: number;
    leadsLimit: number | null;
    aiCallsUsed: number;
    aiCallsLimit: number | null;
    emailsSent: number;
    emailsLimit: number | null;
    seatsUsed: number;
    seatsLimit: number | null;
  };
  csvExportEnabled: boolean;
  overQuotaLeadsCount: number;
  plans: PublicPlanSummary[];
  teamMembers: BillingTeamMemberSummary[];
  recentRequests: BillingAuditRequestSummary[];
  manualInstructions: ManualBankInstructions | null;
}

export async function getTenantBillingOverview(
  tenantSlug: string,
  userId: string
): Promise<TenantBillingOverview | null> {
  const supabase = await createClient();

  const { data: tenantRow, error: tenantErr } = await supabase
    .from('tenants')
    .select('id, name, slug, timezone, status')
    .eq('slug', tenantSlug)
    .maybeSingle();

  if (tenantErr || !tenantRow || tenantRow.status !== 'active') {
    return null;
  }

  const tenantId = tenantRow.id as string;

  const { data: membershipRow } = await supabase
    .from('tenant_members')
    .select('role, status')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (!membershipRow) {
    return null;
  }

  const callerRole = membershipRow.role as TenantRole;
  const isTenantAdmin = callerRole === 'owner' || callerRole === 'admin';
  const periodStart = `${new Date().toISOString().slice(0, 7)}-01`;
  const admin = createAdminClient();

  const [
    { data: subRow },
    { data: plansRows },
    { data: membersRows },
    { data: usageRow },
    { count: overQuotaCount },
    { data: isPlatformAdminFlag },
    { data: requestAuditRows },
  ] = await Promise.all([
    // subscriptions RLS allows owner/admin; fall back to admin after verifying active membership above
    (isTenantAdmin ? supabase : admin)
      .from('subscriptions')
      .select(
        'plan_id, provider, status, current_period_start, current_period_end, cancel_at_period_end, grace_until, manual_reference, plans(id, code, name, price, currency, billing_interval, limits_json, features_json)'
      )
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    supabase
      .from('plans')
      .select('id, code, name, price, currency, billing_interval, limits_json, features_json, active, sort_order, created_at')
      .eq('active', true),
    supabase
      .from('tenant_members')
      .select('user_id, role, status, created_at')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: true }),
    supabase
      .from('usage_monthly')
      .select('leads_count, ai_calls, emails_sent')
      .eq('tenant_id', tenantId)
      .eq('period_start', periodStart)
      .maybeSingle(),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .filter('metadata->>over_quota', 'eq', 'true'),
    supabase.rpc('is_platform_admin'),
    isTenantAdmin
      ? supabase
          .from('audit_logs')
          .select('id, action, metadata, created_at')
          .eq('tenant_id', tenantId)
          .in('action', [
            'billing.manual_request',
            'billing.gateway_checkout_created',
            'billing.manual_activated',
            'billing.subscription_updated_via_webhook',
          ])
          .order('created_at', { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [] }),
  ]);

  const userIds = (membersRows ?? []).map((m) => m.user_id as string);
  const { data: profileRows } =
    userIds.length > 0
      ? await supabase.from('profiles').select('id, display_name').in('id', userIds)
      : { data: [] };

  const profileMap = new Map(
    (profileRows ?? []).map((p) => [p.id as string, (p.display_name as string) || 'Team member'])
  );

  const joinedPlan = subRow?.plans
    ? Array.isArray(subRow.plans)
      ? subRow.plans[0]
      : subRow.plans
    : null;
  const planData = joinedPlan as Partial<PlanRecord> | null;
  const currentLimits = (planData?.limits_json ?? {}) as CanonicalPlanLimits;
  const currentFeatures = (planData?.features_json ?? {}) as CanonicalPlanFeatures;

  const order: Record<string, number> = { free: 10, starter: 20, pro: 30, business: 40 };
  const plans: PublicPlanSummary[] = (plansRows ?? [])
    .map((p) => ({
      id: p.id as string,
      code: p.code as PlanCode,
      name: p.name as string,
      price: Number(p.price ?? 0),
      currency: (p.currency as string) || 'USD',
      billingInterval: ((p.billing_interval as BillingInterval | undefined) ?? 'month'),
      limitsJson: ((p.limits_json as CanonicalPlanLimits | null) ?? {}) as CanonicalPlanLimits,
      featuresJson: ((p.features_json as CanonicalPlanFeatures | null) ?? {}) as CanonicalPlanFeatures,
      sortOrder: typeof p.sort_order === 'number' ? p.sort_order : (order[p.code as string] ?? 100),
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.price - b.price)
    .map((plan) => ({
      id: plan.id,
      code: plan.code,
      name: plan.name,
      price: plan.price,
      currency: plan.currency,
      billingInterval: plan.billingInterval,
      limitsJson: plan.limitsJson,
      featuresJson: plan.featuresJson,
    }));

  const teamMembers: BillingTeamMemberSummary[] = (membersRows ?? []).map((m) => ({
    userId: m.user_id as string,
    displayName: profileMap.get(m.user_id as string) ?? 'Team member',
    role: m.role as TenantRole,
    status: m.status as MemberStatus,
    joinedAt: m.created_at as string,
  }));

  const seatsUsed = teamMembers.filter(
    (m) => m.status === 'active' || m.status === 'invited'
  ).length;

  const recentRequests: BillingAuditRequestSummary[] = (requestAuditRows ?? []).map((row) => {
    const meta = (row.metadata as Record<string, unknown> | null) ?? {};
    return {
      id: row.id as string,
      action: row.action as string,
      planId: typeof meta.plan_id === 'string' ? meta.plan_id : null,
      planCode: typeof meta.plan_code === 'string' ? (meta.plan_code as PlanCode) : null,
      planName: typeof meta.plan_name === 'string' ? meta.plan_name : null,
      requestId: typeof meta.request_id === 'string' ? meta.request_id : null,
      manualReference: typeof meta.manual_reference === 'string' ? meta.manual_reference : null,
      status: typeof meta.status === 'string' ? meta.status : 'recorded',
      createdAt: row.created_at as string,
    };
  });

  const currentPlan: PublicPlanSummary = {
    id: (planData?.id as string | undefined) ?? '',
    code: (planData?.code as PlanCode | undefined) ?? 'free',
    name: (planData?.name as string | undefined) ?? 'Free Pilot',
    price: Number(planData?.price ?? 0),
    currency: (planData?.currency as string | undefined) ?? 'USD',
    billingInterval: (planData?.billing_interval as BillingInterval | undefined) ?? 'month',
    limitsJson: currentLimits,
    featuresJson: currentFeatures,
  };

  return {
    tenantId,
    tenantSlug: tenantRow.slug as string,
    tenantName: tenantRow.name as string,
    timezone: tenantRow.timezone as string,
    callerRole,
    isPlatformAdmin: isPlatformAdminFlag === true,
    configuredProvider: getConfiguredBillingProviderName(),
    currentPlan,
    subscriptionStatus: (subRow?.status as SubscriptionStatus | undefined) ?? 'active',
    subscriptionProvider: (subRow?.provider as SubscriptionProvider | undefined) ?? 'internal',
    currentPeriodStart:
      (subRow?.current_period_start as string | undefined) ?? new Date().toISOString(),
    currentPeriodEnd: (subRow?.current_period_end as string | null | undefined) ?? null,
    cancelAtPeriodEnd: Boolean(subRow?.cancel_at_period_end),
    graceUntil: (subRow?.grace_until as string | null | undefined) ?? null,
    manualReference: (subRow?.manual_reference as string | null | undefined) ?? null,
    usage: {
      leadsUsed: typeof usageRow?.leads_count === 'number' ? usageRow.leads_count : 0,
      leadsLimit: tryReadCanonicalPlanLimit(currentLimits, 'leads_per_month'),
      aiCallsUsed: typeof usageRow?.ai_calls === 'number' ? usageRow.ai_calls : 0,
      aiCallsLimit: tryReadCanonicalPlanLimit(currentLimits, 'ai_calls_per_month'),
      emailsSent: typeof usageRow?.emails_sent === 'number' ? usageRow.emails_sent : 0,
      emailsLimit: tryReadCanonicalPlanLimit(currentLimits, 'emails_per_month'),
      seatsUsed,
      seatsLimit: readSeatLimit(currentLimits),
    },
    csvExportEnabled: readCsvExportEnabled(currentFeatures),
    overQuotaLeadsCount: overQuotaCount ?? 0,
    plans,
    teamMembers,
    recentRequests,
    manualInstructions: isTenantAdmin ? getManualBillingInstructions() : null,
  };
}

/**
 * Checks whether adding a new lead places the tenant at/over its monthly leads limit.
 * Never throws or blocks lead capture (every valid inquiry is saved and flagged).
 * Respects `-1` as unlimited.
 */
export async function isWorkspaceMonthlyLeadsOverQuota(
  tenantId: string,
  adminClient: SupabaseClient = createAdminClient()
): Promise<boolean> {
  try {
    const periodStart = `${new Date().toISOString().slice(0, 7)}-01`;
    const [{ data: subRow, error: subErr }, { data: usageRow, error: usageErr }] = await Promise.all([
      adminClient
        .from('subscriptions')
        .select('status, grace_until, plans(limits_json)')
        .eq('tenant_id', tenantId)
        .maybeSingle(),
      adminClient
        .from('usage_monthly')
        .select('leads_count')
        .eq('tenant_id', tenantId)
        .eq('period_start', periodStart)
        .maybeSingle(),
    ]);

    if (subErr || usageErr || !subRow) {
      return true;
    }

    const subStatus = (subRow as { status?: SubscriptionStatus | null }).status;
    const graceUntil = (subRow as { grace_until?: string | null }).grace_until;
    if (typeof subStatus === 'string') {
      const graceValid =
        subStatus === 'past_due' &&
        typeof graceUntil === 'string' &&
        Date.parse(graceUntil) > Date.now();
      if (subStatus !== 'active' && subStatus !== 'trialing' && !graceValid) {
        return true;
      }
    }

    const joined = subRow?.plans
      ? Array.isArray(subRow.plans)
        ? subRow.plans[0]
        : subRow.plans
      : null;
    const limitsObj = (joined as { limits_json?: unknown } | null)?.limits_json;

    const leadsLimit = tryReadCanonicalPlanLimit(limitsObj, 'leads_per_month');
    if (leadsLimit === null || leadsLimit < 0) return false;

    const leadsUsed = typeof usageRow?.leads_count === 'number' ? usageRow.leads_count : 0;
    return leadsUsed >= leadsLimit;
  } catch {
    return false;
  }
}
