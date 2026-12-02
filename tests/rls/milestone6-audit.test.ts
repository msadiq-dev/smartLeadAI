import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readCanonicalPlanLimit } from '@/lib/plans/limits';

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
  'Milestone 6 Live Security Audit, Canonical Plan Limits & Cascade Deletion',
  () => {
    let adminClient: SupabaseClient;
    let ownerClient: SupabaseClient;
    let anonClient: SupabaseClient;
    let ownerId = '';
    let tenantId = '';
    let leadId = '';

    const runSuffix = `m6-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = 'TestPassword#2026!';

    beforeAll(async () => {
      adminClient = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      anonClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const { data: userRes, error: userErr } = await adminClient.auth.admin.createUser({
        email: `${runSuffix}-owner@example.test`,
        password,
        email_confirm: true,
        user_metadata: { display_name: 'M6 Owner' },
      });
      if (userErr || !userRes.user) {
        throw new Error(`Failed creating test owner: ${userErr?.message}`);
      }
      ownerId = userRes.user.id;
      ownerClient = await createAuthedClient(`${runSuffix}-owner@example.test`, password);

      const { data: createdTenantId, error: wsErr } = await ownerClient.rpc('create_tenant_with_owner', {
        p_name: `M6 Hardening Agency ${runSuffix}`,
        p_slug: `m6-${runSuffix}`.toLowerCase(),
        p_business_type: 'real_estate',
        p_timezone: 'Asia/Karachi',
      });
      if (wsErr || !createdTenantId) {
        throw new Error(`Failed creating test workspace: ${wsErr?.message}`);
      }
      tenantId = createdTenantId as string;
    });

    afterAll(async () => {
      if (!adminClient) return;
      if (tenantId) {
        await adminClient.from('tenants').delete().eq('id', tenantId);
      }
      if (ownerId) {
        await adminClient.auth.admin.deleteUser(ownerId);
      }
    });

    it('revokes server-only RPCs from anon and authenticated client roles', async () => {
      for (const rpcCheck of [
        () =>
          anonClient.rpc('consume_quota', {
            p_tenant_id: tenantId,
            p_metric: 'ai_calls',
            p_amount: 1,
          }),
        () =>
          ownerClient.rpc('consume_quota', {
            p_tenant_id: tenantId,
            p_metric: 'ai_calls',
            p_amount: 1,
          }),
        () => anonClient.rpc('claim_due_jobs', { p_event_type: 'followup', p_limit: 5 }),
        () => ownerClient.rpc('claim_due_jobs', { p_event_type: 'followup', p_limit: 5 }),
        () =>
          ownerClient.rpc('erase_lead_personal_data', {
            p_tenant_id: tenantId,
            p_lead_id: '00000000-0000-4000-8000-000000000000',
          }),
      ]) {
        const { error } = await rpcCheck();
        expect(error).not.toBeNull();
      }
    });

    it('ensures every seeded plan defines canonical leads_per_month & ai_calls_per_month in limits_json', async () => {
      const { data: plans, error } = await adminClient
        .from('plans')
        .select('code, limits_json');

      expect(error).toBeNull();
      expect(plans && plans.length).toBeGreaterThan(0);

      for (const plan of plans ?? []) {
        const limitsObj = plan.limits_json as Record<string, unknown>;
        expect(readCanonicalPlanLimit(limitsObj, 'leads_per_month')).toBeGreaterThan(0);
        expect(readCanonicalPlanLimit(limitsObj, 'ai_calls_per_month')).toBeGreaterThan(0);
        expect(limitsObj).not.toHaveProperty('monthly_leads');
        expect(limitsObj).not.toHaveProperty('monthly_ai_calls');
      }
    });

    it('cascades lead deletion cleanly across lead_notes and lead_ai_analyses', async () => {
      const { data: leadRow, error: leadErr } = await ownerClient
        .from('leads')
        .insert({
          tenant_id: tenantId,
          name: 'Cascade Test Lead',
          email: 'cascade@example.test',
          inquiry: 'Testing ON DELETE CASCADE cleanup.',
          source: 'manual',
          status: 'new',
        })
        .select('id')
        .single();

      expect(leadErr).toBeNull();
      leadId = leadRow!.id as string;

      const { error: noteErr } = await ownerClient.from('lead_notes').insert({
        tenant_id: tenantId,
        lead_id: leadId,
        author_id: ownerId,
        body: 'Created for cascade verification',
      });
      expect(noteErr).toBeNull();

      const { error: aiErr } = await adminClient.from('lead_ai_analyses').insert({
        tenant_id: tenantId,
        lead_id: leadId,
        summary: 'Summary',
        intent: 'property_inquiry',
        priority: 'medium',
        suggested_reply: 'Thank you for your inquiry.',
        confidence: 0.9,
        requires_review: false,
        model: 'e2e-mock-ai',
        prompt_version: 'v1',
      });
      expect(aiErr).toBeNull();

      const { error: delErr } = await ownerClient
        .from('leads')
        .delete()
        .eq('id', leadId)
        .eq('tenant_id', tenantId);
      expect(delErr).toBeNull();

      const [{ data: remainingNotes }, { data: remainingAi }] = await Promise.all([
        adminClient.from('lead_notes').select('id').eq('lead_id', leadId),
        adminClient.from('lead_ai_analyses').select('id').eq('lead_id', leadId),
      ]);

      expect(remainingNotes).toEqual([]);
      expect(remainingAi).toEqual([]);
    });
  }
);
