import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const mockNotFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  notFound: () => mockNotFound(),
}));

import { requirePlatformAdminOrNotFound, verifyPlatformAdminAccess } from '@/lib/admin/auth';
import {
  executeActivateSubscriptionAdmin,
  executeSavePlan,
  executeSetTenantStatus,
} from '@/lib/admin/actions-handler';
import { getAdminOverviewStats } from '@/lib/admin/queries';
import { buildNextSecurityHeaders } from '@/lib/security/headers';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_USER_ID = '99999999-9999-4999-8999-999999999999';

function createAdminAuthDeps(options: {
  configured?: boolean;
  user?: { id: string; email?: string | null } | null;
  isPlatformAdmin?: unknown;
  rpcError?: { message: string } | null;
}) {
  const rpcMock = vi.fn(async () => ({
    data: options.isPlatformAdmin ?? false,
    error: options.rpcError ?? null,
  }));

  return {
    rpcMock,
    deps: {
      isConfigured: () => options.configured ?? true,
      getAuth: async () => ({
        user: options.user === undefined ? { id: ADMIN_USER_ID, email: 'owner@platform.test' } : options.user,
        supabase: { rpc: rpcMock },
      }),
    },
  };
}

describe('Platform admin guard (is_platform_admin + 404)', () => {
  it('fails closed with 404 (notFound) when unconfigured, unauthenticated, non-admin, or RPC errors', async () => {
    mockNotFound.mockClear();

    const unconfigured = createAdminAuthDeps({ configured: false });
    expect(await verifyPlatformAdminAccess(unconfigured.deps)).toEqual({
      ok: false,
      reason: 'unconfigured',
    });
    await expect(requirePlatformAdminOrNotFound(unconfigured.deps)).rejects.toThrow('NEXT_NOT_FOUND');

    const unauth = createAdminAuthDeps({ user: null });
    expect(await verifyPlatformAdminAccess(unauth.deps)).toEqual({
      ok: false,
      reason: 'unauthenticated',
    });
    await expect(requirePlatformAdminOrNotFound(unauth.deps)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(unauth.rpcMock).not.toHaveBeenCalled();

    const nonAdmin = createAdminAuthDeps({ isPlatformAdmin: false });
    expect(await verifyPlatformAdminAccess(nonAdmin.deps)).toEqual({
      ok: false,
      reason: 'not_platform_admin',
    });
    await expect(requirePlatformAdminOrNotFound(nonAdmin.deps)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(nonAdmin.rpcMock).toHaveBeenCalledWith('is_platform_admin');

    const rpcErr = createAdminAuthDeps({ rpcError: { message: 'db unavailable' } });
    expect(await verifyPlatformAdminAccess(rpcErr.deps)).toEqual({
      ok: false,
      reason: 'rpc_error',
    });
    await expect(requirePlatformAdminOrNotFound(rpcErr.deps)).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('allows access when authenticated session passes is_platform_admin() === true', async () => {
    const valid = createAdminAuthDeps({
      user: { id: ADMIN_USER_ID, email: 'admin@smartlead.pk' },
      isPlatformAdmin: true,
    });

    const session = await requirePlatformAdminOrNotFound(valid.deps);
    expect(session).toEqual({
      userId: ADMIN_USER_ID,
      email: 'admin@smartlead.pk',
    });
    expect(valid.rpcMock).toHaveBeenCalledWith('is_platform_admin');
  });
});

describe('Platform admin overview & privacy boundary', () => {
  it('computes overview counts (tenants, active subscriptions, monthly leads, failed jobs) without querying leads tables', async () => {
    const queriedTables: string[] = [];

    const mockAdmin = {
      from(table: string) {
        queriedTables.push(table);
        if (table === 'tenants') {
          return {
            select: () => ({
              neq: async () => ({ count: 5, error: null }),
              eq: async () => ({ count: 1, error: null }),
              in: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === 'subscriptions') {
          return {
            select: () => ({
              eq: async () => ({ count: 4, error: null }),
            }),
          };
        }
        if (table === 'usage_monthly') {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  { leads_count: 18, ai_calls: 14, emails_sent: 7 },
                  { leads_count: 25, ai_calls: 20, emails_sent: 12 },
                ],
                error: null,
              }),
            }),
          };
        }
        if (table === 'automation_jobs') {
          return {
            select: () => ({
              in: async () => ({ count: 2, error: null }),
              eq: async () => ({ count: 2, error: null }),
            }),
          };
        }
        if (table === 'audit_logs') {
          return {
            select: () => ({
              order: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table queried: ${table}`);
      },
    };

    const stats = await getAdminOverviewStats(mockAdmin as never);
    expect(stats.tenantsCount).toBe(5);
    expect(stats.suspendedTenantsCount).toBe(1);
    expect(stats.activeTenantsCount).toBe(4);
    expect(stats.activeSubscriptionsCount).toBe(4);
    expect(stats.leadsThisMonth).toBe(43);
    expect(stats.aiCallsThisMonth).toBe(34);
    expect(stats.emailsThisMonth).toBe(19);
    expect(stats.failedJobsCount).toBe(2);

    expect(queriedTables).not.toContain('leads');
    expect(queriedTables).not.toContain('email_messages');
    expect(queriedTables).not.toContain('lead_notes');
    expect(queriedTables).not.toContain('lead_ai_analyses');
  });

  it('guarantees zero queries to leads, lead_notes, or email_messages across all /admin source files', () => {
    const collectTsFiles = (relDir: string): string[] => {
      const absDir = path.resolve(process.cwd(), relDir);
      if (!fs.existsSync(absDir)) return [];
      const out: string[] = [];
      for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        const rel = path.join(relDir, entry.name).split(path.sep).join('/');
        if (entry.isDirectory()) {
          out.push(...collectTsFiles(rel));
        } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
          out.push(rel);
        }
      }
      return out;
    };

    const adminFiles = [
      ...collectTsFiles('src/app/admin'),
      ...collectTsFiles('src/components/admin'),
      ...collectTsFiles('src/lib/admin'),
      'src/actions/admin.ts',
    ];

    const forbiddenQueries = [
      /\.from\(\s*['"]leads['"]\s*\)/,
      /\.from\(\s*['"]lead_notes['"]\s*\)/,
      /\.from\(\s*['"]email_messages['"]\s*\)/,
      /\.from\(\s*['"]lead_ai_analyses['"]\s*\)/,
      /\.from\(\s*['"]business_knowledge['"]\s*\)/,
    ];

    for (const rel of adminFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      for (const pattern of forbiddenQueries) {
        expect(content, `${rel} matched forbidden lead-content query ${pattern}`).not.toMatch(pattern);
      }
    }

    const rules = buildNextSecurityHeaders({ isDev: false, isHttps: true });
    const noindexSources = rules
      .filter((r) => r.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')))
      .map((r) => r.source);
    expect(noindexSources).toContain('/admin');
    expect(noindexSources).toContain('/admin/:path*');
  });
});

describe('Platform admin write actions (re-check is_platform_admin + audit_logs)', () => {
  it('blocks tenant status, plan save, and subscription activation when caller is not platform admin', async () => {
    const nonAdmin = createAdminAuthDeps({ isPlatformAdmin: false });
    const adminFromSpy = vi.fn();
    const mockAdmin = { from: adminFromSpy };

    const tenantRes = await executeSetTenantStatus(
      { tenantId: TENANT_ID, status: 'suspended' },
      { ...nonAdmin.deps, adminClient: mockAdmin as never }
    );
    expect(tenantRes.ok).toBe(false);

    const planRes = await executeSavePlan(
      {
        code: 'enterprise',
        name: 'Enterprise',
        price: 45000,
        currency: 'PKR',
        billingInterval: 'month',
        leadsPerMonth: 20000,
        aiCallsPerMonth: 20000,
        emailsPerMonth: 50000,
        seats: 50,
        csvExport: true,
        active: true,
        sortOrder: 50,
      },
      { ...nonAdmin.deps, adminClient: mockAdmin as never }
    );
    expect(planRes.ok).toBe(false);

    const subRes = await executeActivateSubscriptionAdmin(
      {
        tenantId: TENANT_ID,
        planId: PLAN_ID,
        status: 'active',
        currentPeriodStart: '2026-11-26T00:00:00.000Z',
        currentPeriodEnd: '2026-12-26T00:00:00.000Z',
        manualReference: 'BANK-REF-1',
      },
      { ...nonAdmin.deps, adminClient: mockAdmin as never }
    );
    expect(subRes.ok).toBe(false);

    expect(adminFromSpy).not.toHaveBeenCalled();
    expect(nonAdmin.rpcMock).toHaveBeenCalledTimes(3);
  });

  it('suspends/reactivates tenant, creates/edits plan limits, and activates subscription with manual_reference and audit_logs', async () => {
    const validAdmin = createAdminAuthDeps({ isPlatformAdmin: true });
    const tenantUpdates: Array<Record<string, unknown>> = [];
    const planMutations: Array<Record<string, unknown>> = [];
    const subscriptionUpserts: Array<Record<string, unknown>> = [];
    const auditInserts: Array<Record<string, unknown>> = [];

    const mockAdmin = {
      from(table: string) {
        if (table === 'tenants') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: TENANT_ID,
                    slug: 'lahore-estates',
                    name: 'Lahore Estates',
                    status: 'active',
                  },
                  error: null,
                }),
              }),
            }),
            update: (payload: Record<string, unknown>) => {
              tenantUpdates.push(payload);
              return {
                eq: async () => ({ error: null }),
              };
            },
          };
        }
        if (table === 'plans') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: PLAN_ID, code: 'growth', name: 'Growth' },
                  error: null,
                }),
              }),
            }),
            insert: (payload: Record<string, unknown>) => {
              planMutations.push({ mode: 'insert', ...payload });
              return {
                select: () => ({
                  single: async () => ({ data: { id: PLAN_ID }, error: null }),
                }),
              };
            },
            update: (payload: Record<string, unknown>) => {
              planMutations.push({ mode: 'update', ...payload });
              return {
                eq: () => ({
                  select: () => ({
                    maybeSingle: async () => ({ data: { id: PLAN_ID }, error: null }),
                  }),
                }),
              };
            },
          };
        }
        if (table === 'subscriptions') {
          return {
            upsert: async (payload: Record<string, unknown>) => {
              subscriptionUpserts.push(payload);
              return { error: null };
            },
          };
        }
        if (table === 'audit_logs') {
          return {
            insert: async (payload: Record<string, unknown>) => {
              auditInserts.push(payload);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };

    const suspendRes = await executeSetTenantStatus(
      { tenantId: TENANT_ID, status: 'suspended', reason: 'Invoice overdue' },
      { ...validAdmin.deps, adminClient: mockAdmin as never }
    );
    expect(suspendRes).toEqual({
      ok: true,
      data: { tenantId: TENANT_ID, status: 'suspended', tenantSlug: 'lahore-estates' },
    });
    expect(tenantUpdates[0]).toEqual({ status: 'suspended' });
    expect(auditInserts[0]).toMatchObject({
      actor_user_id: ADMIN_USER_ID,
      tenant_id: TENANT_ID,
      action: 'admin.tenant.suspended',
      target_type: 'tenant',
      target_id: TENANT_ID,
    });

    const planRes = await executeSavePlan(
      {
        code: 'growth',
        name: 'Growth',
        price: 12000,
        currency: 'PKR',
        billingInterval: 'month',
        leadsPerMonth: 500,
        aiCallsPerMonth: 500,
        emailsPerMonth: 1500,
        seats: 6,
        csvExport: true,
        active: true,
        sortOrder: 25,
      },
      { ...validAdmin.deps, adminClient: mockAdmin as never }
    );
    expect(planRes).toEqual({
      ok: true,
      data: { planId: PLAN_ID, code: 'growth', mode: 'created' },
    });
    expect(planMutations[0]).toMatchObject({
      mode: 'insert',
      code: 'growth',
      price: 12000,
      currency: 'PKR',
      billing_interval: 'month',
      active: true,
      sort_order: 25,
      limits_json: {
        leads_per_month: 500,
        ai_calls_per_month: 500,
        emails_per_month: 1500,
        seats: 6,
      },
      features_json: {
        csv_export: true,
      },
    });
    expect(auditInserts[1]).toMatchObject({
      actor_user_id: ADMIN_USER_ID,
      action: 'admin.plan.created',
      target_type: 'plan',
      target_id: PLAN_ID,
    });

    const subRes = await executeActivateSubscriptionAdmin(
      {
        tenantId: TENANT_ID,
        planId: PLAN_ID,
        status: 'active',
        currentPeriodStart: '2026-11-26T00:00:00.000Z',
        currentPeriodEnd: '2026-12-26T00:00:00.000Z',
        manualReference: 'MEEZAN-SLIP-4410',
      },
      { ...validAdmin.deps, adminClient: mockAdmin as never }
    );
    expect(subRes).toEqual({
      ok: true,
      data: {
        tenantId: TENANT_ID,
        tenantSlug: 'lahore-estates',
        planCode: 'growth',
        status: 'active',
      },
    });
    expect(subscriptionUpserts[0]).toMatchObject({
      tenant_id: TENANT_ID,
      plan_id: PLAN_ID,
      provider: 'manual',
      status: 'active',
      cancel_at_period_end: false,
      grace_until: null,
      manual_reference: 'MEEZAN-SLIP-4410',
    });
    expect(auditInserts[2]).toMatchObject({
      actor_user_id: ADMIN_USER_ID,
      tenant_id: TENANT_ID,
      action: 'billing.manual_activated',
      target_type: 'subscription',
      target_id: TENANT_ID,
      metadata: expect.objectContaining({
        manual_reference: 'MEEZAN-SLIP-4410',
        status: 'active',
      }),
    });
  });

  it('rejects manual subscription activation when workspace is suspended', async () => {
    const validAdmin = createAdminAuthDeps({ isPlatformAdmin: true });
    const upsertSpy = vi.fn();
    const suspendedAdmin = {
      from(table: string) {
        if (table === 'tenants') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: TENANT_ID,
                    slug: 'suspended-co',
                    name: 'Suspended Co',
                    status: 'suspended',
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'plans') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: PLAN_ID, code: 'growth', name: 'Growth' },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'subscriptions') {
          return { upsert: upsertSpy };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };

    const res = await executeActivateSubscriptionAdmin(
      {
        tenantId: TENANT_ID,
        planId: PLAN_ID,
        status: 'active',
        currentPeriodStart: '2026-11-26T00:00:00.000Z',
        currentPeriodEnd: '2026-12-26T00:00:00.000Z',
        manualReference: 'BANK-REF-2',
      },
      { ...validAdmin.deps, adminClient: suspendedAdmin as never }
    );

    expect(res).toEqual({
      ok: false,
      error: 'Reactivate workspace before updating its subscription.',
    });
    expect(upsertSpy).not.toHaveBeenCalled();
  });
});
