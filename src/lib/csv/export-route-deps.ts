import 'server-only';
import { type NextRequest } from 'next/server';
import { isPublicEnvConfigured } from '@/lib/env';
import { getCsvTunablesEnv } from '@/lib/env.server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { SupabaseRateLimiter } from '@/lib/rate-limit/supabase-limiter';
import { createRequestId, logServerEvent } from '@/lib/observability/logger';
import { readCsvExportEnabled } from '@/lib/plans/limits';
import { LEAD_EXPORT_DB_COLUMNS, type LeadExportRow } from '@/lib/csv/export';
import { executeLeadsExport, type LeadsExportDeps } from '@/lib/csv/export-handler';
import type { TenantRole, TenantStatus } from '@/types/database';

export async function buildRlsLeadsExportDeps(
  requestId: string,
  routePath: string
): Promise<LeadsExportDeps> {
  const publicEnvConfigured = isPublicEnvConfigured();
  if (!publicEnvConfigured) {
    return {
      requestId,
      routePath,
      publicEnvConfigured: false,
      getAuthenticatedUserId: async () => null,
      getActiveWorkspaceByRls: async () => null,
      checkCsvExportAllowed: async () => false,
      rateLimiter: { check: async () => ({ allowed: false, remaining: 0, resetAtIso: '' }) },
      fetchLeadsBatchByRls: async () => [],
      recordExportAudit: async () => {},
    };
  }

  const csvTunables = getCsvTunablesEnv();
  const supabase = await createClient();
  const selectColumns = LEAD_EXPORT_DB_COLUMNS.join(', ');

  return {
    requestId,
    routePath,
    publicEnvConfigured: true,
    batchSize: csvTunables.CSV_EXPORT_BATCH_SIZE,
    rateLimit: {
      limit: csvTunables.CSV_EXPORT_RATE_LIMIT,
      windowSeconds: csvTunables.CSV_EXPORT_RATE_WINDOW_SECONDS,
    },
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
        .select('role, tenants ( id, slug, status )')
        .eq('user_id', userId)
        .eq('status', 'active')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle<{
          role: TenantRole;
          tenants:
            | { id: string; slug: string; status: TenantStatus }
            | Array<{ id: string; slug: string; status: TenantStatus }>
            | null;
        }>();

      if (error || !data) return null;
      const tenant = Array.isArray(data.tenants) ? data.tenants[0] : data.tenants;
      if (!tenant?.id || !tenant.slug || tenant.status !== 'active') return null;

      return {
        tenantId: tenant.id,
        slug: tenant.slug,
        role: data.role,
      };
    },
    checkCsvExportAllowed: async (tenantId) => {
      const { data: subRow, error } = await supabase
        .from('subscriptions')
        .select('plans(features_json)')
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (error || !subRow?.plans) {
        return false;
      }
      const joinedPlan = Array.isArray(subRow.plans) ? subRow.plans[0] : subRow.plans;
      const planObj = joinedPlan as { features_json?: unknown } | null;
      return readCsvExportEnabled(planObj?.features_json);
    },
    rateLimiter: new SupabaseRateLimiter(),
    fetchLeadsBatchByRls: async ({ tenantId, offset, limit }) => {
      const { data, error } = await supabase
        .from('leads')
        .select(selectColumns)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + limit - 1);

      if (error) {
        throw new Error('Failed fetching leads for export.');
      }

      return (data ?? []) as unknown as LeadExportRow[];
    },
    recordExportAudit: async ({ actorUserId, tenantId, rowCount }) => {
      const admin = createAdminClient();
      const { data: tenant } = await admin
        .from('tenants')
        .select('status')
        .eq('id', tenantId)
        .maybeSingle<{ status: TenantStatus }>();

      if (!tenant || tenant.status !== 'active') {
        return;
      }

      const { error: auditErr } = await admin.from('audit_logs').insert({
        actor_user_id: actorUserId,
        tenant_id: tenantId,
        action: 'leads.exported',
        target_type: 'tenant',
        target_id: tenantId,
        metadata: {
          format: 'csv',
          row_count: rowCount,
          route: routePath,
        },
      });
      if (auditErr) {
        logServerEvent('error', 'leads.export.audit_failed', {
          requestId,
          tenantId,
          code: auditErr.code ?? 'unknown',
        });
      }
    },
  };
}

export async function handleGetLeadsExportCsv(
  request: NextRequest,
  routePath = '/api/app/leads/export.csv'
): Promise<Response> {
  const requestId = createRequestId();
  const deps = await buildRlsLeadsExportDeps(requestId, routePath);
  return executeLeadsExport(request.url, deps);
}
