import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  business_type: string;
  timezone: string;
  default_language: string;
  support_email: string | null;
}

export interface TenantMembershipSummary {
  id: string;
  name: string;
  slug: string;
  role: string;
}

export interface CurrentTenantContext {
  tenant: TenantSummary;
  role: string;
  user: {
    id: string;
    email: string | null;
    displayName: string | null;
  };
  // Kept as an array so multi-workspace switching can be enabled later without changing callers.
  tenants: TenantMembershipSummary[];
}

// Per-request cached lookup of the signed-in user's active tenant and role using RLS.
export const getCurrentTenant = cache(
  async (preferredTenantId?: string): Promise<CurrentTenantContext | null> => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return null;
    }

    const { data: memberships, error: memberError } = await supabase
      .from('tenant_members')
      .select(
        'role, status, tenant_id, tenants(id, name, slug, business_type, timezone, default_language, support_email)'
      )
      .eq('user_id', user.id)
      .eq('status', 'active');

    if (memberError || !memberships || memberships.length === 0) {
      return null;
    }

    const activeTenants: Array<{ tenant: TenantSummary; role: string }> = [];
    for (const row of memberships) {
      const tenantRecord = Array.isArray(row.tenants)
        ? row.tenants[0]
        : row.tenants;
      if (tenantRecord) {
        activeTenants.push({
          tenant: tenantRecord,
          role: row.role,
        });
      }
    }

    if (activeTenants.length === 0) {
      return null;
    }

    const selected =
      (preferredTenantId
        ? activeTenants.find((item) => item.tenant.id === preferredTenantId)
        : undefined) ?? activeTenants[0];

    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle();

    const metadataDisplayName =
      typeof user.user_metadata?.display_name === 'string'
        ? user.user_metadata.display_name
        : null;

    return {
      tenant: selected.tenant,
      role: selected.role,
      user: {
        id: user.id,
        email: user.email ?? null,
        displayName: profile?.display_name ?? metadataDisplayName,
      },
      tenants: activeTenants.map((item) => ({
        id: item.tenant.id,
        name: item.tenant.name,
        slug: item.tenant.slug,
        role: item.role,
      })),
    };
  }
);

// Enforces both authentication and workspace membership on dashboard pages.
export async function requireCurrentTenant(): Promise<CurrentTenantContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const context = await getCurrentTenant();
  if (!context) {
    redirect('/app/onboarding');
  }

  return context;
}
