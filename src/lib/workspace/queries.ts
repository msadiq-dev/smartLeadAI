import 'server-only';
import { isServiceRoleConfigured } from '@/lib/env.server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedUser } from '@/lib/supabase/server';
import type { TenantStatus, WorkspaceSummary } from '@/types/database';

export interface SuspendedWorkspaceSummary {
  tenantId: string;
  name: string;
  role: 'owner' | 'admin' | 'staff';
  supportEmail: string | null;
}

export interface WorkspaceContextResult {
  userId: string;
  email: string | null;
  displayName: string;
  workspace: WorkspaceSummary | null;
  suspendedWorkspace: SuspendedWorkspaceSummary | null;
}

interface RawMemberRow {
  role: 'owner' | 'admin' | 'staff';
  tenants: {
    id: string;
    name: string;
    slug: string;
    status: TenantStatus;
    business_type: WorkspaceSummary['businessType'];
    website: string | null;
    timezone: string;
    support_email: string | null;
    subscriptions:
      | {
          status: WorkspaceSummary['subscriptionStatus'];
          current_period_end: string | null;
          plans: { name: string; code: WorkspaceSummary['planCode'] } | null;
        }
      | Array<{
          status: WorkspaceSummary['subscriptionStatus'];
          current_period_end: string | null;
          plans: { name: string; code: WorkspaceSummary['planCode'] } | null;
        }>
      | null;
    automation_settings:
      | { ai_enabled: boolean; auto_send_enabled: boolean }
      | Array<{ ai_enabled: boolean; auto_send_enabled: boolean }>
      | null;
    lead_forms: Array<{ public_key: string }> | null;
  } | null;
}

interface RawSuspendedMemberRow {
  role: 'owner' | 'admin' | 'staff';
  tenants:
    | {
        id: string;
        name: string;
        status: TenantStatus;
        support_email: string | null;
      }
    | Array<{
        id: string;
        name: string;
        status: TenantStatus;
        support_email: string | null;
      }>
    | null;
}

export async function getCurrentWorkspaceContext(): Promise<WorkspaceContextResult | null> {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) return null;

  const [{ data: profile }, { data: membership }] = await Promise.all([
    supabase
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('tenant_members')
      .select(
        `
        role,
        tenants (
          id,
          name,
          slug,
          status,
          business_type,
          website,
          timezone,
          support_email,
          subscriptions (
            status,
            current_period_end,
            plans ( name, code )
          ),
          automation_settings (
            ai_enabled,
            auto_send_enabled
          ),
          lead_forms (
            public_key
          )
        )
      `
      )
      .eq('user_id', user.id)
      .eq('status', 'active')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle<RawMemberRow>(),
  ]);

  const displayName =
    profile?.display_name?.trim() ||
    user.email?.split('@')[0] ||
    'Account';

  if (!membership?.tenants || membership.tenants.status !== 'active') {
    let suspendedWorkspace: SuspendedWorkspaceSummary | null = null;

    if (membership?.tenants && membership.tenants.status === 'suspended') {
      suspendedWorkspace = {
        tenantId: membership.tenants.id,
        name: membership.tenants.name,
        role: membership.role,
        supportEmail: membership.tenants.support_email,
      };
    } else if (!membership?.tenants && isServiceRoleConfigured()) {
      // RLS hides suspended tenants via is_tenant_member(); check strictly for this authenticated user.
      const admin = createAdminClient();
      const { data: suspendedRow } = await admin
        .from('tenant_members')
        .select('role, tenants!inner(id, name, status, support_email)')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .eq('tenants.status', 'suspended')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle<RawSuspendedMemberRow>();

      const suspendedTenant = suspendedRow?.tenants
        ? Array.isArray(suspendedRow.tenants)
          ? suspendedRow.tenants[0]
          : suspendedRow.tenants
        : null;

      if (suspendedRow && suspendedTenant && suspendedTenant.status === 'suspended') {
        suspendedWorkspace = {
          tenantId: suspendedTenant.id,
          name: suspendedTenant.name,
          role: suspendedRow.role,
          supportEmail: suspendedTenant.support_email,
        };
      }
    }

    return {
      userId: user.id,
      email: user.email ?? null,
      displayName,
      workspace: null,
      suspendedWorkspace,
    };
  }

  const tenant = membership.tenants;
  let sub = Array.isArray(tenant.subscriptions)
    ? tenant.subscriptions[0]
    : tenant.subscriptions;

  // Staff members cannot read subscriptions via RLS; fetch plan summary scoped to verified tenantId
  if (!sub && isServiceRoleConfigured()) {
    const admin = createAdminClient();
    const { data: adminSub } = await admin
      .from('subscriptions')
      .select('status, current_period_end, plans ( name, code )')
      .eq('tenant_id', tenant.id)
      .maybeSingle();
    if (adminSub) {
      const joinedPlan = Array.isArray(adminSub.plans) ? adminSub.plans[0] : adminSub.plans;
      sub = {
        status: adminSub.status as WorkspaceSummary['subscriptionStatus'],
        current_period_end: (adminSub.current_period_end as string | null) ?? null,
        plans: joinedPlan
          ? {
              name: (joinedPlan as { name: string }).name,
              code: (joinedPlan as { code: WorkspaceSummary['planCode'] }).code,
            }
          : null,
      };
    }
  }

  const settings = Array.isArray(tenant.automation_settings)
    ? tenant.automation_settings[0]
    : tenant.automation_settings;
  const firstForm = tenant.lead_forms?.[0] ?? null;

  return {
    userId: user.id,
    email: user.email ?? null,
    displayName,
    workspace: {
      tenantId: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      status: tenant.status,
      businessType: (tenant.business_type ?? 'other') as WorkspaceSummary['businessType'],
      website: tenant.website,
      timezone: tenant.timezone,
      supportEmail: tenant.support_email,
      role: membership.role,
      planName: sub?.plans?.name ?? 'Free Pilot',
      planCode: sub?.plans?.code ?? 'free',
      subscriptionStatus: sub?.status ?? 'active',
      currentPeriodEnd: sub?.current_period_end ?? null,
      aiEnabled: settings?.ai_enabled ?? true,
      autoSendEnabled: settings?.auto_send_enabled ?? false,
      publicKey: firstForm?.public_key ?? null,
    },
    suspendedWorkspace: null,
  };
}
