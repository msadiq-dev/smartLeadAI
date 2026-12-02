import { NextResponse, type NextRequest } from 'next/server';
import { isPublicEnvConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createRequestId } from '@/lib/observability/logger';
import { executeEraseLeadPersonalData } from '@/lib/leads/erase-handler';
import type { TenantRole } from '@/types/database';

export const dynamic = 'force-dynamic';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ leadId: string }> }
) {
  try {
    const { leadId } = await context.params;
    const requestId = createRequestId();
    const publicEnvConfigured = isPublicEnvConfigured();

    if (!publicEnvConfigured) {
      const res = await executeEraseLeadPersonalData(
        { leadId },
        {
          requestId,
          publicEnvConfigured: false,
          getAuthenticatedUserId: async () => null,
          getActiveWorkspaceByRls: async () => null,
          verifyLeadInTenantByRls: async () => false,
          eraseLeadPersonalDataRpc: async () => ({ erased: false }),
        }
      );
      return NextResponse.json(res.body, {
        status: res.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const supabase = await createClient();

    const res = await executeEraseLeadPersonalData(
      { leadId },
      {
        requestId,
        publicEnvConfigured: true,
        getAuthenticatedUserId: async () => {
          const {
            data: { user },
            error,
          } = await supabase.auth.getUser();
          if (error || !user) return null;
          return user.id;
        },
        getActiveWorkspaceByRls: async (userId) => {
          const { data, error } = await supabase
            .from('tenant_members')
            .select('tenant_id, role, tenants!inner(status)')
            .eq('user_id', userId)
            .eq('status', 'active')
            .eq('tenants.status', 'active')
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle<{ tenant_id: string; role: TenantRole }>();

          if (error || !data) return null;
          return {
            tenantId: data.tenant_id,
            role: data.role,
          };
        },
        verifyLeadInTenantByRls: async ({ tenantId, leadId: targetLeadId }) => {
          const { data, error } = await supabase
            .from('leads')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('id', targetLeadId)
            .maybeSingle();

          return !error && Boolean(data?.id);
        },
        eraseLeadPersonalDataRpc: async ({ tenantId, leadId: targetLeadId }) => {
          const admin = createAdminClient();
          const { error } = await admin.rpc('erase_lead_personal_data', {
            p_tenant_id: tenantId,
            p_lead_id: targetLeadId,
          });

          if (error) {
            return { erased: false, error: 'Failed erasing lead personal data.' };
          }
          return { erased: true };
        },
      }
    );

    return NextResponse.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to erase personal data right now.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
