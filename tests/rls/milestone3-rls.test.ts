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

describe.skipIf(!hasLiveSupabase)(
  'Milestone 3 Live Schema: Notes/Email RLS, Stop-Automation Trigger & Erasure',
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

    const runSuffix = `m3-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const password = 'TestPassword#2026!';

    beforeAll(async () => {
      adminClient = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      anonClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const users = [
        { key: 'ownerA', email: `m3-ownera+${runSuffix}@test.local`, name: 'M3 Owner A' },
        { key: 'staffA', email: `m3-staffa+${runSuffix}@test.local`, name: 'M3 Staff A' },
        { key: 'ownerB', email: `m3-ownerb+${runSuffix}@test.local`, name: 'M3 Owner B' },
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

      ownerAClient = await createAuthedClient(`m3-ownera+${runSuffix}@test.local`, password);
      staffAClient = await createAuthedClient(`m3-staffa+${runSuffix}@test.local`, password);
      ownerBClient = await createAuthedClient(`m3-ownerb+${runSuffix}@test.local`, password);

      const { data: wsA, error: wsAErr } = await ownerAClient.rpc('create_tenant_with_owner', {
        p_name: `M3 Tenant A ${runSuffix}`,
        p_slug: `m3-a-${runSuffix}`.toLowerCase(),
        p_business_type: 'real_estate',
        p_timezone: 'Asia/Karachi',
      });
      if (wsAErr || !wsA) throw new Error(`create_tenant_with_owner A failed: ${wsAErr?.message}`);
      const { data: wsB, error: wsBErr } = await ownerBClient.rpc('create_tenant_with_owner', {
        p_name: `M3 Tenant B ${runSuffix}`,
        p_slug: `m3-b-${runSuffix}`.toLowerCase(),
        p_business_type: 'real_estate',
        p_timezone: 'Asia/Karachi',
      });
      if (wsBErr || !wsB) throw new Error(`create_tenant_with_owner B failed: ${wsBErr?.message}`);
      tenantAId = wsA as string;
      tenantBId = wsB as string;

      const { error: staffErr } = await adminClient.from('tenant_members').insert({
        tenant_id: tenantAId,
        user_id: staffAId,
        role: 'staff',
        status: 'active',
      });
      if (staffErr) throw new Error(`Seed staff failed: ${staffErr.message}`);

      const { data: leadRow, error: leadErr } = await adminClient
        .from('leads')
        .insert({
          tenant_id: tenantAId,
          name: 'M3 Buyer',
          email: `m3-buyer+${runSuffix}@example.pk`,
          phone: '+923001119999',
          inquiry: 'Looking for a corner plot in Bahria Town.',
          source: 'web_form',
        })
        .select('id')
        .single();
      if (leadErr || !leadRow) throw new Error(`Seed lead failed: ${leadErr?.message}`);
      leadAId = leadRow.id as string;
    });

    afterAll(async () => {
      if (!adminClient) return;
      if (tenantAId) await adminClient.from('tenants').delete().eq('id', tenantAId);
      if (tenantBId) await adminClient.from('tenants').delete().eq('id', tenantBId);
      for (const id of [ownerAId, staffAId, ownerBId]) {
        if (id) await adminClient.auth.admin.deleteUser(id);
      }
    });

    it('enforces RLS on lead_notes and keeps email_messages/email_events strictly read-only for clients', async () => {
      // Staff can insert own note on visible lead, cannot spoof another author_id
      const { data: staffNote, error: staffNoteErr } = await staffAClient
        .from('lead_notes')
        .insert({
          tenant_id: tenantAId,
          lead_id: leadAId,
          author_id: staffAId,
          body: 'Called and scheduled site visit.',
        })
        .select('id')
        .single();
      expect(staffNoteErr).toBeNull();
      expect(staffNote?.id).toBeTruthy();

      expect(
        (
          await staffAClient.from('lead_notes').insert({
            tenant_id: tenantAId,
            lead_id: leadAId,
            author_id: ownerAId,
            body: 'Spoofed author',
          })
        ).error
      ).not.toBeNull();

      // Cross-tenant & anon cannot read or mutate lead_notes
      expect(
        (await ownerBClient.from('lead_notes').select('*').eq('tenant_id', tenantAId)).data
      ).toEqual([]);
      expect((await anonClient.from('lead_notes').select('*')).data ?? []).toEqual([]);

      // Server writes an email_messages row; clients can SELECT only (never INSERT/UPDATE/DELETE)
      const { data: emailMsg, error: msgErr } = await adminClient
        .from('email_messages')
        .insert({
          tenant_id: tenantAId,
          lead_id: leadAId,
          kind: 'reply',
          to_email: `m3-buyer+${runSuffix}@example.pk`,
          from_email: 'noreply@example.com',
          subject: 'Site visit details',
          body_text: 'Thank you for your inquiry.',
          status: 'sent',
          idempotency_key: `m3-msg-${runSuffix}`,
          sent_by: 'automation',
        })
        .select('id')
        .single();
      expect(msgErr).toBeNull();

      expect(
        (await staffAClient.from('email_messages').select('id').eq('id', emailMsg!.id)).data
      ).toHaveLength(1);
      expect(
        (await ownerBClient.from('email_messages').select('id').eq('id', emailMsg!.id)).data
      ).toEqual([]);

      expect(
        (
          await ownerAClient.from('email_messages').insert({
            tenant_id: tenantAId,
            lead_id: leadAId,
            kind: 'reply',
            to_email: 'x@example.com',
            from_email: 'x@example.com',
            subject: 'Forged',
            body_text: 'Forged',
            idempotency_key: `forged-${runSuffix}`,
          })
        ).error
      ).not.toBeNull();

      expect(
        (
          await ownerAClient
            .from('email_messages')
            .update({ subject: 'Tampered' })
            .eq('id', emailMsg!.id)
            .select()
        ).data ?? []
      ).toEqual([]);
    });

    it('cancels pending automation_jobs and adds lowercase email to suppression_list on unsubscribe via trg_leads_stop_automation', async () => {
      const { data: pendingJob } = await adminClient
        .from('automation_jobs')
        .insert({
          tenant_id: tenantAId,
          lead_id: leadAId,
          event_type: 'followup',
          status: 'pending',
          run_after: new Date(Date.now() + 3600_000).toISOString(),
          idempotency_key: `m3-unsub-job-${runSuffix}`,
        })
        .select('id')
        .single();

      const { error: unsubErr } = await adminClient
        .from('leads')
        .update({ status: 'unsubscribed' })
        .eq('id', leadAId);
      expect(unsubErr).toBeNull();

      const { data: jobAfter } = await adminClient
        .from('automation_jobs')
        .select('status')
        .eq('id', pendingJob!.id)
        .single();
      expect(jobAfter?.status).toBe('cancelled');

      const { data: supRow } = await ownerAClient
        .from('suppression_list')
        .select('email, reason')
        .eq('tenant_id', tenantAId)
        .eq('email', `m3-buyer+${runSuffix}@example.pk`.toLowerCase())
        .single();
      expect(supRow?.reason).toBe('unsubscribed');
    });

    it('revokes erase_lead_personal_data from clients and redacts personal data cleanly via service_role', async () => {
      // Seed usage_monthly so we verify counters are preserved
      const periodStart = `${new Date().toISOString().slice(0, 7)}-01`;
      await adminClient.from('usage_monthly').upsert(
        {
          tenant_id: tenantAId,
          period_start: periodStart,
          leads_count: 1,
        },
        { onConflict: 'tenant_id,period_start' }
      );

      expect(
        (
          await ownerAClient.rpc('erase_lead_personal_data', {
            p_tenant_id: tenantAId,
            p_lead_id: leadAId,
          })
        ).error
      ).not.toBeNull();
      expect(
        (
          await anonClient.rpc('erase_lead_personal_data', {
            p_tenant_id: tenantAId,
            p_lead_id: leadAId,
          })
        ).error
      ).not.toBeNull();

      const { error: eraseErr } = await adminClient.rpc('erase_lead_personal_data', {
        p_tenant_id: tenantAId,
        p_lead_id: leadAId,
      });
      expect(eraseErr).toBeNull();

      const { data: leadAfter } = await adminClient
        .from('leads')
        .select('name, email, phone, inquiry')
        .eq('id', leadAId)
        .single();
      expect(leadAfter?.name).toBe('Erased');
      expect(leadAfter?.email).toBe(`erased+${leadAId}@invalid.local`);
      expect(leadAfter?.phone).toBeNull();
      expect(leadAfter?.inquiry).toBe('[erased]');

      const { data: notesAfter } = await adminClient
        .from('lead_notes')
        .select('id')
        .eq('lead_id', leadAId);
      expect(notesAfter).toEqual([]);

      const { data: usageAfter } = await adminClient
        .from('usage_monthly')
        .select('leads_count')
        .eq('tenant_id', tenantAId)
        .eq('period_start', periodStart)
        .single();
      expect(usageAfter?.leads_count).toBe(1);
    });
  }
);
