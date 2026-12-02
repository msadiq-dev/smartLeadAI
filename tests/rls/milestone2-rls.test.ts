import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

describe.skipIf(!hasLiveSupabase)('Milestone 2 RLS, Immutability, Role & Intake Tests', () => {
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
  let leadAId = '';
  let leadBId = '';
  let eventAId = '';
  let jobAId = '';

  const runSuffix = `m2-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const password = 'TestPassword#2026!';

  beforeAll(async () => {
    adminClient = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    anonClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const users = [
      { key: 'ownerA', email: `ownera+${runSuffix}@test.local`, name: 'M2 Owner A' },
      { key: 'staffA', email: `staffa+${runSuffix}@test.local`, name: 'M2 Staff A' },
      { key: 'ownerB', email: `ownerb+${runSuffix}@test.local`, name: 'M2 Owner B' },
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

    ownerAClient = await createAuthedClient(`ownera+${runSuffix}@test.local`, password);
    staffAClient = await createAuthedClient(`staffa+${runSuffix}@test.local`, password);
    ownerBClient = await createAuthedClient(`ownerb+${runSuffix}@test.local`, password);

    const { data: wsA, error: wsAErr } = await ownerAClient.rpc('create_tenant_with_owner', {
      p_name: `M2 Tenant A ${runSuffix}`,
      p_slug: `m2-a-${runSuffix}`.toLowerCase(),
      p_business_type: 'real_estate',
      p_timezone: 'Asia/Karachi',
    });
    if (wsAErr || !wsA) throw new Error(`create_tenant_with_owner A failed: ${wsAErr?.message}`);
    const { data: wsB, error: wsBErr } = await ownerBClient.rpc('create_tenant_with_owner', {
      p_name: `M2 Tenant B ${runSuffix}`,
      p_slug: `m2-b-${runSuffix}`.toLowerCase(),
      p_business_type: 'real_estate',
      p_timezone: 'Asia/Karachi',
    });
    if (wsBErr || !wsB) throw new Error(`create_tenant_with_owner B failed: ${wsBErr?.message}`);
    tenantAId = wsA as string;
    tenantBId = wsB as string;

    // Seed staff in Tenant A
    const { error: staffErr } = await adminClient.from('tenant_members').insert({
      tenant_id: tenantAId,
      user_id: staffAId,
      role: 'staff',
      status: 'active',
    });
    if (staffErr) throw new Error(`Seed staff failed: ${staffErr.message}`);

    // Seed a lead in Tenant A and Tenant B
    const { data: la, error: laErr } = await adminClient
      .from('leads')
      .insert({
        tenant_id: tenantAId,
        name: 'Lead Alpha',
        email: 'alpha@example.pk',
        phone: '+923001112233',
        inquiry: 'Need 1 kanal plot in DHA',
        source: 'web_form',
        consent_text: 'Web form consent',
        consent_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (laErr || !la) throw new Error(`Seed leadA failed: ${laErr?.message}`);
    leadAId = la.id;

    const { data: lb, error: lbErr } = await adminClient
      .from('leads')
      .insert({
        tenant_id: tenantBId,
        name: 'Lead Beta',
        email: 'beta@example.pk',
        inquiry: 'Need apartment in Clifton',
        source: 'manual',
      })
      .select('id')
      .single();
    if (lbErr || !lb) throw new Error(`Seed leadB failed: ${lbErr?.message}`);
    leadBId = lb.id;

    const { data: noteA } = await adminClient
      .from('lead_notes')
      .insert({
        tenant_id: tenantAId,
        lead_id: leadAId,
        author_id: ownerAId,
        body: 'Initial note',
      })
      .select('id')
      .single();
    eventAId = noteA!.id;

    const { data: jA } = await adminClient
      .from('automation_jobs')
      .insert({
        tenant_id: tenantAId,
        lead_id: leadAId,
        event_type: 'followup',
        run_after: new Date(Date.now() + 3600_000).toISOString(),
        idempotency_key: `test-job-${runSuffix}`,
      })
      .select('id')
      .single();
    jobAId = jA!.id;
  });

  afterAll(async () => {
    if (!adminClient) return;
    if (tenantAId) await adminClient.from('tenants').delete().eq('id', tenantAId);
    if (tenantBId) await adminClient.from('tenants').delete().eq('id', tenantBId);
    for (const id of [ownerAId, staffAId, ownerBId]) {
      if (id) await adminClient.auth.admin.deleteUser(id);
    }
  });

  it('denies cross-tenant SELECT, INSERT, UPDATE, DELETE on leads, lead_notes, automation_jobs, lead_forms', async () => {
    // Tenant B vs Tenant A leads
    expect((await ownerBClient.from('leads').select('*').eq('id', leadAId)).data).toEqual([]);
    expect(
      (
        await ownerBClient.from('leads').insert({
          tenant_id: tenantAId,
          name: 'Injected',
          email: 'x@example.com',
          inquiry: 'cross-tenant insert',
          source: 'manual',
        })
      ).error
    ).not.toBeNull();
    expect(
      (
        await ownerBClient
          .from('leads')
          .update({ name: 'Tampered' })
          .eq('id', leadAId)
          .select()
      ).data ?? []
    ).toEqual([]);
    expect(
      (await ownerBClient.from('leads').delete().eq('id', leadAId).select()).data ?? []
    ).toEqual([]);

    // Tenant B vs Tenant A lead_notes
    expect(
      (await ownerBClient.from('lead_notes').select('*').eq('tenant_id', tenantAId)).data
    ).toEqual([]);
    expect(
      (
        await ownerBClient.from('lead_notes').insert({
          tenant_id: tenantAId,
          lead_id: leadAId,
          author_id: ownerBId,
          body: 'cross-tenant note',
        })
      ).error
    ).not.toBeNull();

    // Tenant B vs Tenant A automation_jobs
    expect(
      (await ownerBClient.from('automation_jobs').select('*').eq('id', jobAId)).data
    ).toEqual([]);
    expect(
      (
        await ownerBClient.from('automation_jobs').insert({
          tenant_id: tenantAId,
          lead_id: leadAId,
          event_type: 'followup',
          run_after: new Date().toISOString(),
          idempotency_key: `hack-${runSuffix}`,
        })
      ).error
    ).not.toBeNull();
    expect(
      (
        await ownerBClient
          .from('automation_jobs')
          .update({ status: 'cancelled' })
          .eq('id', jobAId)
          .select()
      ).data ?? []
    ).toEqual([]);
    expect(
      (await ownerBClient.from('automation_jobs').delete().eq('id', jobAId).select()).data ?? []
    ).toEqual([]);

    // Tenant B vs Tenant A lead_forms
    expect(
      (await ownerBClient.from('lead_forms').select('*').eq('tenant_id', tenantAId)).data
    ).toEqual([]);
  });

  it('prevents changing tenant_id on UPDATE (immutability trigger + WITH CHECK)', async () => {
    const moveLead = await ownerAClient
      .from('leads')
      .update({ tenant_id: tenantBId })
      .eq('id', leadAId);
    expect(moveLead.error).not.toBeNull();

    const moveForm = await ownerAClient
      .from('lead_forms')
      .update({ tenant_id: tenantBId })
      .eq('tenant_id', tenantAId);
    expect(moveForm.error).not.toBeNull();
  });

  it('allows staff to view and update Tenant A leads, but denies staff hard-delete', async () => {
    const staffRead = await staffAClient.from('leads').select('id').eq('tenant_id', tenantAId);
    expect(staffRead.data?.some((r) => r.id === leadAId)).toBe(true);

    const staffUpdate = await staffAClient
      .from('leads')
      .update({ status: 'contacted' })
      .eq('id', leadAId)
      .select('status')
      .single();
    expect(staffUpdate.data?.status).toBe('contacted');

    // Staff cannot hard-delete
    const staffDelete = await staffAClient
      .from('leads')
      .delete()
      .eq('id', leadAId)
      .select();
    expect(staffDelete.data ?? []).toEqual([]);

    // Confirm lead A still exists
    const stillThere = await ownerAClient.from('leads').select('id').eq('id', leadAId).single();
    expect(stillThere.data?.id).toBe(leadAId);
  });

  it('enforces author ownership on lead_notes and keeps automation_logs read-only', async () => {
    const staffUpdOther = await staffAClient
      .from('lead_notes')
      .update({ body: 'rewritten' })
      .eq('id', eventAId)
      .select();
    expect(staffUpdOther.data ?? []).toEqual([]);

    const staffDelOther = await staffAClient
      .from('lead_notes')
      .delete()
      .eq('id', eventAId)
      .select();
    expect(staffDelOther.data ?? []).toEqual([]);

    const { data: logRow } = await adminClient
      .from('automation_logs')
      .insert({
        tenant_id: tenantAId,
        lead_id: leadAId,
        workflow: 'test',
        action: 'lead.created',
        status: 'success',
      })
      .select('id')
      .single();

    expect(
      (
        await ownerAClient
          .from('automation_logs')
          .update({ action: 'tampered' })
          .eq('id', logRow!.id)
          .select()
      ).data ?? []
    ).toEqual([]);
    expect(
      (await ownerAClient.from('automation_logs').delete().eq('id', logRow!.id).select()).data ?? []
    ).toEqual([]);
  });

  it('denies anon access to leads and denies client access to request_rate_limits, usage_monthly writes, and system RPCs', async () => {
    expect((await anonClient.from('leads').select('*')).data ?? []).toEqual([]);
    expect(
      (
        await anonClient.from('leads').insert({
          tenant_id: tenantAId,
          name: 'Anon Hack',
          email: 'anon@example.com',
          inquiry: 'hack',
          source: 'web_form',
        })
      ).error
    ).not.toBeNull();

    // request_rate_limits blocked for authenticated & anon; usage_monthly blocked for anon & cross-tenant & client writes
    expect((await ownerAClient.from('request_rate_limits').select('*')).data ?? []).toEqual([]);
    expect((await anonClient.from('usage_monthly').select('*')).data ?? []).toEqual([]);
    expect(
      (await ownerAClient.from('usage_monthly').select('*').eq('tenant_id', tenantBId)).data ?? []
    ).toEqual([]);
    expect(
      (
        await ownerAClient.from('usage_monthly').insert({
          tenant_id: tenantAId,
          period_start: new Date().toISOString().slice(0, 7) + '-01',
          leads_count: 0,
        })
      ).error
    ).not.toBeNull();

    // System RPCs revoked from authenticated & anon
    const rpcRateAuth = await ownerAClient.rpc('hit_rate_limit', {
      p_key: 'client-attempt',
      p_window_seconds: 60,
      p_max: 5,
    });
    expect(rpcRateAuth.error).not.toBeNull();

    const rpcUsageAuth = await ownerAClient.rpc('consume_quota', {
      p_tenant_id: tenantAId,
      p_metric: 'leads',
      p_amount: 99,
    });
    expect(rpcUsageAuth.error).not.toBeNull();

    const rpcRateAnon = await anonClient.rpc('hit_rate_limit', {
      p_key: 'anon-attempt',
      p_window_seconds: 60,
      p_max: 5,
    });
    expect(rpcRateAnon.error).not.toBeNull();
  });

  it('flags duplicate leads instead of merging and increments usage_monthly via processLeadIntake', async () => {
    // Configure env for adminClient inside processLeadIntake during live test
    process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
    process.env.SUPABASE_SERVICE_ROLE_KEY = SUPABASE_SERVICE_ROLE_KEY;

    const { processLeadIntake } = await import('@/lib/leads/intake');

    const first = await processLeadIntake({
      tenantId: tenantBId,
      name: 'Duplicate Test First',
      email: `dup+${runSuffix}@example.pk`,
      phone: '0300-7778899',
      inquiry: 'First inquiry for Bahria plot',
      source: 'web_form',
      consentText: 'Web form checkbox consent',
    });
    expect(first.possibleDuplicate).toBe(false);
    expect(first.normalizedPhone).toBe('+923007778899');

    const second = await processLeadIntake({
      tenantId: tenantBId,
      name: 'Duplicate Test Second',
      email: `dup+${runSuffix}@example.pk`,
      phone: '+92 300 7778899',
      inquiry: 'Follow-up inquiry with same phone/email',
      source: 'web_form',
      consentText: 'Web form checkbox consent',
    });
    expect(second.possibleDuplicate).toBe(true);
    expect(second.leadId).not.toBe(first.leadId);

    // Check usage_monthly incremented to 2 for tenantB
    const periodStart = new Date().toISOString().slice(0, 7) + '-01';
    const { data: usage } = await adminClient
      .from('usage_monthly')
      .select('leads_count')
      .eq('tenant_id', tenantBId)
      .eq('period_start', periodStart)
      .single();
    expect(usage?.leads_count).toBe(2);

    // Unused variable guard
    expect(leadBId).toBeTruthy();
  });
});
