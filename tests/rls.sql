-- SmartLead AI — RLS Isolation & Privilege Escalation Verification Script
-- Run against a PostgreSQL / Supabase database inside a transaction that always rolls back:
--   psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/rls.sql

BEGIN;

-- 1. Seed two isolated users, profiles, tenants, memberships, and leads.
INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, aud, role)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'rls-a@test.local', 'hash', now(), '{}'::jsonb, '{}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'rls-b@test.local', 'hash', now(), '{}'::jsonb, '{}'::jsonb, now(), now(), 'authenticated', 'authenticated')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, display_name, is_super_admin)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'RLS User A', false),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'RLS User B', false)
ON CONFLICT (id) DO UPDATE
  SET is_super_admin = false;

INSERT INTO public.tenants (id, name, slug, business_type, timezone, default_language, owner_user_id)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'RLS Agency A', 'rls-agency-a', 'real_estate', 'Asia/Karachi', 'en', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'),
  ('22222222-2222-4222-8222-222222222222', 'RLS Agency B', 'rls-agency-b', 'real_estate', 'Asia/Karachi', 'en', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.tenant_members (tenant_id, user_id, role, status)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'owner', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'owner', 'active')
ON CONFLICT DO NOTHING;

INSERT INTO public.leads (id, tenant_id, name, email, phone, inquiry, source, status)
VALUES
  ('99999999-9999-4999-8999-999999999991', '11111111-1111-4111-8111-111111111111', 'Lead Alpha', 'alpha@example.com', '+923001112233', 'Tenant A private lead', 'manual', 'new'),
  ('99999999-9999-4999-8999-999999999992', '22222222-2222-4222-8222-222222222222', 'Lead Beta',  'beta@example.com',  '+923004445566', 'Tenant B private lead', 'manual', 'new')
ON CONFLICT (id) DO NOTHING;

-- 2. Verify anonymous users cannot read leads or internal tables.
SET LOCAL ROLE anon;
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.leads;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: anon role read % rows from public.leads', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.email_suppressions;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: anon role read % rows from public.email_suppressions', v_count;
  END IF;
END $$;

-- 3. Impersonate User B and verify cross-tenant read/update/delete/insert are denied.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2","role":"authenticated"}',
  true
);

DO $$
DECLARE
  v_read_count integer;
  v_updated_count integer;
  v_deleted_count integer;
  v_insert_blocked boolean := false;
  v_super_admin_blocked boolean := false;
  v_is_super boolean;
BEGIN
  -- User B must see zero rows belonging to Tenant A.
  SELECT count(*) INTO v_read_count
  FROM public.leads
  WHERE tenant_id = '11111111-1111-4111-8111-111111111111';

  IF v_read_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: User B read % leads from Tenant A', v_read_count;
  END IF;

  -- User B must not be able to update Tenant A lead.
  WITH updated AS (
    UPDATE public.leads
    SET status = 'closed_lost'
    WHERE id = '99999999-9999-4999-8999-999999999991'
    RETURNING id
  )
  SELECT count(*) INTO v_updated_count FROM updated;

  IF v_updated_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: User B updated % lead(s) belonging to Tenant A', v_updated_count;
  END IF;

  -- User B must not be able to delete Tenant A lead.
  WITH deleted AS (
    DELETE FROM public.leads
    WHERE id = '99999999-9999-4999-8999-999999999991'
    RETURNING id
  )
  SELECT count(*) INTO v_deleted_count FROM deleted;

  IF v_deleted_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: User B deleted % lead(s) belonging to Tenant A', v_deleted_count;
  END IF;

  -- User B must not be able to insert into Tenant A.
  BEGIN
    INSERT INTO public.leads (tenant_id, name, email, source, status)
    VALUES ('11111111-1111-4111-8111-111111111111', 'Spoofed Lead', 'spoof@example.com', 'manual', 'new');
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_insert_blocked := true;
    WHEN OTHERS THEN
      v_insert_blocked := true;
  END;

  IF NOT v_insert_blocked THEN
    RAISE EXCEPTION 'RLS FAILURE: User B inserted a lead into Tenant A';
  END IF;

  -- User B must not be able to elevate profiles.is_super_admin.
  BEGIN
    UPDATE public.profiles
    SET is_super_admin = true
    WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_super_admin_blocked := true;
    WHEN OTHERS THEN
      v_super_admin_blocked := true;
  END;

  IF NOT v_super_admin_blocked THEN
    -- Also verify via direct column check in case a trigger silently reverted it or policy blocked WITH CHECK.
    SELECT is_super_admin INTO v_is_super
    FROM public.profiles
    WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
    IF COALESCE(v_is_super, false) THEN
      RAISE EXCEPTION 'RLS FAILURE: User B escalated profiles.is_super_admin to true';
    END IF;
  END IF;
END $$;

-- 4. Verify User A CAN read their own tenant lead.
DO $$
DECLARE
  v_own_count integer;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}',
    true
  );

  SELECT count(*) INTO v_own_count
  FROM public.leads
  WHERE id = '99999999-9999-4999-8999-999999999991';

  IF v_own_count <> 1 THEN
    RAISE EXCEPTION 'RLS FAILURE: User A could not read own lead (count=%)', v_own_count;
  END IF;
END $$;

ROLLBACK;
