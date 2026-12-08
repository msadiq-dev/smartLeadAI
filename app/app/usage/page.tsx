import type { Metadata } from 'next';
import { UsagePlanPanel } from '@/components/app/usage/UsagePlanPanel';
import { getCurrentUtcMonthStart } from '@/lib/dashboard/stats';
import { normalizePlanRow } from '@/lib/plans/normalize';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Usage & Plan',
};

export default async function UsageAndPlanPage() {
  const membership = await requireCurrentTenant();
  const supabase = await createClient();
  const tenantId = membership.tenant.id;
  const currentMonthStart = getCurrentUtcMonthStart();

  const [subRes, plansRes, usageRes, membersCountRes, upgradeLogRes] =
    await Promise.all([
      supabase
        .from('subscriptions')
        .select('id, plan_id, status, current_period_end, plans(*)')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('plans').select('*').eq('active', true),
      supabase
        .from('usage_monthly')
        .select('leads_count, ai_calls, emails_sent')
        .eq('tenant_id', tenantId)
        .gte('period_start', currentMonthStart)
        .order('period_start', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('tenant_members')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('status', 'active'),
      supabase
        .from('audit_logs')
        .select('created_at')
        .eq('tenant_id', tenantId)
        .eq('action', 'plan_upgrade_requested')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const availablePlans = (plansRes.data ?? [])
    .map((row) => normalizePlanRow(row as unknown as Record<string, unknown>))
    .sort((a, b) => a.priceMinor - b.priceMinor || a.name.localeCompare(b.name));

  const joinedPlanRaw = subRes.data?.plans ?? null;
  const joinedPlanObj = Array.isArray(joinedPlanRaw)
    ? (joinedPlanRaw[0] ?? null)
    : joinedPlanRaw;

  let currentPlan = joinedPlanObj
    ? normalizePlanRow(joinedPlanObj as unknown as Record<string, unknown>)
    : availablePlans.find((p) => p.id === subRes.data?.plan_id) ?? null;

  if (!currentPlan && subRes.data?.plan_id) {
    const { data: specificPlan } = await supabase
      .from('plans')
      .select('*')
      .eq('id', subRes.data.plan_id)
      .maybeSingle();
    if (specificPlan) {
      currentPlan = normalizePlanRow(
        specificPlan as unknown as Record<string, unknown>
      );
    }
  }

  const limits = currentPlan?.limits ?? {
    leads_per_month: 0,
    ai_calls_per_month: 0,
    emails_per_month: 0,
    staff_seats: 1,
  };

  const usageRow = usageRes.data ?? {
    leads_count: 0,
    ai_calls: 0,
    emails_sent: 0,
  };

  const activeMembersCount = membersCountRes.count ?? 1;

  const usageMeters = [
    {
      key: 'leads',
      label: 'Leads captured',
      used: usageRow.leads_count,
      limit: limits.leads_per_month,
    },
    {
      key: 'ai_calls',
      label: 'AI calls',
      used: usageRow.ai_calls,
      limit: limits.ai_calls_per_month,
    },
    {
      key: 'emails',
      label: 'Emails sent',
      used: usageRow.emails_sent,
      limit: limits.emails_per_month,
    },
    {
      key: 'staff_seats',
      label: 'Active team seats',
      used: activeMembersCount,
      limit: limits.staff_seats,
    },
  ];

  const monthLabel = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${currentMonthStart}T00:00:00Z`));

  return (
    <section aria-labelledby="usage-plan-heading" className="space-y-6">
      <div>
        <h1
          id="usage-plan-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Usage &amp; Plan
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Review your current subscription, monthly quotas, and upgrade options
          for {membership.tenant.name}.
        </p>
      </div>

      <UsagePlanPanel
        currentPlan={currentPlan}
        subscriptionStatus={subRes.data?.status ?? 'active'}
        periodEnd={subRes.data?.current_period_end ?? null}
        timezone={membership.tenant.timezone}
        monthLabel={monthLabel}
        usageMeters={usageMeters}
        availablePlans={availablePlans}
        lastUpgradeRequestAt={upgradeLogRes.data?.created_at ?? null}
      />
    </section>
  );
}
