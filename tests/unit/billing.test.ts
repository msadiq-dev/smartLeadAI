import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  BillingWebhookError,
  HostedCheckoutStubProvider,
  ManualProvider,
  signWebhookBodyHmacSha256,
} from '@/lib/billing/provider';
import { handlePaymentWebhook } from '@/lib/billing/webhook-handler';
import { consumeTenantQuota } from '@/lib/billing/quota';
import { isWorkspaceMonthlyLeadsOverQuota } from '@/lib/billing/queries';
import { parseManualBillingInstructions, parsePaymentWebhookEnv } from '@/lib/env.server';
import {
  isLeadOverQuota,
  readPlanFeatures,
  readSeatLimit,
  tryReadCanonicalPlanLimit,
} from '@/lib/plans/limits';
import { handleInviteWorkspaceMember } from '@/lib/workspace/invite-handler';
import { processLeadIntake } from '@/lib/leads/intake';
import { OverLimitBanner } from '@/components/billing/over-limit-banner';
import { isProtectedAppPath, resolveMiddlewareNavigation } from '@/lib/supabase/middleware';
import { buildNextSecurityHeaders } from '@/lib/security/headers';
import PricingPage from '@/app/(marketing)/pricing/page';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_ID = '22222222-2222-4222-8222-222222222222';
const WEBHOOK_SECRET = 'whsec_test_secret_at_least_16_chars';

function createStatefulWebhookAdminMock(options?: {
  initialSub?: Record<string, unknown> | null;
  failSubUpsert?: boolean;
}) {
  let failSubUpsert = options?.failSubUpsert ?? false;
  let seq = 0;
  const paymentEvents: Array<Record<string, unknown>> = [];
  const paymentEventUpdates: Array<Record<string, unknown>> = [];
  const subscriptionUpserts: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  let currentSub: Record<string, unknown> | null = options?.initialSub ?? null;

  const admin = {
    from(table: string) {
      if (table === 'plans') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: PLAN_ID }, error: null }),
            }),
          }),
        };
      }

      if (table === 'payment_events') {
        return {
          insert(row: Record<string, unknown>) {
            return {
              select: () => ({
                single: async () => {
                  const existing = paymentEvents.find(
                    (e) =>
                      e.provider === row.provider &&
                      e.provider_event_id === row.provider_event_id
                  );
                  if (existing) {
                    return {
                      data: null,
                      error: { code: '23505', message: 'duplicate key' },
                    };
                  }
                  const stored = { id: `pe_${++seq}`, ...row };
                  paymentEvents.push(stored);
                  return { data: { id: stored.id }, error: null };
                },
              }),
            };
          },
          select() {
            const filters: Record<string, unknown> = {};
            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              async maybeSingle() {
                const match = paymentEvents.find((e) =>
                  Object.entries(filters).every(([k, v]) => e[k] === v)
                );
                return {
                  data: match ? { id: match.id, status: match.status } : null,
                  error: null,
                };
              },
            };
            return chain;
          },
          update(patch: Record<string, unknown>) {
            const filters: Record<string, unknown> = {};
            let allowedStatuses: unknown[] | null = null;
            const applyPatch = () => {
              const matches = paymentEvents.filter((e) => {
                const eqOk = Object.entries(filters).every(([k, v]) => e[k] === v);
                const inOk = !allowedStatuses || allowedStatuses.includes(e.status);
                return eqOk && inOk;
              });
              for (const row of matches) {
                Object.assign(row, patch);
              }
              paymentEventUpdates.push({ patch: { ...patch }, filters: { ...filters } });
              return matches;
            };

            const chain = {
              eq(col: string, val: unknown) {
                filters[col] = val;
                return chain;
              },
              in(_col: string, vals: unknown[]) {
                allowedStatuses = vals;
                return chain;
              },
              select: () => ({
                maybeSingle: async () => {
                  const updated = applyPatch();
                  return {
                    data: updated[0] ? { id: updated[0].id } : null,
                    error: null,
                  };
                },
              }),
              then(
                resolve: (value: { error: null }) => unknown,
                reject?: (reason: unknown) => unknown
              ) {
                applyPatch();
                return Promise.resolve({ error: null }).then(resolve, reject);
              },
            };
            return chain;
          },
        };
      }

      if (table === 'subscriptions') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: currentSub, error: null }),
            }),
          }),
          upsert: async (row: Record<string, unknown>) => {
            if (failSubUpsert) {
              return { error: { code: '50000', message: 'db write failure' } };
            }
            subscriptionUpserts.push(row);
            currentSub = { id: 'sub_1', ...row };
            return { error: null };
          },
        };
      }

      if (table === 'audit_logs') {
        return {
          insert: async (row: Record<string, unknown>) => {
            auditLogs.push(row);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return {
    admin,
    paymentEvents,
    paymentEventUpdates,
    subscriptionUpserts,
    auditLogs,
    setFailSubUpsert(next: boolean) {
      failSubUpsert = next;
    },
    getCurrentSub: () => currentSub,
  };
}

describe('Billing providers & manual transfer instructions', () => {
  it('ManualProvider records billing.manual_request audit log with optional manual_reference without activating', async () => {
    const insertedAuditRows: Array<Record<string, unknown>> = [];
    const mockAdmin = {
      from(table: string) {
        if (table !== 'audit_logs') throw new Error(`Unexpected table: ${table}`);
        return {
          insert: async (row: Record<string, unknown>) => {
            insertedAuditRows.push(row);
            return { error: null };
          },
        };
      },
    };

    const instructions = parseManualBillingInstructions({
      BILLING_BANK_NAME: 'Meezan Bank',
      BILLING_BANK_ACCOUNT_TITLE: 'SmartLead Labs',
      BILLING_BANK_ACCOUNT_NUMBER: '0123456789',
      BILLING_BANK_IBAN: 'PK00MEZN0000000123456789',
      BILLING_BANK_INSTRUCTIONS: 'Include workspace slug in transfer reference.',
    });

    const provider = new ManualProvider({
      adminClient: mockAdmin as never,
      getInstructions: () => instructions,
    });

    const checkout = await provider.createCheckout(
      {
        tenantId: TENANT_ID,
        tenantSlug: 'lahore-estates',
        tenantName: 'Lahore Estates',
        actorUserId: 'user-owner',
      },
      {
        id: PLAN_ID,
        code: 'starter',
        name: 'Starter',
        price: 7500,
        currency: 'PKR',
      },
      { manualReference: 'MEEZAN-TRX-9911' }
    );

    expect(checkout.url).toContain('/app/lahore-estates/billing?request=');
    expect(checkout.url).toContain('#manual-instructions');
    expect(checkout.instructions).toEqual(instructions);
    expect(insertedAuditRows).toHaveLength(1);
    expect(insertedAuditRows[0]).toMatchObject({
      actor_user_id: 'user-owner',
      tenant_id: TENANT_ID,
      action: 'billing.manual_request',
      target_type: 'subscription',
      target_id: TENANT_ID,
      metadata: expect.objectContaining({
        manual_reference: 'MEEZAN-TRX-9911',
      }),
    });
  });

  it('HostedCheckoutStubProvider generates non-activating checkout URL and verifies HMAC-SHA256 webhooks', async () => {
    const auditInserts: Array<Record<string, unknown>> = [];
    const mockAdmin = {
      from: () => ({
        insert: async (row: Record<string, unknown>) => {
          auditInserts.push(row);
          return { error: null };
        },
      }),
    };

    const provider = new HostedCheckoutStubProvider({
      adminClient: mockAdmin as never,
      getWebhookSecret: () => WEBHOOK_SECRET,
    });

    const checkout = await provider.createCheckout(
      {
        tenantId: TENANT_ID,
        tenantSlug: 'karachi-homes',
        tenantName: 'Karachi Homes',
        actorUserId: 'user-owner',
      },
      {
        id: PLAN_ID,
        code: 'pro',
        name: 'Pro',
        price: 18000,
        currency: 'PKR',
      }
    );

    expect(checkout.url).toContain('/app/karachi-homes/billing?checkout=stub&plan=pro');
    expect(auditInserts[0]?.action).toBe('billing.gateway_checkout_created');

    const body = JSON.stringify({
      event_id: 'evt_123',
      event_type: 'subscription.activated',
      tenant_id: TENANT_ID,
      plan_code: 'pro',
      status: 'active',
      current_period_start: '2026-11-20T00:00:00.000Z',
      current_period_end: '2026-12-20T00:00:00.000Z',
    });
    const validSig = signWebhookBodyHmacSha256(body, WEBHOOK_SECRET);

    const validReq = new Request('https://app.example.com/api/webhooks/payments', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-billing-signature': `sha256=${validSig}`,
      },
      body,
    });

    const verified = await provider.verifyWebhook(validReq);
    expect(verified.provider).toBe('gateway');
    expect(verified.providerEventId).toBe('evt_123');
    expect(verified.planCode).toBe('pro');
    expect(verified.status).toBe('active');

    const badSigReq = new Request('https://app.example.com/api/webhooks/payments', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-billing-signature': '0'.repeat(64),
      },
      body,
    });

    await expect(provider.verifyWebhook(badSigReq)).rejects.toBeInstanceOf(BillingWebhookError);

    expect(() => parsePaymentWebhookEnv({ PAYMENT_WEBHOOK_SECRET: 'short' })).toThrow(
      /PAYMENT_WEBHOOK_SECRET/
    );
  });
});

describe('/api/webhooks/payments H1 ledger, retry recovery & stale-event guard', () => {
  it('returns 401 on invalid signature, writes received -> processed only after subscription upsert, and ignores duplicates', async () => {
    const state = createStatefulWebhookAdminMock();
    const provider = new HostedCheckoutStubProvider({
      getWebhookSecret: () => WEBHOOK_SECRET,
    });

    const payload = JSON.stringify({
      event_id: 'evt_idempotent_1',
      event_type: 'invoice.paid',
      tenant_id: TENANT_ID,
      plan_code: 'starter',
      status: 'active',
      current_period_start: '2026-11-20T00:00:00.000Z',
      current_period_end: '2026-12-20T00:00:00.000Z',
    });
    const sig = signWebhookBodyHmacSha256(payload, WEBHOOK_SECRET);

    // 1. Invalid signature -> 401 and zero mutations
    const badRes = await handlePaymentWebhook(
      new Request('https://app.example.com/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-billing-signature': 'bad' },
        body: payload,
      }),
      { provider, adminClient: state.admin as never }
    );
    expect(badRes.status).toBe(401);
    expect(state.paymentEvents).toHaveLength(0);
    expect(state.subscriptionUpserts).toHaveLength(0);
    expect(state.auditLogs).toHaveLength(0);

    // 2. First valid delivery -> payment_events received -> subscriptions upsert -> payment_events processed
    const firstRes = await handlePaymentWebhook(
      new Request('https://app.example.com/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-billing-signature': sig },
        body: payload,
      }),
      {
        provider,
        adminClient: state.admin as never,
        now: () => new Date('2026-11-29T10:00:00.000Z'),
      }
    );
    expect(firstRes).toEqual({
      status: 200,
      body: { ok: true, duplicate: false, eventId: 'evt_idempotent_1' },
    });
    expect(state.subscriptionUpserts).toHaveLength(1);
    expect(state.subscriptionUpserts[0]).toMatchObject({
      tenant_id: TENANT_ID,
      plan_id: PLAN_ID,
      status: 'active',
      grace_until: null,
      current_period_end: '2026-12-20T00:00:00.000Z',
    });
    expect(state.paymentEvents[0]).toMatchObject({
      provider_event_id: 'evt_idempotent_1',
      status: 'processed',
      error: null,
      processed_at: '2026-11-29T10:00:00.000Z',
    });
    expect(state.auditLogs).toHaveLength(1);

    // 3. Duplicate delivery -> 200 and strictly no-op
    const dupRes = await handlePaymentWebhook(
      new Request('https://app.example.com/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-billing-signature': sig },
        body: payload,
      }),
      { provider, adminClient: state.admin as never }
    );
    expect(dupRes).toEqual({
      status: 200,
      body: { ok: true, duplicate: true, eventId: 'evt_idempotent_1' },
    });
    expect(state.subscriptionUpserts).toHaveLength(1);
    expect(state.auditLogs).toHaveLength(1);
  });

  it('marks payment_events failed on subscription upsert error and allows retry recovery to processed', async () => {
    const state = createStatefulWebhookAdminMock({ failSubUpsert: true });
    const provider = new HostedCheckoutStubProvider({
      getWebhookSecret: () => WEBHOOK_SECRET,
    });

    const payload = JSON.stringify({
      event_id: 'evt_retry_1',
      event_type: 'invoice.paid',
      tenant_id: TENANT_ID,
      plan_code: 'pro',
      status: 'active',
      current_period_start: '2026-11-20T00:00:00.000Z',
      current_period_end: '2026-12-20T00:00:00.000Z',
    });
    const sig = signWebhookBodyHmacSha256(payload, WEBHOOK_SECRET);

    const failedRes = await handlePaymentWebhook(
      new Request('https://app.example.com/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-billing-signature': sig },
        body: payload,
      }),
      { provider, adminClient: state.admin as never }
    );
    expect(failedRes.status).toBe(500);
    expect(state.paymentEvents[0]).toMatchObject({
      provider_event_id: 'evt_retry_1',
      status: 'failed',
      error: 'subscription_update_failed',
      processed_at: null,
    });
    expect(state.auditLogs).toHaveLength(0);

    // Transient DB error resolves; payment gateway retries same event_id -> recovers cleanly
    state.setFailSubUpsert(false);

    const retryRes = await handlePaymentWebhook(
      new Request('https://app.example.com/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-billing-signature': sig },
        body: payload,
      }),
      {
        provider,
        adminClient: state.admin as never,
        now: () => new Date('2026-11-29T10:05:00.000Z'),
      }
    );
    expect(retryRes).toEqual({
      status: 200,
      body: { ok: true, duplicate: false, retried: true, eventId: 'evt_retry_1' },
    });
    expect(state.subscriptionUpserts).toHaveLength(1);
    expect(state.paymentEvents[0]).toMatchObject({
      provider_event_id: 'evt_retry_1',
      status: 'processed',
      error: null,
      processed_at: '2026-11-29T10:05:00.000Z',
    });
    expect(state.auditLogs).toHaveLength(1);
  });

  it('ignores older out-of-order webhooks via stale-event guard without overwriting newer subscription', async () => {
    const state = createStatefulWebhookAdminMock({
      initialSub: {
        id: 'sub_1',
        tenant_id: TENANT_ID,
        status: 'active',
        current_period_start: '2026-11-25T00:00:00.000Z',
        current_period_end: '2026-12-25T00:00:00.000Z',
        updated_at: '2026-11-26T12:00:00.000Z',
      },
    });
    const provider = new HostedCheckoutStubProvider({
      getWebhookSecret: () => WEBHOOK_SECRET,
    });

    const stalePayload = JSON.stringify({
      event_id: 'evt_stale_older',
      event_type: 'subscription.canceled',
      tenant_id: TENANT_ID,
      plan_code: 'starter',
      status: 'canceled',
      occurred_at: '2026-11-26T11:00:00.000Z',
      current_period_start: '2026-11-20T00:00:00.000Z',
      current_period_end: '2026-12-20T00:00:00.000Z',
    });
    const sig = signWebhookBodyHmacSha256(stalePayload, WEBHOOK_SECRET);

    const staleRes = await handlePaymentWebhook(
      new Request('https://app.example.com/api/webhooks/payments', {
        method: 'POST',
        headers: { 'x-billing-signature': sig },
        body: stalePayload,
      }),
      { provider, adminClient: state.admin as never }
    );
    expect(staleRes).toEqual({
      status: 200,
      body: {
        ok: true,
        duplicate: false,
        ignored: true,
        stale: true,
        eventId: 'evt_stale_older',
      },
    });
    expect(state.subscriptionUpserts).toHaveLength(0);
    expect(state.auditLogs).toHaveLength(0);
    expect(state.getCurrentSub()?.status).toBe('active');
    expect(state.paymentEvents[0]).toMatchObject({
      provider_event_id: 'evt_stale_older',
      status: 'ignored',
      error: 'stale_event_ignored',
    });
  });
});

describe('H2 fail-closed quota enforcement (consumeTenantQuota & fallback)', () => {
  it('enforces fail-closed consume_quota across leads, ai_calls, and emails', async () => {
    for (const metric of ['leads', 'ai_calls', 'emails'] as const) {
      const okClient = {
        rpc: vi.fn(async () => ({
          data: [{ allowed: true, used: 3, quota: 200 }],
          error: null,
        })),
      };
      expect(await consumeTenantQuota(okClient as never, TENANT_ID, metric, 1)).toEqual({
        allowed: true,
        used: 3,
        quota: 200,
        reason: 'allowed',
      });
      expect(okClient.rpc).toHaveBeenCalledWith('consume_quota', {
        p_tenant_id: TENANT_ID,
        p_metric: metric,
        p_amount: 1,
      });
    }

    const rpcErrClient = {
      rpc: async () => ({ data: null, error: { code: 'P0001', message: 'db down' } }),
    };
    expect(await consumeTenantQuota(rpcErrClient as never, TENANT_ID, 'ai_calls', 1)).toEqual({
      allowed: false,
      used: 0,
      quota: 0,
      reason: 'rpc_error',
    });

    const emptyRowClient = {
      rpc: async () => ({ data: [], error: null }),
    };
    expect(await consumeTenantQuota(emptyRowClient as never, TENANT_ID, 'emails', 1)).toEqual({
      allowed: false,
      used: 0,
      quota: 0,
      reason: 'invalid_response',
    });

    const inactiveSubClient = {
      rpc: async () => ({ data: [{ allowed: false, used: 0, quota: 0 }], error: null }),
    };
    expect(await consumeTenantQuota(inactiveSubClient as never, TENANT_ID, 'leads', 1)).toEqual({
      allowed: false,
      used: 0,
      quota: 0,
      reason: 'inactive_subscription',
    });

    const exceededClient = {
      rpc: async () => ({ data: [{ allowed: false, used: 200, quota: 200 }], error: null }),
    };
    expect(await consumeTenantQuota(exceededClient as never, TENANT_ID, 'leads', 1)).toEqual({
      allowed: false,
      used: 200,
      quota: 200,
      reason: 'quota_exceeded',
    });
  });

  it('fails closed in isWorkspaceMonthlyLeadsOverQuota on inactive status and in processLeadIntake on invalid RPC output', async () => {
    const canceledAdmin = {
      from(table: string) {
        if (table === 'subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    status: 'canceled',
                    grace_until: null,
                    plans: { limits_json: { leads_per_month: 500 } },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'usage_monthly') {
          return {
            select: () => ({
              eq() {
                return this;
              },
              maybeSingle: async () => ({ data: { leads_count: 1 }, error: null }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
    };
    expect(await isWorkspaceMonthlyLeadsOverQuota(TENANT_ID, canceledAdmin as never)).toBe(true);

    const insertedLeads: Array<Record<string, unknown>> = [];
    const intakeAdmin = {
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
                    data: { id: '55555555-5555-4555-8555-555555555555' },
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
            insert: async () => ({ error: null }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
      rpc: async () => ({ data: null, error: null }),
    };

    await processLeadIntake({
      tenantId: TENANT_ID,
      name: 'Invalid Quota Row Buyer',
      email: 'failclosed@example.pk',
      inquiry: 'Checking fail-closed intake.',
      source: 'web_form',
      consentText: 'Web form checkbox consent',
      adminClient: intakeAdmin as never,
    });

    expect(insertedLeads[0]).toMatchObject({
      metadata: { over_quota: true },
    });
  });

  it('reads canonical plan features from features_json with csv_export failing closed', () => {
    expect(readPlanFeatures(null)).toEqual([
      { key: 'csv_export', label: 'CSV export', enabled: false },
    ]);
    expect(
      readPlanFeatures({
        csv_export: true,
        ai_qualification: true,
        auto_send: false,
      })
    ).toEqual([
      { key: 'csv_export', label: 'CSV export', enabled: true },
      { key: 'ai_qualification', label: 'AI qualification', enabled: true },
      { key: 'auto_send', label: 'Auto-send replies', enabled: false },
    ]);
  });
});

describe('Seat invitation RBAC & can_add_seat enforcement', () => {
  it('enforces auth, owner/admin RBAC, and calls can_add_seat BEFORE inviteUserByEmail', async () => {
    const callOrder: string[] = [];
    const inviteMock = vi.fn(async () => {
      callOrder.push('inviteUserByEmail');
      return { userId: '33333333-3333-4333-8333-333333333333' };
    });
    const canAddSeatMock = vi.fn(async () => {
      callOrder.push('can_add_seat');
      return { allowed: true };
    });
    const insertMemberMock = vi.fn(async () => {
      callOrder.push('insertMember');
      return {};
    });
    const recordAuditMock = vi.fn(async () => {
      callOrder.push('recordAudit');
    });

    // 1. Unauthenticated -> 401
    const unauth = await handleInviteWorkspaceMember(
      { rawBody: { email: 'agent@agency.pk', role: 'staff' } },
      { getCallerUserId: async () => null }
    );
    expect(unauth.status).toBe(401);

    // 2. Staff role -> 403 without checking seat quota or sending invite
    const staffAttempt = await handleInviteWorkspaceMember(
      { rawBody: { email: 'agent@agency.pk', role: 'staff' } },
      {
        getCallerUserId: async () => 'user-staff',
        resolveAuthorizedMembership: async () => ({ tenantId: TENANT_ID, role: 'staff' }),
        canAddSeat: canAddSeatMock,
        inviteUserByEmail: inviteMock,
      }
    );
    expect(staffAttempt.status).toBe(403);
    expect(canAddSeatMock).not.toHaveBeenCalled();
    expect(inviteMock).not.toHaveBeenCalled();

    // 3. Seat limit reached -> 403 BEFORE inviteUserByEmail
    const seatFull = await handleInviteWorkspaceMember(
      { rawBody: { email: 'agent@agency.pk', role: 'staff' } },
      {
        getCallerUserId: async () => 'user-owner',
        resolveAuthorizedMembership: async () => ({ tenantId: TENANT_ID, role: 'owner' }),
        canAddSeat: async () => ({ allowed: false }),
        inviteUserByEmail: inviteMock,
      }
    );
    expect(seatFull.status).toBe(403);
    expect(inviteMock).not.toHaveBeenCalled();

    // 4. Active admin with available seat -> can_add_seat runs BEFORE inviteUserByEmail -> inserts status='invited'
    const success = await handleInviteWorkspaceMember(
      { rawBody: { email: 'newagent@agency.pk', role: 'admin' } },
      {
        getCallerUserId: async () => 'user-admin',
        resolveAuthorizedMembership: async () => ({ tenantId: TENANT_ID, role: 'admin' }),
        canAddSeat: canAddSeatMock,
        inviteUserByEmail: inviteMock,
        insertInvitedMember: insertMemberMock,
        recordAudit: recordAuditMock,
      }
    );

    expect(success).toEqual({
      status: 201,
      body: {
        ok: true,
        member: {
          userId: '33333333-3333-4333-8333-333333333333',
          role: 'admin',
          status: 'invited',
        },
      },
    });
    expect(callOrder).toEqual([
      'can_add_seat',
      'inviteUserByEmail',
      'insertMember',
      'recordAudit',
    ]);
    expect(insertMemberMock).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      userId: '33333333-3333-4333-8333-333333333333',
      role: 'admin',
      invitedBy: 'user-admin',
    });
  });
});

describe('Over-quota lead flagging, limits parsing, pricing & billing route protection', () => {
  it('reads emails_per_month & seats limits and detects over_quota lead metadata', async () => {
    const limitsJson = {
      leads_per_month: 200,
      ai_calls_per_month: 200,
      emails_per_month: 500,
      seats: 3,
    };
    expect(tryReadCanonicalPlanLimit(limitsJson, 'emails_per_month')).toBe(500);
    expect(readSeatLimit(limitsJson)).toBe(3);

    expect(isLeadOverQuota({ metadata: { over_quota: true } })).toBe(true);
    expect(isLeadOverQuota({ metadata: {} })).toBe(false);
    expect(isLeadOverQuota(null)).toBe(false);

    const insertedLeads: Array<Record<string, unknown>> = [];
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
                    data: { id: '44444444-4444-4444-8444-444444444444' },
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
            insert: async () => ({ error: null }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
      rpc: async (fnName: string) => {
        if (fnName === 'consume_quota') {
          return { data: [{ allowed: true, used: 1, quota: 200 }], error: null };
        }
        return { data: null, error: null };
      },
    };

    await processLeadIntake({
      tenantId: TENANT_ID,
      name: 'Quota Overflow Buyer',
      email: 'overflow@example.pk',
      phone: '0300-9876543',
      inquiry: 'Need details for 1 kanal plot.',
      source: 'web_form',
      consentText: 'Web form checkbox consent',
      overQuota: true,
      adminClient: mockSupabase as never,
    });

    expect(insertedLeads[0]).toMatchObject({
      metadata: { over_quota: true },
    });

    const bannerHtml = renderToStaticMarkup(
      createElement(OverLimitBanner, {
        tenantSlug: 'lahore-estates',
        overQuotaCount: 2,
      })
    );
    expect(bannerHtml).toContain('Over limit:');
    expect(bannerHtml).toContain('/app/lahore-estates/billing');
  });

  it('protects /app/[tenantSlug]/billing in middleware & noindex headers and renders /pricing safely', async () => {
    expect(isProtectedAppPath('/app/lahore-estates/billing')).toBe(true);
    expect(resolveMiddlewareNavigation('/app/lahore-estates/billing', '', false)).toEqual({
      action: 'redirect',
      location: '/login?next=%2Fapp%2Flahore-estates%2Fbilling',
    });

    const rules = buildNextSecurityHeaders({ isDev: false, isHttps: true });
    const noindexSources = rules
      .filter((r) => r.headers.some((h) => h.key === 'X-Robots-Tag' && h.value.includes('noindex')))
      .map((r) => r.source);
    expect(noindexSources).toContain('/app/:path*');

    const pricingHtml = renderToStaticMarkup(await PricingPage());
    expect(pricingHtml).toContain('Plans built for fast, human-reviewed lead response');
    expect(pricingHtml).not.toContain('NEXT_PUBLIC_');
    expect(pricingHtml).not.toContain('PAYMENT_WEBHOOK_SECRET');
  });
});
