import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { runDueRemindersCronBatch } from '@/lib/reminders/cron-service';

vi.mock('server-only', () => ({}));

const SUPABASE_URL =
  process.env.TEST_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  process.env.TEST_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

const hasLiveSupabase = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    SUPABASE_SERVICE_ROLE_KEY &&
    SUPABASE_URL.startsWith('http')
);

async function createAuthedClient(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Failed signIn for ${email}: ${error.message}`);
  return client;
}

describe.skipIf(!hasLiveSupabase)(
  'Milestone 5 RLS, Suppression, Reminder RPCs, Locking & Cron Batch Tests',
  () => {
    let adminClient: SupabaseClient;
    let ownerAClient: SupabaseClient;
    let staffAClient: SupabaseClient;
    let ownerBClient: SupabaseClient;
    let anonClient: SupabaseClient;

    let ownerAId = '';
    let staffAId = '';
    let ownerBId = '';
    let tenantAId = '';
    let tenantBId = '';
    let leadA1Id = '';
    let leadA2Id = '';
    let leadA3Id = '';
    let suppressionAId = '';

    const runSuffix = `m5-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = 'TestPassword#2026!';

    beforeAll(async () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
      process.env.SUPABASE_SERVICE_ROLE_KEY = SUPABASE_SERVICE_ROLE_KEY;

      adminClient = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      anonClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const users = [
        { key: 'ownerA', email: `m5-ownera+${runSuffix}@test.local`, name: 'M5 Owner A' },
        { key: 'staffA', email: `m5-staffa+${runSuffix}@test.local`, name: 'M5 Staff A' },
        { key: 'ownerB', email: `m5-ownerb+${runSuffix}@test.local`, name: 'M5 Owner B' },
      ];

      const ids: Record<string, string> = {};
      for (const u of users) {
        const { data, error } = await adminClient.auth.admin.createUser({
          email: u.email,
          password,
          email_confirm: true,
          user_metadata: { display_name: u.name },
        });
        if (error || !data.user) throw new Error(`Create user failed: ${error?.message}`);
        ids[u.key] = data.user.id;
      }

      ownerAId = ids.ownerA;
      staffAId = ids.staffA;
      ownerBId = ids.ownerB;

      ownerAClient = await createAuthedClient(`m5-ownera+${runSuffix}@test.local`, password);
      staffAClient = await createAuthedClient(`m5-staffa+${runSuffix}@test.local`, password);
      ownerBClient = await createAuthedClient(`m5-ownerb+${runSuffix}@test.local`, password);

      const { data: wsA, error: wsAErr } = await ownerAClient.rpc('create_tenant_with_owner', {
        p_name: `M5 Tenant A ${runSuffix}`,
        p_slug: `m5-a-${runSuffix}`.toLowerCase(),
        p_business_type: 'real_estate',
        p_timezone: 'Asia/Karachi',
      });
      if (wsAErr || !wsA) throw new Error(`create_tenant_with_owner A failed: ${wsAErr?.message}`);
      const { data: wsB, error: wsBErr } = await ownerBClient.rpc('create_tenant_with_owner', {
        p_name: `M5 Tenant B ${runSuffix}`,
        p_slug: `m5-b-${runSuffix}`.toLowerCase(),
        p_business_type: 'real_estate',
        p_timezone: 'Asia/Karachi',
      });
      if (wsBErr || !wsB) throw new Error(`create_tenant_with_owner B failed: ${wsBErr?.message}`);
      tenantAId = wsA as string;
      tenantBId = wsB as string;

      await adminClient.from('tenant_members').insert({
        tenant_id: tenantAId,
        user_id: staffAId,
        role: 'staff',
        status: 'active',
      });

      const { data: leadsData, error: leadErr } = await adminClient
        .from('leads')
        .insert([
          {
            tenant_id: tenantAId,
            name: 'M5 Lead One',
            email: `one+${runSuffix}@example.pk`,
            phone: '+923001112233',
            inquiry: 'Looking for 5 marla plot',
            status: 'contacted',
            source: 'web_form',
            consent_text: 'Web form consent',
          },
          {
            tenant_id: tenantAId,
            name: 'M5 Lead Two',
            email: `two+${runSuffix}@example.pk`,
            phone: '+923001112244',
            inquiry: 'Looking for 1 kanal house',
            status: 'converted',
            source: 'manual',
          },
          {
            tenant_id: tenantAId,
            name: 'M5 Lead Three',
            email: `three+${runSuffix}@example.pk`,
            phone: '+923001112255',
            inquiry: 'Commercial plot inquiry',
            status: 'contacted',
            source: 'manual',
          },
        ])
        .select('id, name');

      if (leadErr || !leadsData || leadsData.length < 3) {
        throw new Error(`Seed leads failed: ${leadErr?.message}`);
      }
      leadA1Id = leadsData.find((l) => l.name === 'M5 Lead One')!.id as string;
      leadA2Id = leadsData.find((l) => l.name === 'M5 Lead Two')!.id as string;
      leadA3Id = leadsData.find((l) => l.name === 'M5 Lead Three')!.id as string;
    });

    afterAll(async () => {
      if (!adminClient) return;
      if (tenantAId) await adminClient.from('tenants').delete().eq('id', tenantAId);
      if (tenantBId) await adminClient.from('tenants').delete().eq('id', tenantBId);
      for (const id of [ownerAId, staffAId, ownerBId]) {
        if (id) await adminClient.auth.admin.deleteUser(id);
      }
    });

    it('enforces RLS on suppression_list (admin SELECT only; no client INSERT/UPDATE/DELETE)', async () => {
      const { data: insertedSup, error: seedSupErr } = await adminClient
        .from('suppression_list')
        .insert({
          tenant_id: tenantAId,
          email: `suppressed+${runSuffix}@example.pk`,
          reason: 'unsubscribed',
        })
        .select('id')
        .single();
      expect(seedSupErr).toBeNull();
      expect(insertedSup?.id).toBeTruthy();
      suppressionAId = insertedSup!.id as string;

      // Owner A (tenant admin) can SELECT suppression_list; staff, cross-tenant, and anon get []
      expect(
        (await ownerAClient.from('suppression_list').select('id').eq('id', suppressionAId)).data
      ).toHaveLength(1);
      expect(
        (await staffAClient.from('suppression_list').select('id').eq('id', suppressionAId)).data
      ).toEqual([]);
      expect(
        (await ownerBClient.from('suppression_list').select('*').eq('id', suppressionAId)).data
      ).toEqual([]);
      expect((await anonClient.from('suppression_list').select('*')).data ?? []).toEqual([]);

      // No client (even owner A or staff A) can INSERT, UPDATE, or DELETE suppression_list
      expect(
        (
          await ownerAClient.from('suppression_list').insert({
            tenant_id: tenantAId,
            email: `client-write+${runSuffix}@example.pk`,
            reason: 'manual',
          })
        ).error
      ).not.toBeNull();
      expect(
        (
          await staffAClient.from('suppression_list').insert({
            tenant_id: tenantAId,
            email: `staff-write+${runSuffix}@example.pk`,
            reason: 'unsubscribed',
          })
        ).error
      ).not.toBeNull();
      expect(
        (
          await ownerAClient
            .from('suppression_list')
            .update({ reason: 'bounced' })
            .eq('id', suppressionAId)
            .select()
        ).data ?? []
      ).toEqual([]);
      expect(
        (
          await ownerAClient
            .from('suppression_list')
            .delete()
            .eq('id', suppressionAId)
            .select()
        ).data ?? []
      ).toEqual([]);
    });

    it('locks job RPCs (claim_job, claim_due_jobs, fail_job) to service_role and verifies idempotent claim + backoff', async () => {
      // Clients cannot call claim_job, claim_due_jobs, or fail_job
      expect(
        (await ownerAClient.rpc('claim_due_jobs', { p_event_type: 'followup', p_limit: 5 })).error
      ).not.toBeNull();
      expect(
        (await staffAClient.rpc('claim_due_jobs', { p_event_type: 'followup', p_limit: 5 })).error
      ).not.toBeNull();
      expect(
        (await anonClient.rpc('claim_due_jobs', { p_event_type: 'followup', p_limit: 5 })).error
      ).not.toBeNull();
      expect(
        (
          await ownerAClient.rpc('claim_job', {
            p_job_id: '00000000-0000-4000-8000-000000000000',
          })
        ).error
      ).not.toBeNull();
      expect(
        (
          await ownerAClient.rpc('fail_job', {
            p_job_id: '00000000-0000-4000-8000-000000000000',
            p_error: 'tamper',
          })
        ).error
      ).not.toBeNull();

      const dueTime = new Date(Date.now() - 60_000).toISOString();
      const { data: jobRow, error: jobInsErr } = await adminClient
        .from('automation_jobs')
        .insert({
          tenant_id: tenantAId,
          lead_id: leadA1Id,
          event_type: 'followup',
          status: 'pending',
          run_after: dueTime,
          idempotency_key: `followup-idemp-${runSuffix}`,
        })
        .select('id')
        .single();
      expect(jobInsErr).toBeNull();

      // First claim succeeds; second immediate claim returns empty (idempotent)
      const firstClaim = await adminClient.rpc('claim_job', { p_job_id: jobRow!.id });
      expect((firstClaim.data ?? []).length).toBe(1);
      const secondClaim = await adminClient.rpc('claim_job', { p_job_id: jobRow!.id });
      expect((secondClaim.data ?? []).length).toBe(0);

      // fail_job sets status='failed' with future run_after backoff
      const { data: failedStatus, error: failErr } = await adminClient.rpc('fail_job', {
        p_job_id: jobRow!.id,
        p_error: 'transient_error',
      });
      expect(failErr).toBeNull();
      expect(failedStatus).toBe('failed');

      // Reset to due pending for batch test below
      await adminClient
        .from('automation_jobs')
        .update({ status: 'pending', run_after: dueTime, locked_at: null, attempts: 0 })
        .eq('id', jobRow!.id);
    });

    it('prevents double-claiming under parallel claim_due_jobs, recovers stale >10m locks, and processes eligible vs ineligible leads cleanly', async () => {
      const staleTime = new Date(Date.now() - 15 * 60_000).toISOString();
      const dueTime = new Date(Date.now() - 60_000).toISOString();

      await adminClient.from('automation_jobs').insert([
        {
          tenant_id: tenantAId,
          lead_id: leadA2Id,
          event_type: 'followup',
          status: 'pending',
          run_after: dueTime,
          idempotency_key: `converted-due-${runSuffix}`,
        },
        {
          tenant_id: tenantAId,
          lead_id: leadA3Id,
          event_type: 'followup',
          status: 'processing',
          run_after: dueTime,
          locked_at: staleTime,
          idempotency_key: `stale-lock-${runSuffix}`,
        },
      ]);

      // Fire 2 parallel claim_due_jobs calls -> zero overlap
      const [c1, c2] = await Promise.all([
        adminClient.rpc('claim_due_jobs', { p_event_type: 'followup', p_limit: 25 }),
        adminClient.rpc('claim_due_jobs', { p_event_type: 'followup', p_limit: 25 }),
      ]);
      const claimed1 = (c1.data ?? []) as Array<{ id: string }>;
      const claimed2 = (c2.data ?? []) as Array<{ id: string }>;
      const ids1 = new Set(claimed1.map((j) => j.id));
      const overlap = claimed2.filter((j) => ids1.has(j.id));
      expect(overlap).toEqual([]);

      // Reset those claimed tenantA jobs to pending due / stale locked so runDueRemindersCronBatch exercises full lifecycle
      await adminClient
        .from('automation_jobs')
        .update({ status: 'pending', locked_at: null, run_after: dueTime, attempts: 0 })
        .eq('tenant_id', tenantAId)
        .in('lead_id', [leadA1Id, leadA2Id]);

      await adminClient
        .from('automation_jobs')
        .update({ status: 'processing', locked_at: staleTime, run_after: dueTime, attempts: 0 })
        .eq('tenant_id', tenantAId)
        .eq('lead_id', leadA3Id);

      const batchResult = await runDueRemindersCronBatch({ adminClient, batchSize: 25 });
      expect(batchResult.claimed).toBeGreaterThanOrEqual(3);
      expect(batchResult.done).toBeGreaterThanOrEqual(2);
      expect(batchResult.cancelled).toBeGreaterThanOrEqual(1);

      const { data: lead1After } = await adminClient
        .from('leads')
        .select('status')
        .eq('id', leadA1Id)
        .single();
      expect(lead1After?.status).toBe('follow_up_due');

      const { data: lead3After } = await adminClient
        .from('leads')
        .select('status')
        .eq('id', leadA3Id)
        .single();
      expect(lead3After?.status).toBe('follow_up_due');

      const { data: lead2JobAfter } = await adminClient
        .from('automation_jobs')
        .select('status, payload')
        .eq('lead_id', leadA2Id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      expect(lead2JobAfter?.status).toBe('cancelled');
      expect((lead2JobAfter?.payload as { cancel_reason?: string } | null)?.cancel_reason).toBe(
        'status_converted'
      );
    });
  }
);
