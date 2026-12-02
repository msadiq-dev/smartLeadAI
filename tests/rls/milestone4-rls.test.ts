import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AiProvider } from '@/lib/ai/schemas';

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
  'Milestone 4 AI, Business Knowledge RLS & Atomic Quota Concurrency Tests',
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
    let leadAId = '';
    let kbAId = '';
    let analysisAId = '';

    const runSuffix = `m4-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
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
        { key: 'ownerA', email: `m4-ownera+${runSuffix}@test.local`, name: 'M4 Owner A' },
        { key: 'staffA', email: `m4-staffa+${runSuffix}@test.local`, name: 'M4 Staff A' },
        { key: 'ownerB', email: `m4-ownerb+${runSuffix}@test.local`, name: 'M4 Owner B' },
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

      ownerAClient = await createAuthedClient(`m4-ownera+${runSuffix}@test.local`, password);
      staffAClient = await createAuthedClient(`m4-staffa+${runSuffix}@test.local`, password);
      ownerBClient = await createAuthedClient(`m4-ownerb+${runSuffix}@test.local`, password);

      const { data: wsA, error: wsAErr } = await ownerAClient.rpc('create_tenant_with_owner', {
        p_name: `M4 Tenant A ${runSuffix}`,
        p_slug: `m4-a-${runSuffix}`.toLowerCase(),
        p_business_type: 'real_estate',
        p_timezone: 'Asia/Karachi',
      });
      if (wsAErr || !wsA) throw new Error(`create_tenant_with_owner A failed: ${wsAErr?.message}`);
      const { data: wsB, error: wsBErr } = await ownerBClient.rpc('create_tenant_with_owner', {
        p_name: `M4 Tenant B ${runSuffix}`,
        p_slug: `m4-b-${runSuffix}`.toLowerCase(),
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

      const { data: leadA, error: leadErr } = await adminClient
        .from('leads')
        .insert({
          tenant_id: tenantAId,
          name: 'M4 Lead Alpha',
          email: `m4-alpha+${runSuffix}@example.pk`,
          phone: '+923001234567',
          inquiry: 'Looking for a 10 marla plot in DHA Lahore. What is your commission?',
          source: 'web_form',
          consent_text: 'Web form consent',
          consent_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (leadErr || !leadA) throw new Error(`Seed lead failed: ${leadErr?.message}`);
      leadAId = leadA.id as string;

      const { data: kbA, error: kbErr } = await ownerAClient
        .from('business_knowledge')
        .insert({
          tenant_id: tenantAId,
          category: 'policy',
          question: 'Resale commission rate',
          answer: 'Standard resale commission is 1%.',
          approved: true,
        })
        .select('id')
        .single();
      if (kbErr || !kbA) throw new Error(`Seed knowledge failed: ${kbErr?.message}`);
      kbAId = kbA.id as string;
    });

    afterAll(async () => {
      if (!adminClient) return;
      if (tenantAId) await adminClient.from('tenants').delete().eq('id', tenantAId);
      if (tenantBId) await adminClient.from('tenants').delete().eq('id', tenantBId);
      for (const id of [ownerAId, staffAId, ownerBId]) {
        if (id) await adminClient.auth.admin.deleteUser(id);
      }
    });

    it('enforces RLS on business_knowledge and lead_ai_analyses, blocks client writes to analyses, and protects tenant_id immutability', async () => {
      // Tenant B cannot read, insert, update, or delete Tenant A business_knowledge
      expect(
        (await ownerBClient.from('business_knowledge').select('*').eq('id', kbAId)).data
      ).toEqual([]);
      expect(
        (
          await ownerBClient.from('business_knowledge').insert({
            tenant_id: tenantAId,
            category: 'faq',
            question: 'Cross-tenant hack',
            answer: 'Should fail',
            approved: true,
          })
        ).error
      ).not.toBeNull();
      expect(
        (
          await ownerBClient
            .from('business_knowledge')
            .update({ answer: 'Tampered' })
            .eq('id', kbAId)
            .select()
        ).data ?? []
      ).toEqual([]);
      expect(
        (await ownerBClient.from('business_knowledge').delete().eq('id', kbAId).select()).data ??
          []
      ).toEqual([]);

      // Staff in Tenant A can SELECT knowledge, CANNOT INSERT, UPDATE, or DELETE knowledge
      expect(
        (await staffAClient.from('business_knowledge').select('id').eq('id', kbAId)).data
      ).toHaveLength(1);
      expect(
        (
          await staffAClient.from('business_knowledge').insert({
            tenant_id: tenantAId,
            category: 'faq',
            question: 'Staff insert',
            answer: 'Denied',
          })
        ).error
      ).not.toBeNull();
      expect(
        (
          await staffAClient
            .from('business_knowledge')
            .update({ approved: false })
            .eq('id', kbAId)
            .select()
        ).data ?? []
      ).toEqual([]);
      expect(
        (await staffAClient.from('business_knowledge').delete().eq('id', kbAId).select()).data ??
          []
      ).toEqual([]);

      // Owner cannot change tenant_id on business_knowledge
      expect(
        (
          await ownerAClient
            .from('business_knowledge')
            .update({ tenant_id: tenantBId })
            .eq('id', kbAId)
        ).error
      ).not.toBeNull();

      // Anon has zero access
      expect((await anonClient.from('business_knowledge').select('*')).data ?? []).toEqual([]);
      expect((await anonClient.from('lead_ai_analyses').select('*')).data ?? []).toEqual([]);

      // NO client (even owner A) can INSERT into lead_ai_analyses
      expect(
        (
          await ownerAClient.from('lead_ai_analyses').insert({
            tenant_id: tenantAId,
            lead_id: leadAId,
            summary: 'Forged summary',
            intent: 'property_inquiry',
            priority: 'high',
            suggested_reply: 'Forged reply',
            confidence: 0.99,
            model: 'forged',
            prompt_version: 'v2',
          })
        ).error
      ).not.toBeNull();

      // Run server-side qualification with mocked AiProvider -> persists analysis
      const { qualifyLeadWithAi } = await import('@/lib/ai/service');
      const mockProvider: AiProvider = {
        generateStructuredAnalysis: vi.fn().mockResolvedValue({
          rawText: JSON.stringify({
            summary: 'Client asks about commission on a 10 marla plot in DHA Lahore.',
            intent: 'property_inquiry',
            priority: 'high',
            confidence: 0.95,
            requires_human_review: false,
            missing_information: ['Preferred DHA phase'],
            detected_language: 'en',
            reply_language: 'en',
            suggested_reply:
              'Thank you for reaching out. Our standard resale commission is 1%. Which DHA phase are you considering?',
          }),
          inputTokens: 320,
          outputTokens: 64,
          latencyMs: 140,
          model: 'mock-gemini',
        }),
      };

      const aiRes = await qualifyLeadWithAi({
        tenantId: tenantAId,
        leadId: leadAId,
        triggerSource: 'manual',
        actorUserId: ownerAId,
        provider: mockProvider,
        modelOverride: 'mock-gemini',
        adminClient,
      });
      expect(aiRes.ok).toBe(true);
      expect(aiRes.analysisId).toBeTruthy();
      analysisAId = aiRes.analysisId!;

      // Tenant A owner & staff can SELECT analysis; Tenant B cannot
      expect(
        (await ownerAClient.from('lead_ai_analyses').select('id').eq('id', analysisAId)).data
      ).toHaveLength(1);
      expect(
        (await staffAClient.from('lead_ai_analyses').select('id').eq('id', analysisAId)).data
      ).toHaveLength(1);
      expect(
        (await ownerBClient.from('lead_ai_analyses').select('id').eq('id', analysisAId)).data
      ).toEqual([]);

      // Tenant A member CAN update reviewable fields (trigger stamps edited_by); cross-tenant UPDATE, client DELETE, and tenant_id change fail
      const { data: editedAnalysis, error: editErr } = await ownerAClient
        .from('lead_ai_analyses')
        .update({ suggested_reply: 'Approved reply', requires_review: false })
        .eq('id', analysisAId)
        .select('edited_by, requires_review')
        .single();
      expect(editErr).toBeNull();
      expect(editedAnalysis?.edited_by).toBe(ownerAId);
      expect(editedAnalysis?.requires_review).toBe(false);

      expect(
        (
          await ownerBClient
            .from('lead_ai_analyses')
            .update({ summary: 'Cross-tenant tamper' })
            .eq('id', analysisAId)
            .select()
        ).data ?? []
      ).toEqual([]);
      expect(
        (
          await ownerAClient
            .from('lead_ai_analyses')
            .update({ tenant_id: tenantBId })
            .eq('id', analysisAId)
        ).error
      ).not.toBeNull();
      expect(
        (await ownerAClient.from('lead_ai_analyses').delete().eq('id', analysisAId).select())
          .data ?? []
      ).toEqual([]);
    });

    it('revokes consume_quota from clients and prevents exceeding cap under concurrent reservations', async () => {
      // Clients & anon cannot execute consume_quota directly
      expect(
        (
          await ownerAClient.rpc('consume_quota', {
            p_tenant_id: tenantAId,
            p_metric: 'ai_calls',
            p_amount: 1,
          })
        ).error
      ).not.toBeNull();
      expect(
        (
          await anonClient.rpc('consume_quota', {
            p_tenant_id: tenantAId,
            p_metric: 'ai_calls',
            p_amount: 1,
          })
        ).error
      ).not.toBeNull();

      const { data: subRow } = await adminClient
        .from('subscriptions')
        .select('plans(limits_json)')
        .eq('tenant_id', tenantBId)
        .single();
      const joined = Array.isArray(subRow?.plans) ? subRow?.plans[0] : subRow?.plans;
      const aiCap = Number((joined as { limits_json?: { ai_calls_per_month?: number } } | null)?.limits_json?.ai_calls_per_month ?? 20);

      // Seed Tenant B usage_monthly to (aiCap - 1)
      const periodStart = `${new Date().toISOString().slice(0, 7)}-01`;
      await adminClient.from('usage_monthly').upsert(
        {
          tenant_id: tenantBId,
          period_start: periodStart,
          ai_calls: Math.max(0, aiCap - 1),
        },
        { onConflict: 'tenant_id,period_start' }
      );

      // Fire 2 concurrent consume_quota requests at (aiCap - 1) -> strictly 1 allowed, 1 denied
      const [r1, r2] = await Promise.all([
        adminClient.rpc('consume_quota', {
          p_tenant_id: tenantBId,
          p_metric: 'ai_calls',
          p_amount: 1,
        }),
        adminClient.rpc('consume_quota', {
          p_tenant_id: tenantBId,
          p_metric: 'ai_calls',
          p_amount: 1,
        }),
      ]);

      const row1 = Array.isArray(r1.data) ? r1.data[0] : r1.data;
      const row2 = Array.isArray(r2.data) ? r2.data[0] : r2.data;
      const allowedCount = [row1?.allowed, row2?.allowed].filter(Boolean).length;

      expect(allowedCount).toBe(1);

      const { data: finalUsage } = await adminClient
        .from('usage_monthly')
        .select('ai_calls')
        .eq('tenant_id', tenantBId)
        .eq('period_start', periodStart)
        .single();
      expect(finalUsage?.ai_calls).toBe(aiCap);
    });
  }
);
