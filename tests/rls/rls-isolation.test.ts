import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

describe.skipIf(!hasLiveSupabase)('Milestone 1 RLS Cross-Tenant & RBAC Isolation', () => {
  let adminClient: SupabaseClient;
  let ownerAClient: SupabaseClient;
  let staffAClient: SupabaseClient;
  let ownerBClient: SupabaseClient;
  let outsiderClient: SupabaseClient;
  let anonClient: SupabaseClient;

  let ownerAId = '';
  let staffAId = '';
  let ownerBId = '';
  let outsiderId = '';

  let tenantAId = '';
  let tenantBId = '';
  let freePlanId = '';

  const runSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const password = 'TestPassword#2026!';

  beforeAll(async () => {
    adminClient = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    anonClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const usersToCreate = [
      { key: 'ownerA', email: `ownera+${runSuffix}@test.local`, name: 'Owner A' },
      { key: 'staffA', email: `staffa+${runSuffix}@test.local`, name: 'Staff A' },
      { key: 'ownerB', email: `ownerb+${runSuffix}@test.local`, name: 'Owner B' },
      { key: 'outsider', email: `outsider+${runSuffix}@test.local`, name: 'Outsider' },
    ];

    const createdIds: Record<string, string> = {};
    for (const u of usersToCreate) {
      const { data, error } = await adminClient.auth.admin.createUser({
        email: u.email,
        password,
        email_confirm: true,
        user_metadata: { display_name: u.name },
      });
      if (error || !data.user) {
        throw new Error(`Failed creating ${u.key}: ${error?.message}`);
      }
      createdIds[u.key] = data.user.id;
    }

    ownerAId = createdIds.ownerA;
    staffAId = createdIds.staffA;
    ownerBId = createdIds.ownerB;
    outsiderId = createdIds.outsider;

    ownerAClient = await createAuthedClient(`ownera+${runSuffix}@test.local`, password);
    staffAClient = await createAuthedClient(`staffa+${runSuffix}@test.local`, password);
    ownerBClient = await createAuthedClient(`ownerb+${runSuffix}@test.local`, password);
    outsiderClient = await createAuthedClient(`outsider+${runSuffix}@test.local`, password);

    const { data: wsA, error: errA } = await ownerAClient.rpc('create_tenant_with_owner', {
      p_name: `Tenant A ${runSuffix}`,
      p_slug: `tenant-a-${runSuffix}`.toLowerCase(),
      p_business_type: 'real_estate',
      p_timezone: 'Asia/Karachi',
    });
    if (errA || !wsA) throw new Error(`create_tenant_with_owner A failed: ${errA?.message}`);
    tenantAId = wsA as string;

    const { data: wsB, error: errB } = await ownerBClient.rpc('create_tenant_with_owner', {
      p_name: `Tenant B ${runSuffix}`,
      p_slug: `tenant-b-${runSuffix}`.toLowerCase(),
      p_business_type: 'real_estate',
      p_timezone: 'Asia/Karachi',
    });
    if (errB || !wsB) throw new Error(`create_tenant_with_owner B failed: ${errB?.message}`);
    tenantBId = wsB as string;

    // Seed staff member in Tenant A via service_role (Decision 3)
    const { error: staffErr } = await adminClient.from('tenant_members').insert({
      tenant_id: tenantAId,
      user_id: staffAId,
      role: 'staff',
      status: 'active',
    });
    if (staffErr) throw new Error(`Failed seeding staffA: ${staffErr.message}`);

    const { data: freePlan } = await adminClient
      .from('plans')
      .select('id')
      .eq('code', 'free')
      .single();
    freePlanId = freePlan!.id;
  });

  afterAll(async () => {
    if (!adminClient) return;
    if (tenantAId) await adminClient.from('tenants').delete().eq('id', tenantAId);
    if (tenantBId) await adminClient.from('tenants').delete().eq('id', tenantBId);
    for (const id of [ownerAId, staffAId, ownerBId, outsiderId]) {
      if (id) await adminClient.auth.admin.deleteUser(id);
    }
  });

  it('helper functions return accurate booleans without recursion (Correction C)', async () => {
    const aMember = await ownerAClient.rpc('is_tenant_member', { p_tenant_id: tenantAId });
    const aAdmin = await ownerAClient.rpc('is_tenant_admin', { p_tenant_id: tenantAId });
    const aCross = await ownerAClient.rpc('is_tenant_member', { p_tenant_id: tenantBId });
    const aPlatformAdmin = await ownerAClient.rpc('is_platform_admin');

    expect(aMember.data).toBe(true);
    expect(aAdmin.data).toBe(true);
    expect(aCross.data).toBe(false);
    expect(aPlatformAdmin.data).toBe(false);

    const staffMember = await staffAClient.rpc('is_tenant_member', { p_tenant_id: tenantAId });
    const staffAdmin = await staffAClient.rpc('is_tenant_admin', { p_tenant_id: tenantAId });
    expect(staffMember.data).toBe(true);
    expect(staffAdmin.data).toBe(false);
  });

  it('blocks self-join attack: outsider or Tenant B cannot insert themselves into Tenant A (Correction A)', async () => {
    const outsiderInsert = await outsiderClient.from('tenant_members').insert({
      tenant_id: tenantAId,
      user_id: outsiderId,
      role: 'owner',
      status: 'active',
    });
    expect(outsiderInsert.error).not.toBeNull();

    const ownerBInsert = await ownerBClient.from('tenant_members').insert({
      tenant_id: tenantAId,
      user_id: ownerBId,
      role: 'staff',
      status: 'active',
    });
    expect(ownerBInsert.error).not.toBeNull();

    // Also block moving an existing Tenant B membership into Tenant A via UPDATE
    const moveAttempt = await ownerBClient
      .from('tenant_members')
      .update({ tenant_id: tenantAId })
      .eq('tenant_id', tenantBId);
    expect(moveAttempt.error).not.toBeNull();
  });

  it('denies cross-tenant SELECT, INSERT, UPDATE, DELETE on tenants', async () => {
    const sel = await ownerAClient.from('tenants').select('*').eq('id', tenantBId);
    expect(sel.data).toEqual([]);

    const ins = await ownerAClient.from('tenants').insert({
      name: 'Direct Insert Blocked',
      slug: `blocked-${runSuffix}`,
      owner_user_id: ownerAId,
    });
    expect(ins.error).not.toBeNull();

    const upd = await ownerAClient
      .from('tenants')
      .update({ name: 'Hacked B' })
      .eq('id', tenantBId)
      .select();
    expect(upd.data ?? []).toEqual([]);

    const staffUpd = await staffAClient
      .from('tenants')
      .update({ name: 'Staff Cannot Rename' })
      .eq('id', tenantAId)
      .select();
    expect(staffUpd.data ?? []).toEqual([]);

    const del = await ownerAClient.from('tenants').delete().eq('id', tenantBId).select();
    expect(del.data ?? []).toEqual([]);
  });

  it('denies cross-tenant access on tenant_members and enforces owner-only changes', async () => {
    const sel = await ownerAClient.from('tenant_members').select('*').eq('tenant_id', tenantBId);
    expect(sel.data).toEqual([]);

    const upd = await ownerAClient
      .from('tenant_members')
      .update({ role: 'staff' })
      .eq('tenant_id', tenantBId)
      .select();
    expect(upd.data ?? []).toEqual([]);

    const del = await ownerAClient
      .from('tenant_members')
      .delete()
      .eq('tenant_id', tenantBId)
      .select();
    expect(del.data ?? []).toEqual([]);

    // Staff A cannot delete Owner A or update roles
    const staffDel = await staffAClient
      .from('tenant_members')
      .delete()
      .eq('user_id', ownerAId)
      .select();
    expect(staffDel.data ?? []).toEqual([]);
  });

  it('denies cross-tenant read and all client writes on subscriptions (Correction B)', async () => {
    const sel = await ownerAClient.from('subscriptions').select('*').eq('tenant_id', tenantBId);
    expect(sel.data).toEqual([]);

    const ins = await ownerAClient.from('subscriptions').insert({
      tenant_id: tenantAId,
      plan_id: freePlanId,
      provider: 'manual',
      status: 'active',
    });
    expect(ins.error).not.toBeNull();

    const upd = await ownerAClient
      .from('subscriptions')
      .update({ status: 'canceled' })
      .eq('tenant_id', tenantAId)
      .select();
    expect(upd.data ?? []).toEqual([]);

    const del = await ownerAClient
      .from('subscriptions')
      .delete()
      .eq('tenant_id', tenantAId)
      .select();
    expect(del.data ?? []).toEqual([]);
  });

  it('denies cross-tenant access on automation_settings and locks auto_send_enabled = false', async () => {
    const sel = await ownerAClient
      .from('automation_settings')
      .select('*')
      .eq('tenant_id', tenantBId);
    expect(sel.data).toEqual([]);

    const ins = await ownerAClient.from('automation_settings').insert({
      tenant_id: tenantBId,
      ai_enabled: false,
      auto_send_enabled: false,
    });
    expect(ins.error).not.toBeNull();

    const updCross = await ownerAClient
      .from('automation_settings')
      .update({ ai_enabled: false })
      .eq('tenant_id', tenantBId)
      .select();
    expect(updCross.data ?? []).toEqual([]);

    // Decision 6: auto_send_enabled cannot be set to true even by Tenant A owner
    const updAutoSend = await ownerAClient
      .from('automation_settings')
      .update({ auto_send_enabled: true })
      .eq('tenant_id', tenantAId);
    expect(updAutoSend.error).not.toBeNull();

    const del = await ownerAClient
      .from('automation_settings')
      .delete()
      .eq('tenant_id', tenantBId)
      .select();
    expect(del.data ?? []).toEqual([]);
  });

  it('denies cross-tenant access on lead_forms', async () => {
    const sel = await ownerAClient.from('lead_forms').select('*').eq('tenant_id', tenantBId);
    expect(sel.data).toEqual([]);

    const anonSel = await anonClient.from('lead_forms').select('*');
    expect(anonSel.data ?? []).toEqual([]);

    const ins = await ownerAClient.from('lead_forms').insert({
      tenant_id: tenantBId,
      name: `Hacked Form ${runSuffix}`,
    });
    expect(ins.error).not.toBeNull();

    const upd = await ownerAClient
      .from('lead_forms')
      .update({ active: false })
      .eq('tenant_id', tenantBId)
      .select();
    expect(upd.data ?? []).toEqual([]);

    const del = await ownerAClient
      .from('lead_forms')
      .delete()
      .eq('tenant_id', tenantBId)
      .select();
    expect(del.data ?? []).toEqual([]);
  });

  it('denies cross-tenant read and all client writes on audit_logs (Correction B)', async () => {
    const selB = await ownerAClient.from('audit_logs').select('*').eq('tenant_id', tenantBId);
    expect(selB.data).toEqual([]);

    const selStaff = await staffAClient.from('audit_logs').select('*').eq('tenant_id', tenantAId);
    expect(selStaff.data).toEqual([]);

    const ins = await ownerAClient.from('audit_logs').insert({
      actor_user_id: ownerAId,
      tenant_id: tenantAId,
      action: 'forged.event',
      target_type: 'tenant',
      target_id: tenantAId,
    });
    expect(ins.error).not.toBeNull();

    const upd = await ownerAClient
      .from('audit_logs')
      .update({ action: 'tampered' })
      .eq('tenant_id', tenantAId)
      .select();
    expect(upd.data ?? []).toEqual([]);

    const del = await ownerAClient
      .from('audit_logs')
      .delete()
      .eq('tenant_id', tenantAId)
      .select();
    expect(del.data ?? []).toEqual([]);
  });

  it('protects profiles, platform_admins, and plans from unauthorized access/writes', async () => {
    // profiles: Owner A cannot read Owner B's profile
    const profB = await ownerAClient.from('profiles').select('*').eq('id', ownerBId);
    expect(profB.data).toEqual([]);

    const profUpd = await ownerAClient
      .from('profiles')
      .update({ display_name: 'Tampered' })
      .eq('id', ownerBId)
      .select();
    expect(profUpd.data ?? []).toEqual([]);

    const profDel = await ownerAClient.from('profiles').delete().eq('id', ownerBId).select();
    expect(profDel.data ?? []).toEqual([]);

    // platform_admins: no client writes
    const adminIns = await ownerAClient.from('platform_admins').insert({ user_id: ownerAId });
    expect(adminIns.error).not.toBeNull();

    // plans: readable, zero client writes
    const planIns = await ownerAClient.from('plans').insert({
      code: 'free',
      name: 'Fake',
      limits_json: {},
    });
    expect(planIns.error).not.toBeNull();
    const planUpd = await ownerAClient
      .from('plans')
      .update({ price: 0 })
      .eq('code', 'pro')
      .select();
    expect(planUpd.data ?? []).toEqual([]);
    const planDel = await ownerAClient.from('plans').delete().eq('code', 'pro').select();
    expect(planDel.data ?? []).toEqual([]);
  });
});
