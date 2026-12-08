import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../lib/database.types';

const TEST_SUPABASE_URL = process.env.TEST_SUPABASE_URL?.trim() ?? '';
const TEST_SUPABASE_ANON_KEY = process.env.TEST_SUPABASE_ANON_KEY?.trim() ?? '';
const TEST_SERVICE_ROLE_KEY =
  (process.env.TEST_SERVICE_ROLE_KEY ?? process.env.TEST_SUPABASE_SERVICE_ROLE_KEY)?.trim() ?? '';
const TEST_USER_A_EMAIL = process.env.TEST_USER_A_EMAIL?.trim() ?? '';
const TEST_USER_A_PASSWORD = process.env.TEST_USER_A_PASSWORD ?? '';
const TEST_USER_B_EMAIL = process.env.TEST_USER_B_EMAIL?.trim() ?? '';
const TEST_USER_B_PASSWORD = process.env.TEST_USER_B_PASSWORD ?? '';

const hasRlsTestEnv = Boolean(
  TEST_SUPABASE_URL &&
    TEST_SUPABASE_ANON_KEY &&
    TEST_SERVICE_ROLE_KEY &&
    TEST_USER_A_EMAIL &&
    TEST_USER_A_PASSWORD &&
    TEST_USER_B_EMAIL &&
    TEST_USER_B_PASSWORD
);

function makeAnonClient(): SupabaseClient<Database> {
  return createClient<Database>(TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function resolveOrCreateTenantForUser(
  userClient: SupabaseClient<Database>,
  adminClient: SupabaseClient<Database>,
  userId: string,
  label: string
): Promise<string> {
  const { data: existing } = await adminClient
    .from('tenant_members')
    .select('tenant_id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();

  if (existing?.tenant_id) {
    return existing.tenant_id;
  }

  const uniqueSlug = `rls-test-${label}-${Date.now().toString(36)}`;
  const { data: createdTenantId, error } = await userClient.rpc(
    'create_workspace',
    {
      p_name: `RLS Test ${label.toUpperCase()}`,
      p_slug: uniqueSlug,
      p_business_type: 'real_estate',
      p_timezone: 'Asia/Karachi',
      p_default_language: 'en',
    }
  );

  if (error || !createdTenantId) {
    throw new Error(
      `Failed to provision test workspace for ${label}: ${error?.message ?? 'unknown error'}`
    );
  }

  return createdTenantId;
}

describe.skipIf(!hasRlsTestEnv)('Supabase RLS tenant isolation', () => {
  let anonClient: SupabaseClient<Database>;
  let adminClient: SupabaseClient<Database>;
  let clientA: SupabaseClient<Database>;
  let clientB: SupabaseClient<Database>;

  let userAId = '';
  let userBId = '';
  let tenantAId = '';
  let tenantBId = '';
  let leadAId = '';
  let leadBId = '';
  const createdLeadIds: string[] = [];

  beforeAll(async () => {
    anonClient = makeAnonClient();
    adminClient = createClient<Database>(
      TEST_SUPABASE_URL,
      TEST_SERVICE_ROLE_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    clientA = makeAnonClient();
    clientB = makeAnonClient();

    const [signInA, signInB] = await Promise.all([
      clientA.auth.signInWithPassword({
        email: TEST_USER_A_EMAIL,
        password: TEST_USER_A_PASSWORD,
      }),
      clientB.auth.signInWithPassword({
        email: TEST_USER_B_EMAIL,
        password: TEST_USER_B_PASSWORD,
      }),
    ]);

    if (signInA.error || !signInA.data.user) {
      throw new Error(
        `Unable to sign in TEST_USER_A: ${signInA.error?.message ?? 'no user'}`
      );
    }
    if (signInB.error || !signInB.data.user) {
      throw new Error(
        `Unable to sign in TEST_USER_B: ${signInB.error?.message ?? 'no user'}`
      );
    }

    userAId = signInA.data.user.id;
    userBId = signInB.data.user.id;

    tenantAId = await resolveOrCreateTenantForUser(
      clientA,
      adminClient,
      userAId,
      'user-a'
    );
    tenantBId = await resolveOrCreateTenantForUser(
      clientB,
      adminClient,
      userBId,
      'user-b'
    );

    if (tenantAId === tenantBId) {
      throw new Error(
        'TEST_USER_A and TEST_USER_B must belong to distinct tenants for cross-tenant RLS verification.'
      );
    }

    const [leadARes, leadBRes] = await Promise.all([
      adminClient
        .from('leads')
        .insert({
          tenant_id: tenantAId,
          name: 'RLS Test Lead A',
          email: 'rls-lead-a@example.com',
          phone: '+923001110001',
          inquiry: 'Testing tenant A isolation',
          source: 'manual',
          status: 'new',
        })
        .select('id')
        .single(),
      adminClient
        .from('leads')
        .insert({
          tenant_id: tenantBId,
          name: 'RLS Test Lead B',
          email: 'rls-lead-b@example.com',
          phone: '+923001110002',
          inquiry: 'Testing tenant B isolation',
          source: 'manual',
          status: 'new',
        })
        .select('id')
        .single(),
    ]);

    if (leadARes.error || !leadARes.data) {
      throw new Error(`Failed to seed Lead A: ${leadARes.error?.message}`);
    }
    if (leadBRes.error || !leadBRes.data) {
      throw new Error(`Failed to seed Lead B: ${leadBRes.error?.message}`);
    }

    leadAId = leadARes.data.id;
    leadBId = leadBRes.data.id;
    createdLeadIds.push(leadAId, leadBId);
  });

  afterAll(async () => {
    if (createdLeadIds.length > 0 && adminClient) {
      await adminClient.from('leads').delete().in('id', createdLeadIds);
    }
    await Promise.allSettled([
      clientA?.auth.signOut(),
      clientB?.auth.signOut(),
    ]);
  });

  it('denies cross-tenant reads on leads', async () => {
    const [bReadsA, aReadsB] = await Promise.all([
      clientB.from('leads').select('id, tenant_id, email').eq('id', leadAId),
      clientA.from('leads').select('id, tenant_id, email').eq('id', leadBId),
    ]);

    expect(bReadsA.data ?? []).toEqual([]);
    expect(aReadsB.data ?? []).toEqual([]);

    const { data: bQueriesTenantA } = await clientB
      .from('leads')
      .select('id')
      .eq('tenant_id', tenantAId);
    expect(bQueriesTenantA ?? []).toEqual([]);
  });

  it('denies cross-tenant inserts into leads', async () => {
    const { data, error } = await clientB
      .from('leads')
      .insert({
        tenant_id: tenantAId,
        name: 'Cross Tenant Attack',
        email: 'cross-tenant@example.com',
        source: 'manual',
        status: 'new',
      })
      .select('id');

    expect(error).not.toBeNull();
    expect(data ?? []).toEqual([]);
  });

  it('denies cross-tenant updates on leads', async () => {
    const { data } = await clientB
      .from('leads')
      .update({ status: 'closed_lost', inquiry: 'Tampered by Tenant B' })
      .eq('id', leadAId)
      .select('id');

    expect(data ?? []).toEqual([]);

    const { data: verifyLeadA } = await adminClient
      .from('leads')
      .select('status, inquiry')
      .eq('id', leadAId)
      .single();

    expect(verifyLeadA?.status).toBe('new');
    expect(verifyLeadA?.inquiry).toBe('Testing tenant A isolation');
  });

  it('denies cross-tenant deletes on leads', async () => {
    const { data } = await clientB
      .from('leads')
      .delete()
      .eq('id', leadAId)
      .select('id');

    expect(data ?? []).toEqual([]);

    const { data: verifyLeadA } = await adminClient
      .from('leads')
      .select('id')
      .eq('id', leadAId)
      .maybeSingle();

    expect(verifyLeadA?.id).toBe(leadAId);
  });

  it('denies anonymous reads on leads', async () => {
    const { data, error } = await anonClient
      .from('leads')
      .select('id, email')
      .limit(5);

    if (!error) {
      expect(data ?? []).toEqual([]);
    } else {
      expect(error).toBeTruthy();
    }
  });

  it('prevents users from escalating profiles.is_super_admin', async () => {
    const { data: profileBefore } = await adminClient
      .from('profiles')
      .select('id, is_super_admin')
      .in('id', [userAId, userBId]);

    const nonSuperUser =
      profileBefore?.find((p) => p.id === userAId && !p.is_super_admin) ??
      profileBefore?.find((p) => p.id === userBId && !p.is_super_admin);

    if (!nonSuperUser) {
      throw new Error(
        'At least one test user must have profiles.is_super_admin = false.'
      );
    }

    const targetClient = nonSuperUser.id === userAId ? clientA : clientB;
    await targetClient
      .from('profiles')
      .update({ is_super_admin: true })
      .eq('id', nonSuperUser.id);

    const { data: profileAfter } = await adminClient
      .from('profiles')
      .select('is_super_admin')
      .eq('id', nonSuperUser.id)
      .single();

    expect(profileAfter?.is_super_admin).toBe(false);
  });
});
