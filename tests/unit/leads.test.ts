import { describe, expect, it, vi } from 'vitest';
import { normalizePhoneToE164 } from '@/lib/security/phone';
import { normalizeEmail } from '@/lib/leads/intake';
import { isValidEmailSyntax, normalizeLeadContacts } from '@/lib/leads/normalization';
import { validateStatusTransition } from '@/lib/leads/lifecycle';
import { parseAllowedOrigins } from '@/lib/validation/leads';
import { updateLeadAiAnalysisSchema } from '@/lib/validation/ai';
import {
  getDashboardStats,
  listLeads,
  parseTenantDashboardStatsPayload,
} from '@/lib/leads/queries';

const mockCreateClient = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: mockCreateClient,
}));

describe('Phone E.164 normalization', () => {
  it('normalizes Pakistani 03xx mobile numbers with or without spaces/dashes', () => {
    expect(normalizePhoneToE164('03001234567')).toEqual({
      valid: true,
      e164: '+923001234567',
    });
    expect(normalizePhoneToE164('0300-1234567')).toEqual({
      valid: true,
      e164: '+923001234567',
    });
    expect(normalizePhoneToE164('0321 987 6543')).toEqual({
      valid: true,
      e164: '+923219876543',
    });
  });

  it('normalizes +92, 92, 0092, Pakistani landlines, and international numbers', () => {
    expect(normalizePhoneToE164('+92 300 123-4567')).toEqual({
      valid: true,
      e164: '+923001234567',
    });
    expect(normalizePhoneToE164('00923001234567')).toEqual({
      valid: true,
      e164: '+923001234567',
    });
    expect(normalizePhoneToE164('923001234567')).toEqual({
      valid: true,
      e164: '+923001234567',
    });
    expect(normalizePhoneToE164('042-35761234')).toEqual({
      valid: true,
      e164: '+924235761234',
    });
    expect(normalizePhoneToE164('+44 20 7946 0958')).toEqual({
      valid: true,
      e164: '+442079460958',
    });
  });

  it('rejects malformed or invalid phone numbers', () => {
    expect(normalizePhoneToE164('+9203001234567').valid).toBe(false);
    expect(normalizePhoneToE164('030012345').valid).toBe(false);
    expect(normalizePhoneToE164('0300-abc-1234').valid).toBe(false);
    expect(normalizePhoneToE164('12345').valid).toBe(false);
    expect(normalizePhoneToE164('').valid).toBe(false);
  });
});

describe('Required email and optional phone normalization', () => {
  it('normalizes valid email and optional E.164 phone', () => {
    const email = normalizeEmail('  Buyer.Name@Example.PK ');
    expect(email).toBe('buyer.name@example.pk');
    expect(isValidEmailSyntax(email!)).toBe(true);

    expect(
      normalizeLeadContacts({ email: '  Buyer.Name@Example.PK ', phone: '0300-1234567' })
    ).toEqual({
      ok: true,
      normalizedEmail: 'buyer.name@example.pk',
      normalizedPhone: '+923001234567',
    });

    expect(
      normalizeLeadContacts({ email: 'only-email@example.pk', phone: '' })
    ).toEqual({
      ok: true,
      normalizedEmail: 'only-email@example.pk',
      normalizedPhone: null,
    });
  });

  it('rejects missing/invalid email (no phone-only leads) and invalid optional phones', () => {
    expect(normalizeLeadContacts({ email: null, phone: '+923001234567' })).toMatchObject({
      ok: false,
      errorCode: 'MISSING_EMAIL',
    });
    expect(normalizeLeadContacts({ email: 'bad-email', phone: '+923001234567' })).toMatchObject({
      ok: false,
      errorCode: 'INVALID_EMAIL',
    });
    expect(normalizeLeadContacts({ email: 'ok@example.pk', phone: '12345' })).toMatchObject({
      ok: false,
      errorCode: 'INVALID_PHONE',
    });
  });
});

describe('Lead lifecycle status transition rules', () => {
  it('allows valid forward lifecycle transitions and same-status no-ops', () => {
    expect(validateStatusTransition('new', 'new')).toEqual({ valid: true, noOp: true });
    expect(validateStatusTransition('new', 'contacted')).toEqual({ valid: true, noOp: false });
    expect(validateStatusTransition('contacted', 'converted')).toEqual({
      valid: true,
      noOp: false,
    });
    expect(validateStatusTransition('closed_lost', 'contacted')).toEqual({
      valid: true,
      noOp: false,
    });
  });

  it('rejects invalid backward or terminal transitions', () => {
    expect(validateStatusTransition('converted', 'new').valid).toBe(false);
    expect(validateStatusTransition('unsubscribed', 'contacted').valid).toBe(false);
    expect(validateStatusTransition('unsubscribed', 'new').valid).toBe(false);
  });
});

describe('Allowed origins parser', () => {
  it('normalizes valid origins and rejects paths or invalid URLs', () => {
    expect(parseAllowedOrigins('https://Agency.PK\nhttp://localhost:3000')).toEqual({
      valid: true,
      origins: ['https://agency.pk', 'http://localhost:3000'],
    });
    expect(parseAllowedOrigins('https://agency.pk/contact').valid).toBe(false);
    expect(parseAllowedOrigins('not-a-url').valid).toBe(false);
  });
});

describe('Step 3b: Leads pagination 25, priority filter, dashboard RPC, and AI edit schema', () => {
  it('lists leads with default pageSize 25, priority filter, and parameterized ilike search', async () => {
    const rangeCalls: Array<[number, number]> = [];
    const eqCalls: Array<[string, unknown]> = [];
    const ilikeCalls: Array<[string, string]> = [];
    let orCalled = false;

    const fakeClient = {
      from() {
        const chain: Record<string, unknown> = {
          select() {
            return chain;
          },
          eq(col: string, val: unknown) {
            eqCalls.push([col, val]);
            return chain;
          },
          is() {
            return chain;
          },
          not() {
            return chain;
          },
          in() {
            return chain;
          },
          order() {
            return chain;
          },
          ilike(col: string, pattern: string) {
            ilikeCalls.push([col, pattern]);
            return chain;
          },
          or() {
            orCalled = true;
            return chain;
          },
          limit: async () => ({
            data: [{ id: 'lead-1' }],
            error: null,
          }),
          range(from: number, to: number) {
            rangeCalls.push([from, to]);
            return chain;
          },
          then(resolve: (val: unknown) => void) {
            resolve({ data: [], count: 0, error: null });
          },
        };
        return chain;
      },
    };

    mockCreateClient.mockResolvedValue(fakeClient);

    const res = await listLeads({
      tenantId: '11111111-1111-4111-8111-111111111111',
      page: 2,
      q: 'bilal',
      status: 'ai_qualified',
      priority: 'urgent',
      assignedTo: '22222222-2222-4222-8222-222222222222',
    });

    expect(res.pageSize).toBe(25);
    expect(rangeCalls).toEqual([[25, 49]]);
    expect(orCalled).toBe(false);
    expect(ilikeCalls).toEqual([
      ['name', '%bilal%'],
      ['email', '%bilal%'],
      ['phone', '%bilal%'],
    ]);
    expect(eqCalls).toContainEqual(['status', 'ai_qualified']);
    expect(eqCalls).toContainEqual(['priority', 'urgent']);
    expect(eqCalls).toContainEqual(['assigned_to', '22222222-2222-4222-8222-222222222222']);
  });

  it('parses tenant_dashboard_stats RPC payload and maps total, new_7d, and by_status', async () => {
    expect(
      parseTenantDashboardStatsPayload({
        total: 14,
        new_7d: 5,
        by_status: {
          new: 4,
          ai_qualified: 3,
          contacted: 2,
          converted: 5,
        },
      })
    ).toEqual({
      totalLeads: 14,
      newLeads7d: 5,
      statusCounts: {
        new: 4,
        ai_qualified: 3,
        contacted: 2,
        follow_up_due: 0,
        converted: 5,
        closed_lost: 0,
        unsubscribed: 0,
      },
    });

    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    mockCreateClient.mockResolvedValue({
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        return {
          data: {
            total: 9,
            new_7d: 3,
            by_status: { new: 2, contacted: 4, converted: 3 },
          },
          error: null,
        };
      },
      from() {
        const chain: Record<string, unknown> = {
          select() {
            return chain;
          },
          eq() {
            return chain;
          },
          is() {
            return chain;
          },
          filter() {
            return chain;
          },
          order() {
            return chain;
          },
          limit: async () => ({ data: [], error: null }),
          then(resolve: (val: unknown) => void) {
            resolve({ count: 1, data: [], error: null });
          },
        };
        return chain;
      },
    });

    const stats = await getDashboardStats('11111111-1111-4111-8111-111111111111');
    expect(rpcCalls).toEqual([
      {
        fn: 'tenant_dashboard_stats',
        args: { p_tenant_id: '11111111-1111-4111-8111-111111111111' },
      },
    ]);
    expect(stats.totalLeads).toBe(9);
    expect(stats.newLeads).toBe(2);
    expect(stats.newLeads7d).toBe(3);
    expect(stats.statusCounts.contacted).toBe(4);
    expect(stats.statusCounts.converted).toBe(3);
  });

  it('validates AI analysis edit payloads (summary, priority, suggested_reply, requires_review)', () => {
    const valid = updateLeadAiAnalysisSchema.safeParse({
      leadId: '11111111-1111-4111-8111-111111111111',
      analysisId: '22222222-2222-4222-8222-222222222222',
      summary: 'Confirmed buyer looking for a 10 marla residential plot.',
      priority: 'urgent',
      suggestedReply: 'Assalam-o-Alaikum, please share a convenient viewing time.',
      requiresReview: false,
    });
    expect(valid.success).toBe(true);

    expect(
      updateLeadAiAnalysisSchema.safeParse({
        leadId: '11111111-1111-4111-8111-111111111111',
        analysisId: '22222222-2222-4222-8222-222222222222',
        summary: 'x',
        priority: 'urgent',
        suggestedReply: null,
        requiresReview: true,
      }).success
    ).toBe(false);

    expect(
      updateLeadAiAnalysisSchema.safeParse({
        leadId: '11111111-1111-4111-8111-111111111111',
        analysisId: '22222222-2222-4222-8222-222222222222',
        summary: 'Valid summary text',
        priority: 'critical',
        suggestedReply: null,
        requiresReview: false,
      }).success
    ).toBe(false);
  });
});
