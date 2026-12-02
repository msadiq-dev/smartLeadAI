import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  MissingPlanLimitError,
  readCanonicalPlanLimit,
  tryReadCanonicalPlanLimit,
} from '@/lib/plans/limits';
import {
  evaluateSecurityAuditReport,
  type SecurityAuditReport,
} from '@/lib/security/audit-report';
import {
  buildContentSecurityPolicy,
  buildNextSecurityHeaders,
} from '@/lib/security/headers';
import {
  getLeadExportHeaderLine,
  serializeLeadExportRow,
} from '@/lib/csv/export';
import { handlePublicLeadRequest } from '@/lib/leads/public-intake-handler';
import { executeWorkspaceDeletion } from '@/lib/workspace/deletion';
import { executeLeadsExport } from '@/lib/csv/export-handler';
import {
  assertNoE2eMockAiInProduction,
  isE2eMockAiAllowed,
} from '@/lib/ai/mock-guard';
import {
  assertNoPreviewFramingInProduction,
  isPreviewFramingAllowed,
} from '@/lib/security/preview-framing';
import { evaluateDeepHealth, validatePlanLimitsRows } from '@/lib/observability/health';
import { logServerEvent } from '@/lib/observability/logger';
import { NoopErrorMonitor } from '@/lib/observability/monitor';

describe('Milestone 6 Step 0a: Canonical plan limit keys', () => {
  it('reads canonical leads_per_month and ai_calls_per_month values', () => {
    const limits = { leads_per_month: 200, ai_calls_per_month: 200, seats: 3 };
    expect(readCanonicalPlanLimit(limits, 'leads_per_month')).toBe(200);
    expect(readCanonicalPlanLimit(limits, 'ai_calls_per_month')).toBe(200);
  });

  it('fails clearly when an unknown limit key is requested', () => {
    const limits = { leads_per_month: 200, ai_calls_per_month: 200 };
    expect(() => readCanonicalPlanLimit(limits, 'monthly_leads')).toThrow(
      MissingPlanLimitError
    );
    expect(() => readCanonicalPlanLimit(limits, 'unknown_quota')).toThrow(
      MissingPlanLimitError
    );
    expect(() => tryReadCanonicalPlanLimit(limits, 'monthly_ai_calls')).toThrow(
      MissingPlanLimitError
    );
  });

  it('fails closed when canonical key is missing even if legacy key exists', () => {
    const legacyOnly = { monthly_leads: 20, monthly_ai_calls: 20 };
    expect(() => readCanonicalPlanLimit(legacyOnly, 'leads_per_month')).toThrow(
      /leads_per_month/
    );
    expect(() => readCanonicalPlanLimit(legacyOnly, 'ai_calls_per_month')).toThrow(
      /ai_calls_per_month/
    );
    expect(tryReadCanonicalPlanLimit(legacyOnly, 'leads_per_month')).toBeNull();
  });
});

describe('Milestone 6 Scope 1: Security self-audit evaluator & negative cases', () => {
  const healthyReport: SecurityAuditReport = {
    tables: [
      {
        table_name: 'leads',
        rls_enabled: true,
        force_rls: false,
        policies: [
          {
            policy_name: 'leads_insert_member',
            command: 'INSERT',
            permissive: 'PERMISSIVE',
            roles: ['authenticated'],
            has_using: false,
            has_with_check: true,
          },
          {
            policy_name: 'leads_update_member',
            command: 'UPDATE',
            permissive: 'PERMISSIVE',
            roles: ['authenticated'],
            has_using: true,
            has_with_check: true,
          },
        ],
        anon_grants: [],
        authenticated_grants: ['SELECT', 'INSERT', 'UPDATE'],
      },
    ],
    functions: [
      {
        signature: 'consume_quota(p_tenant_id uuid, p_metric text, p_amount integer)',
        function_name: 'consume_quota',
        security_definer: true,
        has_pinned_search_path: true,
        config: ['search_path=""'],
        public_execute: false,
        anon_execute: false,
        authenticated_execute: false,
      },
    ],
  };

  it('passes when all tables have RLS, policies enforce WITH CHECK, and SECURITY DEFINER functions pin search_path', () => {
    const res = evaluateSecurityAuditReport(healthyReport);
    expect(res.ok).toBe(true);
    expect(res.violations).toEqual([]);
  });

  it('FAILS when any public table lacks RLS (negative test)', () => {
    const badReport: SecurityAuditReport = {
      ...healthyReport,
      tables: [
        ...healthyReport.tables,
        {
          table_name: 'unprotected_table',
          rls_enabled: false,
          force_rls: false,
          policies: [],
          anon_grants: [],
          authenticated_grants: [],
        },
      ],
    };

    const res = evaluateSecurityAuditReport(badReport);
    expect(res.ok).toBe(false);
    expect(res.violations[0]).toContain('unprotected_table');
  });

  it('FAILS when any SECURITY DEFINER function lacks a pinned search_path (negative test)', () => {
    const badReport: SecurityAuditReport = {
      ...healthyReport,
      functions: [
        ...healthyReport.functions,
        {
          signature: 'unsafe_definer()',
          function_name: 'unsafe_definer',
          security_definer: true,
          has_pinned_search_path: false,
          config: [],
          public_execute: false,
          anon_execute: false,
          authenticated_execute: false,
        },
      ],
    };

    const res = evaluateSecurityAuditReport(badReport);
    expect(res.ok).toBe(false);
    expect(res.violations[0]).toContain('unsafe_definer');
  });

  it('FAILS when a server-only RPC is executable by anon or authenticated', () => {
    const badReport: SecurityAuditReport = {
      ...healthyReport,
      functions: [
        {
          ...healthyReport.functions[0],
          authenticated_execute: true,
        },
      ],
    };

    const res = evaluateSecurityAuditReport(badReport);
    expect(res.ok).toBe(false);
    expect(res.violations[0]).toContain('consume_quota');
  });

  it('allows split read-only anon SELECT policy on catalog table plans while still rejecting anon on tenant tables', () => {
    const withCatalogPlans: SecurityAuditReport = {
      ...healthyReport,
      tables: [
        ...healthyReport.tables,
        {
          table_name: 'plans',
          rls_enabled: true,
          force_rls: false,
          policies: [
            {
              policy_name: 'plans_select_anon_active',
              command: 'SELECT',
              permissive: 'PERMISSIVE',
              roles: ['anon'],
              has_using: true,
              has_with_check: false,
            },
            {
              policy_name: 'plans_select_authenticated',
              command: 'SELECT',
              permissive: 'PERMISSIVE',
              roles: ['authenticated'],
              has_using: true,
              has_with_check: false,
            },
          ],
          anon_grants: ['SELECT'],
          authenticated_grants: ['SELECT'],
        },
      ],
    };
    expect(evaluateSecurityAuditReport(withCatalogPlans).ok).toBe(true);

    const anonOnLeads: SecurityAuditReport = {
      ...withCatalogPlans,
      tables: [
        {
          ...healthyReport.tables[0],
          policies: [
            {
              policy_name: 'leads_anon_leak',
              command: 'SELECT',
              permissive: 'PERMISSIVE',
              roles: ['anon'],
              has_using: true,
              has_with_check: false,
            },
          ],
        },
      ],
    };
    const leakResult = evaluateSecurityAuditReport(anonOnLeads);
    expect(leakResult.ok).toBe(false);
    expect(leakResult.violations[0]).toContain('anon/public');
  });
});

describe('Milestone 6 Scope 2: Security headers & noindex rules', () => {
  it('builds a Turnstile-compatible CSP and omits unsafe-eval in production', () => {
    const prodCsp = buildContentSecurityPolicy({
      isDev: false,
      isHttps: true,
      supabaseUrl: 'https://demo.supabase.co',
    });

    expect(prodCsp).toContain('https://challenges.cloudflare.com');
    expect(prodCsp).toContain("frame-ancestors 'none'");
    expect(prodCsp).toContain("object-src 'none'");
    expect(prodCsp).toContain('upgrade-insecure-requests');
    expect(prodCsp).not.toContain("'unsafe-eval'");
  });

  it('configures base security headers and X-Robots-Tag noindex on app, form, auth, and api routes', () => {
    const rules = buildNextSecurityHeaders({ isDev: false, isHttps: true });
    const rootRule = rules.find((r) => r.source === '/:path*');
    expect(rootRule).toBeDefined();

    const headerMap = new Map(rootRule!.headers.map((h) => [h.key, h.value]));
    expect(headerMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headerMap.get('X-Frame-Options')).toBe('DENY');
    expect(headerMap.get('Permissions-Policy')).toContain('camera=()');
    expect(headerMap.get('Strict-Transport-Security')).toContain('max-age=');

    const noindexSources = rules
      .filter((r) => r.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')))
      .map((r) => r.source);

    expect(noindexSources).toEqual(
      expect.arrayContaining([
        '/dashboard/:path*',
        '/leads/:path*',
        '/f/:path*',
        '/login',
        '/signup',
        '/api/:path*',
      ])
    );
    expect(noindexSources).not.toContain('/');
    expect(noindexSources).not.toContain('/privacy');
    expect(noindexSources).not.toContain('/terms');
  });
});

describe('Milestone 6 Scope 4: CSV export formula neutralization', () => {
  it('neutralizes spreadsheet formula triggers and quotes special characters safely', () => {
    const header = getLeadExportHeaderLine();
    expect(header).toContain('id,created_at,name,email,phone');

    const line = serializeLeadExportRow({
      id: 'lead-1',
      created_at: '2026-11-21T10:00:00.000Z',
      name: '=cmd|"/c calc"!A0',
      email: 'buyer@example.pk',
      phone: '+923001234567',
      status: 'new',
      source: 'web_form',
      priority: 'medium',
      consent_at: '2026-11-21T10:00:00.000Z',
      replied_at: null,
      last_contacted_at: null,
      closed_at: null,
      archived_at: null,
      followup_count: 0,
      metadata: { possible_duplicate: false, over_quota: false },
      inquiry: '-2+3, interested in "DHA Phase 6"',
    });

    expect(line).toContain('"\'=cmd|""/c calc""!A0"');
    expect(line).toContain("'+923001234567");
    expect(line).toContain('"\'-2+3, interested in ""DHA Phase 6"""');

    const atLine = serializeLeadExportRow({
      id: 'lead-2',
      created_at: '2026-11-21T10:00:00.000Z',
      name: ' @SUM(1+1)',
      email: 'buyer2@example.pk',
      phone: null,
      status: 'new',
      source: 'manual',
      priority: null,
      consent_at: null,
      replied_at: null,
      last_contacted_at: null,
      closed_at: null,
      archived_at: null,
      followup_count: 0,
      metadata: null,
      inquiry: 'Normal inquiry',
    });
    expect(atLine).toContain("' @SUM(1+1)");
  });
});

describe('Milestone 6 Scope 5: Operational readiness, daily cap, deep health & no-PII logging', () => {
  it('saves valid Turnstile-verified inquiries with skipAiDailyCap when tenant daily threshold is reached, while rejecting per-IP daily floods', async () => {
    const basePayload = JSON.stringify({
      publicKey: 'frm_valid_12345',
      name: 'Bilal Ahmed',
      email: 'bilal@example.pk',
      phone: '0300-1234567',
      inquiry: 'Looking for a 10 marla plot in Lahore.',
      consent: true,
      turnstileToken: 'tok_ok',
      website: '',
    });

    // 1. Tenant daily threshold exceeded -> STILL returns 201 and saves lead with skipAiDailyCap: true
    const tenantThresholdCheck = vi
      .fn()
      .mockResolvedValueOnce({ allowed: true, remaining: 4, resetAtIso: new Date().toISOString() }) // burst IP+form
      .mockResolvedValueOnce({ allowed: true, remaining: 19, resetAtIso: new Date().toISOString() }) // daily IP cap
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAtIso: new Date().toISOString() }); // daily tenant threshold

    const saveLeadMock = vi.fn().mockResolvedValue({
      leadId: '22222222-2222-4222-8222-222222222222',
      possibleDuplicate: false,
    });

    const tenantThresholdRes = await handlePublicLeadRequest(
      {
        rawBody: basePayload,
        clientIp: '203.0.113.10',
      },
      {
        rateLimiter: { check: tenantThresholdCheck },
        dailyIpCap: 20,
        dailyTenantCap: 200,
        verifyTurnstile: async () => ({ ok: true }),
        resolveFormByPublicKey: async () => ({
          id: '44444444-4444-4444-8444-444444444444',
          tenantId: '11111111-1111-4111-8111-111111111111',
          publicKey: 'frm_valid_12345',
          name: 'Main Form',
          active: true,
          allowedOrigins: [],
          successMessage: null,
          tenantStatus: 'active',
        }),
        saveLead: saveLeadMock,
      }
    );

    expect(tenantThresholdRes.status).toBe(201);
    expect(tenantThresholdRes.body.ok).toBe(true);
    expect(saveLeadMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: '11111111-1111-4111-8111-111111111111',
        skipAiDailyCap: true,
      })
    );
    expect(tenantThresholdCheck).toHaveBeenNthCalledWith(
      3,
      expect.stringMatching(/^public_daily_tenant:11111111-1111-4111-8111-111111111111:\d{4}-\d{2}-\d{2}$/),
      200,
      86_400
    );

    // 2. Per-IP daily cap exceeded -> rejects 429 before saving
    const ipDailyCheck = vi
      .fn()
      .mockResolvedValueOnce({ allowed: true, remaining: 4, resetAtIso: new Date().toISOString() })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, resetAtIso: new Date().toISOString() });
    const blockedSaveMock = vi.fn();

    const ipFloodRes = await handlePublicLeadRequest(
      {
        rawBody: basePayload,
        clientIp: '203.0.113.10',
      },
      {
        rateLimiter: { check: ipDailyCheck },
        dailyIpCap: 20,
        verifyTurnstile: async () => ({ ok: true }),
        resolveFormByPublicKey: vi.fn(),
        saveLead: blockedSaveMock,
      }
    );

    expect(ipFloodRes.status).toBe(429);
    expect(ipFloodRes.body.ok).toBe(false);
    expect(blockedSaveMock).not.toHaveBeenCalled();
    expect(ipDailyCheck).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/^public_ip_daily:203\.0\.113\.10:\d{4}-\d{2}-\d{2}$/),
      20,
      86_400
    );

    // 3. processLeadIntake with skipAiDailyCap flags metadata.daily_cap_exceeded and logs lead.daily_threshold_review
    const { processLeadIntake } = await import('@/lib/leads/intake');
    const insertedLeads: Array<Record<string, unknown>> = [];
    const insertedLogs: Array<Record<string, unknown>> = [];
    const mockSupabase = {
      from(table: string) {
        if (table === 'tenants') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { status: 'active' }, error: null }),
              }),
            }),
          };
        }
        if (table === 'leads') {
          return {
            select: () => ({
              eq() {
                return this;
              },
              ilike() {
                return this;
              },
              limit: async () => ({ data: [], error: null }),
            }),
            insert: (payload: Record<string, unknown>) => {
              insertedLeads.push(payload);
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: '33333333-3333-4333-8333-333333333333' },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === 'suppression_list') {
          return {
            select: () => ({
              eq() {
                return this;
              },
              limit: async () => ({ data: [], error: null }),
            }),
          };
        }
        if (table === 'automation_logs') {
          return {
            insert: async (payload: Record<string, unknown> | Array<Record<string, unknown>>) => {
              const rows = Array.isArray(payload) ? payload : [payload];
              insertedLogs.push(...rows);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
      rpc: async () => ({ data: [{ allowed: true }], error: null }),
    };

    await processLeadIntake({
      tenantId: '11111111-1111-4111-8111-111111111111',
      name: 'Overflow Buyer',
      email: 'overflow@example.pk',
      phone: '0300-1234567',
      inquiry: 'Interested in 10 marla plot in DHA Lahore.',
      source: 'web_form',
      consentText: 'Web form consent',
      skipAiDailyCap: true,
      adminClient: mockSupabase as never,
    });

    expect(insertedLeads[0]).toMatchObject({
      metadata: { daily_cap_exceeded: true },
    });
    expect(insertedLogs.map((e) => e.action)).toEqual([
      'lead.created',
      'lead.daily_threshold_review',
    ]);
  });

  it('protects /api/health/deep with CRON_SECRET and surfaces component status cleanly', async () => {
    const validEnv = {
      NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'a'.repeat(32),
      NEXT_PUBLIC_APP_URL: 'https://app.example.com',
      SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(32),
      CRON_SECRET: 'cron_secret_at_least_16_chars',
    };

    const unauth = await evaluateDeepHealth(null, 'req-1', {
      env: validEnv,
      checkDatabaseAndPlans: async () => ({ dbOk: true, plansOk: true }),
    });
    expect(unauth.status).toBe(401);
    expect(unauth.authorized).toBe(false);

    const healthy = await evaluateDeepHealth(
      `Bearer ${validEnv.CRON_SECRET}`,
      'req-2',
      {
        env: validEnv,
        checkDatabaseAndPlans: async () => ({ dbOk: true, plansOk: true }),
      }
    );
    expect(healthy.status).toBe(200);
    expect(healthy.report?.components).toEqual({
      config: 'ok',
      database: 'ok',
      plans: 'ok',
    });

    const degraded = await evaluateDeepHealth(
      `Bearer ${validEnv.CRON_SECRET}`,
      'req-3',
      {
        env: validEnv,
        checkDatabaseAndPlans: async () => ({ dbOk: true, plansOk: false }),
      }
    );
    expect(degraded.status).toBe(503);
    expect(degraded.report?.components.plans).toBe('failed');
    expect(
      validatePlanLimitsRows([{ limits_json: { leads_per_month: 20, ai_calls_per_month: 20 } }])
    ).toBe(true);
    expect(validatePlanLimitsRows([{ limits_json: { monthly_leads: 20 } }])).toBe(false);
  });

  it('redacts personal data keys in logServerEvent and ErrorMonitor and ensures no direct PII logging in src/', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    logServerEvent('info', 'test.event', {
      requestId: 'req-123',
      email: 'secret@example.pk',
      phone: '+923001234567',
      inquiry: 'Private buyer message',
      suggested_reply: 'Private reply text',
      rawBody: '{"name":"Ali"}',
      rowCount: 42,
    });

    expect(infoSpy).toHaveBeenCalledTimes(1);
    const logged = infoSpy.mock.calls[0]?.[0] as string;
    expect(logged).toContain('"rowCount":42');
    expect(logged).not.toContain('secret@example.pk');
    expect(logged).not.toContain('+923001234567');
    expect(logged).not.toContain('Private buyer message');
    expect(logged).not.toContain('Private reply text');

    new NoopErrorMonitor().captureException(new Error('DB failure with email=user@example.pk'), {
      requestId: 'req-456',
      route: '/api/leads/export',
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const errLogged = errorSpy.mock.calls[0]?.[0] as string;
    expect(errLogged).toContain('req-456');
    expect(errLogged).not.toContain('user@example.pk');

    infoSpy.mockRestore();
    errorSpy.mockRestore();

    // Source scan: ensure no raw console.(log|info|warn|error) exists in server code outside logger.ts and client error boundaries
    const srcRoot = path.resolve(process.cwd(), 'src');
    const allowedConsoleFiles = new Set([
      path.join(srcRoot, 'lib', 'observability', 'logger.ts'),
      path.join(srcRoot, 'app', 'error.tsx'),
    ]);

    function collectTsFiles(dir: string): string[] {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...collectTsFiles(full));
        } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
          files.push(full);
        }
      }
      return files;
    }

    for (const file of collectTsFiles(srcRoot)) {
      if (allowedConsoleFiles.has(file)) continue;
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `Unexpected raw console call in ${file}`).not.toMatch(
        /\bconsole\.(log|info|warn|error)\s*\(/
      );
    }
  });
});

describe('Milestone 6 Part A2: Hardened Workspace Deletion & Lead CSV Export', () => {
  it('enforces auth, owner-only RBAC, strict slug & input checking, and safe failure order in executeWorkspaceDeletion', async () => {
    const deleteTenantAsAdmin = vi.fn().mockResolvedValue({ deleted: true });
    const recordDeletionAudit = vi.fn().mockResolvedValue(undefined);
    const signOut = vi.fn().mockResolvedValue(undefined);

    const makeDeps = (
      overrides: Partial<Parameters<typeof executeWorkspaceDeletion>[1]> = {}
    ) => ({
      getAuthenticatedUserId: async () => 'user-owner-a',
      getActiveWorkspaceByRls: async () => ({
        tenantId: 'tenant-a',
        slug: 'agency-a',
        role: 'owner' as const,
      }),
      rateLimiter: {
        check: vi.fn().mockResolvedValue({
          allowed: true,
          remaining: 4,
          resetAtIso: new Date().toISOString(),
        }),
      },
      deleteTenantAsAdmin,
      recordDeletionAudit,
      signOut,
      ...overrides,
    });

    // Unauthenticated fails without hitting admin delete
    const unauth = await executeWorkspaceDeletion(
      { confirmationSlug: 'agency-a' },
      makeDeps({ getAuthenticatedUserId: async () => null })
    );
    expect(unauth.ok).toBe(false);
    expect(deleteTenantAsAdmin).not.toHaveBeenCalled();

    // Staff cannot delete workspace
    const staffAttempt = await executeWorkspaceDeletion(
      { confirmationSlug: 'agency-a' },
      makeDeps({
        getActiveWorkspaceByRls: async () => ({
          tenantId: 'tenant-a',
          slug: 'agency-a',
          role: 'staff',
        }),
      })
    );
    expect(staffAttempt.ok).toBe(false);
    expect(deleteTenantAsAdmin).not.toHaveBeenCalled();

    // Client cannot supply tenantId to target Tenant B
    const forgedTenant = await executeWorkspaceDeletion(
      { confirmationSlug: 'agency-a', tenantId: 'tenant-b' },
      makeDeps()
    );
    expect(forgedTenant.ok).toBe(false);
    expect(deleteTenantAsAdmin).not.toHaveBeenCalled();

    // Wrong confirmation slug fails cleanly
    const wrongSlug = await executeWorkspaceDeletion(
      { confirmationSlug: 'wrong-slug' },
      makeDeps()
    );
    expect(wrongSlug.ok).toBe(false);
    expect(deleteTenantAsAdmin).not.toHaveBeenCalled();

    // Failure during admin delete aborts BEFORE writing audit log or signing out
    const deleteFails = await executeWorkspaceDeletion(
      { confirmationSlug: 'agency-a' },
      makeDeps({
        deleteTenantAsAdmin: vi.fn().mockResolvedValue({ deleted: false, error: 'db_down' }),
      })
    );
    expect(deleteFails.ok).toBe(false);
    expect(recordDeletionAudit).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();

    // Valid owner confirmation deletes Tenant A only, writes audit after delete, and signs out
    const success = await executeWorkspaceDeletion(
      { confirmationSlug: 'agency-a' },
      makeDeps()
    );
    expect(success).toEqual({ ok: true, data: { deleted: true } });
    expect(deleteTenantAsAdmin).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      ownerUserId: 'user-owner-a',
    });
    expect(recordDeletionAudit).toHaveBeenCalledWith({
      actorUserId: 'user-owner-a',
      tenantId: 'tenant-a',
      slug: 'agency-a',
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('enforces unauthenticated 401, staff 403, tenantId query rejection, and RLS-only scoping on executeLeadsExport', async () => {
    const recordExportAudit = vi.fn().mockResolvedValue(undefined);
    const fetchLeadsBatchByRls = vi.fn().mockResolvedValue([]);
    const makeDeps = (
      overrides: Partial<Parameters<typeof executeLeadsExport>[1]> = {}
    ) => ({
      requestId: 'req-exp-1',
      publicEnvConfigured: true,
      getAuthenticatedUserId: async () => 'user-owner-a',
      getActiveWorkspaceByRls: async () => ({
        tenantId: 'tenant-a',
        slug: 'agency-a',
        role: 'owner' as const,
      }),
      rateLimiter: {
        check: vi.fn().mockResolvedValue({
          allowed: true,
          remaining: 4,
          resetAtIso: new Date().toISOString(),
        }),
      },
      fetchLeadsBatchByRls,
      recordExportAudit,
      ...overrides,
    });

    // Rejects tenantId / tenant_id query parameter
    const queryTamper = await executeLeadsExport(
      'https://app.example.com/api/leads/export?tenantId=tenant-b',
      makeDeps()
    );
    expect(queryTamper.status).toBe(400);
    expect(fetchLeadsBatchByRls).not.toHaveBeenCalled();

    const snakeQueryTamper = await executeLeadsExport(
      'https://app.example.com/api/leads/export?tenant_id=tenant-b',
      makeDeps()
    );
    expect(snakeQueryTamper.status).toBe(400);

    // Unauthenticated fails 401
    const unauth = await executeLeadsExport(
      'https://app.example.com/api/leads/export',
      makeDeps({ getAuthenticatedUserId: async () => null })
    );
    expect(unauth.status).toBe(401);
    expect(recordExportAudit).not.toHaveBeenCalled();

    // Staff fails 403
    const staff = await executeLeadsExport(
      'https://app.example.com/api/leads/export',
      makeDeps({
        getActiveWorkspaceByRls: async () => ({
          tenantId: 'tenant-a',
          slug: 'agency-a',
          role: 'staff',
        }),
      })
    );
    expect(staff.status).toBe(403);
    expect(fetchLeadsBatchByRls).not.toHaveBeenCalled();
    expect(recordExportAudit).not.toHaveBeenCalled();

    // Owner succeeds scoped only to verified RLS tenantId
    const ownerRes = await executeLeadsExport(
      'https://app.example.com/api/leads/export',
      makeDeps({
        fetchLeadsBatchByRls: vi.fn().mockResolvedValue([
          {
            id: 'lead-1',
            created_at: '2026-11-21T10:00:00.000Z',
            name: 'Zara Khan',
            email: 'zara@example.pk',
            phone: '+923001112233',
            status: 'new',
            source: 'web_form',
            priority: 'medium',
            consent_at: '2026-11-21T10:00:00.000Z',
            replied_at: null,
            last_contacted_at: null,
            closed_at: null,
            archived_at: null,
            followup_count: 0,
            metadata: { possible_duplicate: false, over_quota: false },
            inquiry: 'Looking in DHA Phase 6',
          },
        ]),
      })
    );
    expect(ownerRes.status).toBe(200);
    const csvText = await ownerRes.text();
    expect(csvText).toContain('Zara Khan');
    expect(recordExportAudit).toHaveBeenCalledWith({
      actorUserId: 'user-owner-a',
      tenantId: 'tenant-a',
      rowCount: 1,
    });
  });
});

describe('Milestone 6 Part A3: E2E_MOCK_AI fail-closed runtime guard', () => {
  it('allows E2E_MOCK_AI=1 only when both NODE_ENV and VERCEL_ENV are non-production and throws/fails health in production', async () => {
    expect(isE2eMockAiAllowed({ NODE_ENV: 'development', E2E_MOCK_AI: '1' })).toBe(true);
    expect(
      isE2eMockAiAllowed({ NODE_ENV: 'test', VERCEL_ENV: 'preview', E2E_MOCK_AI: '1' })
    ).toBe(true);
    expect(isE2eMockAiAllowed({ NODE_ENV: 'development', E2E_MOCK_AI: '0' })).toBe(false);
    expect(isE2eMockAiAllowed({ NODE_ENV: 'production', E2E_MOCK_AI: '1' })).toBe(false);
    expect(isE2eMockAiAllowed({ NODE_ENV: 'development', VERCEL_ENV: 'production', E2E_MOCK_AI: '1' })).toBe(false);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      assertNoE2eMockAiInProduction({ NODE_ENV: 'production', E2E_MOCK_AI: '1' })
    ).toThrow(/E2E_MOCK_AI/);
    expect(() =>
      assertNoE2eMockAiInProduction({ NODE_ENV: 'development', VERCEL_ENV: 'production', E2E_MOCK_AI: '1' })
    ).toThrow(/E2E_MOCK_AI/);
    expect(() =>
      assertNoE2eMockAiInProduction({ NODE_ENV: 'production', E2E_MOCK_AI: '' })
    ).not.toThrow();

    // /api/health/deep reports 503 config='failed' when E2E_MOCK_AI is set in production
    const prodHealthFail = await evaluateDeepHealth('Bearer cron_secret_at_least_16_chars', 'req-h1', {
      env: {
        NODE_ENV: 'production',
        VERCEL_ENV: 'production',
        E2E_MOCK_AI: '1',
        NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'a'.repeat(32),
        NEXT_PUBLIC_APP_URL: 'https://app.example.com',
        SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(32),
        CRON_SECRET: 'cron_secret_at_least_16_chars',
      },
      checkDatabaseAndPlans: async () => ({ dbOk: true, plansOk: true }),
    });
    expect(prodHealthFail.status).toBe(503);
    expect(prodHealthFail.report?.components.config).toBe('failed');
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});

describe('Milestone 6 Preview Framing: ALLOW_PREVIEW_FRAMING guard & header matrix', () => {
  it('allows preview framing ONLY when NODE_ENV!==production, VERCEL_ENV!==production, and ALLOW_PREVIEW_FRAMING=1', () => {
    const matrix: Array<{ env: Record<string, string | undefined>; allowed: boolean }> = [
      { env: { NODE_ENV: 'development', ALLOW_PREVIEW_FRAMING: '1' }, allowed: true },
      {
        env: { NODE_ENV: 'test', VERCEL_ENV: 'preview', ALLOW_PREVIEW_FRAMING: '1' },
        allowed: true,
      },
      {
        env: { NODE_ENV: 'development', VERCEL_ENV: 'development', ALLOW_PREVIEW_FRAMING: '1' },
        allowed: true,
      },
      { env: { NODE_ENV: 'development' }, allowed: false },
      { env: { NODE_ENV: 'development', ALLOW_PREVIEW_FRAMING: '0' }, allowed: false },
      { env: { NODE_ENV: 'development', ALLOW_PREVIEW_FRAMING: 'true' }, allowed: false },
      { env: { NODE_ENV: 'production', ALLOW_PREVIEW_FRAMING: '1' }, allowed: false },
      {
        env: { NODE_ENV: 'development', VERCEL_ENV: 'production', ALLOW_PREVIEW_FRAMING: '1' },
        allowed: false,
      },
      {
        env: { NODE_ENV: 'production', VERCEL_ENV: 'production', ALLOW_PREVIEW_FRAMING: '1' },
        allowed: false,
      },
      { env: { NODE_ENV: 'production' }, allowed: false },
    ];

    for (const row of matrix) {
      expect(isPreviewFramingAllowed(row.env)).toBe(row.allowed);
    }

    // Non-production with ALLOW_PREVIEW_FRAMING=1 relaxes frame-ancestors and omits X-Frame-Options
    const previewRules = buildNextSecurityHeaders({
      isDev: true,
      isHttps: false,
      env: { NODE_ENV: 'development', ALLOW_PREVIEW_FRAMING: '1' },
    });
    const previewRootHeaders = new Map(previewRules[0].headers.map((h) => [h.key, h.value]));
    expect(previewRootHeaders.get('X-Frame-Options')).toBeUndefined();
    expect(previewRootHeaders.get('Content-Security-Policy')).toContain('frame-ancestors');
    expect(previewRootHeaders.get('Content-Security-Policy')).not.toContain("frame-ancestors 'none'");

    // Non-production without ALLOW_PREVIEW_FRAMING still enforces DENY + frame-ancestors 'none'
    const lockedDevRules = buildNextSecurityHeaders({
      isDev: true,
      isHttps: false,
      env: { NODE_ENV: 'development' },
    });
    const lockedDevHeaders = new Map(lockedDevRules[0].headers.map((h) => [h.key, h.value]));
    expect(lockedDevHeaders.get('X-Frame-Options')).toBe('DENY');
    expect(lockedDevHeaders.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('refuses production startup/headers and fails /api/health/deep when ALLOW_PREVIEW_FRAMING is set', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() =>
      assertNoPreviewFramingInProduction({ NODE_ENV: 'production', ALLOW_PREVIEW_FRAMING: '1' })
    ).toThrow(/ALLOW_PREVIEW_FRAMING/);
    expect(() =>
      assertNoPreviewFramingInProduction({
        NODE_ENV: 'development',
        VERCEL_ENV: 'production',
        ALLOW_PREVIEW_FRAMING: '1',
      })
    ).toThrow(/ALLOW_PREVIEW_FRAMING/);
    expect(() =>
      assertNoPreviewFramingInProduction({ NODE_ENV: 'production', ALLOW_PREVIEW_FRAMING: '0' })
    ).toThrow(/ALLOW_PREVIEW_FRAMING/);
    expect(() =>
      assertNoPreviewFramingInProduction({ NODE_ENV: 'production', ALLOW_PREVIEW_FRAMING: '' })
    ).not.toThrow();

    expect(() =>
      buildNextSecurityHeaders({
        isDev: false,
        isHttps: true,
        env: { NODE_ENV: 'production', ALLOW_PREVIEW_FRAMING: '1' },
      })
    ).toThrow(/ALLOW_PREVIEW_FRAMING/);

    const deepFail = await evaluateDeepHealth('Bearer cron_secret_at_least_16_chars', 'req-h2', {
      env: {
        NODE_ENV: 'production',
        VERCEL_ENV: 'production',
        ALLOW_PREVIEW_FRAMING: '1',
        NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'a'.repeat(32),
        NEXT_PUBLIC_APP_URL: 'https://app.example.com',
        SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(32),
        CRON_SECRET: 'cron_secret_at_least_16_chars',
      },
      checkDatabaseAndPlans: async () => ({ dbOk: true, plansOk: true }),
    });
    expect(deepFail.status).toBe(503);
    expect(deepFail.report?.components.config).toBe('failed');
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('keeps next.config.ts self-contained and identical to buildNextSecurityHeaders', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const nextConfigSource = fs.readFileSync(
      path.resolve(process.cwd(), 'next.config.ts'),
      'utf8'
    );
    expect(nextConfigSource).not.toMatch(/from\s+['"]\.\/src\//);

    const { default: nextConfig } = await import('../../next.config');
    const configRules = await nextConfig.headers?.();
    const expectedRules = buildNextSecurityHeaders({ env: process.env });
    expect(configRules).toEqual(expectedRules);
  });
});
