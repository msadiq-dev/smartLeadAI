import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

interface JobState {
  id: string;
  tenant_id: string;
  lead_id: string | null;
  status: 'pending' | 'processing' | 'succeeded' | 'failed' | 'cancelled' | 'dead_letter';
  attempts: number;
  locked_at: string | null;
  payload: Record<string, unknown>;
}

function createStatefulJobStore(
  initialJobs: JobState[],
  tenantStatuses: Record<string, string> = {}
) {
  const jobs = new Map<string, JobState>(initialJobs.map((j) => [j.id, { ...j }]));
  let updateWrites = 0;

  const adminClient = {
    from(table: string) {
      if (table === 'tenants') {
        const filters: Record<string, unknown> = {};
        const tenantChain = {
          select() {
            return tenantChain;
          },
          eq(col: string, val: unknown) {
            filters[col] = val;
            return tenantChain;
          },
          async maybeSingle() {
            const id = String(filters.id ?? '');
            const status = tenantStatuses[id] ?? 'active';
            if (status === 'missing') {
              return { data: null, error: null };
            }
            return { data: { status }, error: null };
          },
        };
        return tenantChain;
      }

      if (table !== 'automation_jobs') {
        throw new Error(`Unexpected table: ${table}`);
      }

      const filters: Record<string, unknown> = {};
      let pendingUpdate: Partial<JobState> | null = null;

      const chain = {
        select() {
          return chain;
        },
        update(patch: Partial<JobState>) {
          pendingUpdate = patch;
          return chain;
        },
        eq(col: string, val: unknown) {
          filters[col] = val;
          return chain;
        },
        async maybeSingle() {
          const id = String(filters.id ?? '');
          const current = jobs.get(id);
          if (!current) {
            return { data: null, error: null };
          }
          if (filters.tenant_id !== undefined && current.tenant_id !== filters.tenant_id) {
            return { data: null, error: null };
          }
          if (filters.status !== undefined && current.status !== filters.status) {
            return { data: null, error: null };
          }

          if (pendingUpdate) {
            updateWrites += 1;
            const next: JobState = { ...current, ...pendingUpdate };
            jobs.set(id, next);
            return { data: { ...next }, error: null };
          }

          return { data: { ...current }, error: null };
        },
      };

      return chain;
    },
  };

  return {
    adminClient,
    getJob: (id: string) => jobs.get(id),
    getUpdateWrites: () => updateWrites,
  };
}

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_TENANT_ID = '99999999-9999-4999-8999-999999999999';
const JOB_PENDING_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const JOB_DONE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const JOB_PROCESSING_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const JOB_MISSING_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CRON_SECRET = 'internal-worker-cron-secret-value';

let currentMockAdmin: unknown = null;

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => currentMockAdmin,
}));

import { POST as claimRoutePost } from '@/app/api/internal/reminders/claim/route';
import { POST as completeRoutePost } from '@/app/api/internal/reminders/complete/route';
import {
  handleInternalClaimReminder,
  handleInternalCompleteReminder,
} from '@/lib/reminders/internal-handler';

afterEach(() => {
  vi.unstubAllEnvs();
  currentMockAdmin = null;
});

describe('/api/internal/reminders/* HTTP route handlers', () => {
  it('returns 401 without bearer token, with malformed header, with wrong secret, or when CRON_SECRET is unset', async () => {
    const store = createStatefulJobStore([]);
    currentMockAdmin = store.adminClient;
    vi.stubEnv('CRON_SECRET', CRON_SECRET);

    const noAuthClaim = await claimRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/claim', {
        method: 'POST',
        body: JSON.stringify({ jobId: JOB_PENDING_ID }),
      })
    );
    expect(noAuthClaim.status).toBe(401);
    expect(noAuthClaim.headers.get('cache-control')).toBe('no-store');
    expect(await noAuthClaim.json()).toEqual({ ok: false, error: 'Unauthorized' });

    const wrongTokenComplete = await completeRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/complete', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-secret-token' },
        body: JSON.stringify({ jobId: JOB_PENDING_ID }),
      })
    );
    expect(wrongTokenComplete.status).toBe(401);

    const basicSchemeClaim = await claimRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/claim', {
        method: 'POST',
        headers: { Authorization: `Basic ${CRON_SECRET}` },
        body: JSON.stringify({ jobId: JOB_PENDING_ID }),
      })
    );
    expect(basicSchemeClaim.status).toBe(401);

    // Unconfigured CRON_SECRET fails closed with 401
    vi.stubEnv('CRON_SECRET', '');
    const unconfiguredClaim = await claimRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${CRON_SECRET}` },
        body: JSON.stringify({ jobId: JOB_PENDING_ID }),
      })
    );
    expect(unconfiguredClaim.status).toBe(401);
  });

  it('returns 200 { ok: false, reason: "not_claimable" } when job does not exist, already processing/done, or wrong tenantId', async () => {
    const store = createStatefulJobStore([
      {
        id: JOB_PROCESSING_ID,
        tenant_id: TENANT_ID,
        lead_id: '22222222-2222-4222-8222-222222222222',
        status: 'processing',
        attempts: 1,
        locked_at: '2026-11-26T00:00:00.000Z',
        payload: {},
      },
      {
        id: JOB_DONE_ID,
        tenant_id: TENANT_ID,
        lead_id: '22222222-2222-4222-8222-222222222222',
        status: 'succeeded',
        attempts: 1,
        locked_at: null,
        payload: {},
      },
      {
        id: JOB_PENDING_ID,
        tenant_id: TENANT_ID,
        lead_id: '22222222-2222-4222-8222-222222222222',
        status: 'pending',
        attempts: 0,
        locked_at: null,
        payload: {},
      },
    ]);
    currentMockAdmin = store.adminClient;
    vi.stubEnv('CRON_SECRET', CRON_SECRET);

    const authHeaders = {
      Authorization: `Bearer ${CRON_SECRET}`,
      'Content-Type': 'application/json',
    };

    for (const payload of [
      { jobId: JOB_MISSING_ID },
      { jobId: JOB_PROCESSING_ID },
      { jobId: JOB_DONE_ID },
      { jobId: JOB_PENDING_ID, tenantId: OTHER_TENANT_ID },
    ]) {
      const res = await claimRoutePost(
        new NextRequest('http://localhost:3000/api/internal/reminders/claim', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(payload),
        })
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: false, reason: 'not_claimable' });
    }
    expect(store.getUpdateWrites()).toBe(0);
  });

  it('claims pending job atomically and handles idempotent completion across repeated calls', async () => {
    const store = createStatefulJobStore([
      {
        id: JOB_PENDING_ID,
        tenant_id: TENANT_ID,
        lead_id: '22222222-2222-4222-8222-222222222222',
        status: 'pending',
        attempts: 0,
        locked_at: null,
        payload: {},
      },
    ]);
    currentMockAdmin = store.adminClient;
    vi.stubEnv('CRON_SECRET', CRON_SECRET);

    const authHeaders = {
      Authorization: `Bearer ${CRON_SECRET}`,
      'Content-Type': 'application/json',
    };

    // 1. Completing before claim returns 200 { ok: false, reason: 'not_claimable' }
    const prematureComplete = await completeRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/complete', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jobId: JOB_PENDING_ID, tenantId: TENANT_ID, outcome: 'succeeded' }),
      })
    );
    expect(prematureComplete.status).toBe(200);
    expect(await prematureComplete.json()).toEqual({ ok: false, reason: 'not_claimable' });

    // 2. Claim transitions pending -> processing (attempts: 1)
    const claimRes = await claimRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/claim', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jobId: JOB_PENDING_ID, tenantId: TENANT_ID }),
      })
    );
    expect(claimRes.status).toBe(200);
    expect(claimRes.headers.get('cache-control')).toBe('no-store');
    expect(await claimRes.json()).toEqual({
      ok: true,
      job: {
        id: JOB_PENDING_ID,
        tenantId: TENANT_ID,
        leadId: '22222222-2222-4222-8222-222222222222',
        status: 'processing',
        attempts: 1,
      },
    });

    // Second claim attempt sees status !== 'pending' -> { ok: false, reason: 'not_claimable' }
    const duplicateClaimRes = await claimRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/claim', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jobId: JOB_PENDING_ID, tenantId: TENANT_ID }),
      })
    );
    expect(duplicateClaimRes.status).toBe(200);
    expect(await duplicateClaimRes.json()).toEqual({ ok: false, reason: 'not_claimable' });

    // 3. First complete call marks job succeeded with idempotent: false
    const complete1 = await completeRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/complete', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jobId: JOB_PENDING_ID, tenantId: TENANT_ID, outcome: 'succeeded' }),
      })
    );
    expect(complete1.status).toBe(200);
    expect(await complete1.json()).toEqual({
      ok: true,
      idempotent: false,
      jobId: JOB_PENDING_ID,
      status: 'succeeded',
    });
    expect(store.getUpdateWrites()).toBe(2); // 1 claim + 1 complete

    // 4. Repeat complete calls return 200 idempotent: true without modifying database again
    const complete2 = await completeRoutePost(
      new NextRequest('http://localhost:3000/api/internal/reminders/complete', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jobId: JOB_PENDING_ID, tenantId: TENANT_ID, outcome: 'succeeded' }),
      })
    );
    expect(complete2.status).toBe(200);
    expect(await complete2.json()).toEqual({
      ok: true,
      idempotent: true,
      jobId: JOB_PENDING_ID,
      status: 'succeeded',
    });
    expect(store.getUpdateWrites()).toBe(2);
  });

  it('validates payloads strictly with Zod and supports cancelled outcome idempotency via handler', async () => {
    const store = createStatefulJobStore([
      {
        id: JOB_PENDING_ID,
        tenant_id: TENANT_ID,
        lead_id: null,
        status: 'pending',
        attempts: 0,
        locked_at: null,
        payload: {},
      },
    ]);

    const deps = {
      getCronSecret: () => CRON_SECRET,
      adminClient: store.adminClient as never,
      now: () => new Date('2026-11-26T01:00:00.000Z'),
    };

    const invalidUuid = await handleInternalClaimReminder(
      {
        authorizationHeader: `Bearer ${CRON_SECRET}`,
        rawBody: { jobId: 'not-a-uuid' },
      },
      deps
    );
    expect(invalidUuid.status).toBe(400);

    await handleInternalClaimReminder(
      {
        authorizationHeader: `Bearer ${CRON_SECRET}`,
        rawBody: { jobId: JOB_PENDING_ID },
      },
      deps
    );

    const cancel1 = await handleInternalCompleteReminder(
      {
        authorizationHeader: `Bearer ${CRON_SECRET}`,
        rawBody: {
          jobId: JOB_PENDING_ID,
          outcome: 'cancelled',
          cancelReason: 'email_suppressed',
        },
      },
      deps
    );
    expect(cancel1).toEqual({
      status: 200,
      body: {
        ok: true,
        idempotent: false,
        jobId: JOB_PENDING_ID,
        status: 'cancelled',
      },
    });
    expect(store.getJob(JOB_PENDING_ID)?.payload?.cancel_reason).toBe('email_suppressed');

    const cancel2 = await handleInternalCompleteReminder(
      {
        authorizationHeader: `Bearer ${CRON_SECRET}`,
        rawBody: {
          jobId: JOB_PENDING_ID,
          outcome: 'cancelled',
          cancelReason: 'email_suppressed',
        },
      },
      deps
    );
    expect(cancel2).toEqual({
      status: 200,
      body: {
        ok: true,
        idempotent: true,
        jobId: JOB_PENDING_ID,
        status: 'cancelled',
      },
    });
  });

  it('refuses claiming or completing jobs when tenant status is suspended (C2)', async () => {
    const store = createStatefulJobStore(
      [
        {
          id: JOB_PENDING_ID,
          tenant_id: TENANT_ID,
          lead_id: null,
          status: 'pending',
          attempts: 0,
          locked_at: null,
          payload: {},
        },
        {
          id: JOB_PROCESSING_ID,
          tenant_id: TENANT_ID,
          lead_id: null,
          status: 'processing',
          attempts: 1,
          locked_at: '2026-11-26T00:00:00.000Z',
          payload: {},
        },
      ],
      { [TENANT_ID]: 'suspended' }
    );

    const deps = {
      getCronSecret: () => CRON_SECRET,
      adminClient: store.adminClient as never,
      now: () => new Date('2026-11-26T01:00:00.000Z'),
    };

    const claimSuspended = await handleInternalClaimReminder(
      {
        authorizationHeader: `Bearer ${CRON_SECRET}`,
        rawBody: { jobId: JOB_PENDING_ID, tenantId: TENANT_ID },
      },
      deps
    );
    expect(claimSuspended).toEqual({
      status: 200,
      body: { ok: false, reason: 'tenant_inactive' },
    });

    const completeSuspended = await handleInternalCompleteReminder(
      {
        authorizationHeader: `Bearer ${CRON_SECRET}`,
        rawBody: { jobId: JOB_PROCESSING_ID, tenantId: TENANT_ID, outcome: 'succeeded' },
      },
      deps
    );
    expect(completeSuspended).toEqual({
      status: 200,
      body: { ok: false, reason: 'tenant_inactive' },
    });
    expect(store.getUpdateWrites()).toBe(0);
  });
});
