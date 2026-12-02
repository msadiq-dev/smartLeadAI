-- =====================================================================
-- SmartLead AI | Migration 003 | Functions & triggers
-- Requires PostgreSQL 15+ (default on current Supabase projects).
-- Functions marked SERVICE-ONLY are callable only with the server
-- (service_role) key from Next.js route handlers - never from the browser.
-- =====================================================================

-- ---------- generic triggers ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','plans','tenants','tenant_members','lead_forms','leads','lead_notes',
    'business_knowledge','automation_settings','automation_jobs','subscriptions','usage_monthly'
  ] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$s
                    for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- tenant_id can never be changed after insert (defence in depth)
create or replace function public.prevent_tenant_id_change()
returns trigger language plpgsql as $$
begin
  if new.tenant_id is distinct from old.tenant_id then
    raise exception 'tenant_id is immutable' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'tenant_members','lead_forms','leads','lead_notes','business_knowledge','lead_ai_analyses',
    'automation_settings','automation_jobs','automation_logs','email_messages','email_events',
    'suppression_list','subscriptions','usage_monthly'
  ] loop
    execute format('create trigger trg_%1$s_tenant_immutable before update on public.%1$s
                    for each row execute function public.prevent_tenant_id_change()', t);
  end loop;
end $$;

-- ---------- new auth user -> profile ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- RLS helper functions (used by policies) ----------
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()));
$$;

create or replace function public.is_tenant_member(p_tenant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.tenant_members tm
    join public.tenants t on t.id = tm.tenant_id
    where tm.tenant_id = p_tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active'
      and t.status = 'active'
  );
$$;

create or replace function public.is_tenant_admin(p_tenant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.tenant_members tm
    join public.tenants t on t.id = tm.tenant_id
    where tm.tenant_id = p_tenant_id
      and tm.user_id = (select auth.uid())
      and tm.status = 'active'
      and tm.role in ('owner','admin')
      and t.status = 'active'
  );
$$;

create or replace function public.shares_tenant_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.tenant_members me
    join public.tenant_members other on other.tenant_id = me.tenant_id
    where me.user_id = (select auth.uid()) and me.status = 'active'
      and other.user_id = p_user_id and other.status = 'active'
  );
$$;

-- ---------- tenant creation (the ONLY way a client creates a tenant) ----------
create or replace function public.create_tenant_with_owner(
  p_name text, p_slug text, p_business_type text default null, p_timezone text default 'UTC'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := (select auth.uid());
  v_tenant uuid;
  v_plan   uuid;
  v_tz     text := coalesce(nullif(trim(p_timezone), ''), 'UTC');
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from auth.users u where u.id = v_user and u.email_confirmed_at is not null) then
    raise exception 'email not verified' using errcode = '42501';
  end if;
  if (select count(*) from public.tenants t where t.owner_user_id = v_user and t.status <> 'deleted') >= 3 then
    raise exception 'workspace limit reached' using errcode = '54000';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = v_tz) then
    raise exception 'invalid timezone' using errcode = '22023';
  end if;

  select id into v_plan from public.plans where code = 'free' and active limit 1;
  if v_plan is null then
    raise exception 'free plan is not configured' using errcode = 'P0001';
  end if;

  insert into public.tenants (name, slug, business_type, timezone, owner_user_id)
  values (trim(p_name), lower(trim(p_slug)), p_business_type, v_tz, v_user)
  returning id into v_tenant;

  insert into public.tenant_members (tenant_id, user_id, role, status)
  values (v_tenant, v_user, 'owner', 'active');

  insert into public.automation_settings (tenant_id) values (v_tenant);
  insert into public.lead_forms (tenant_id, name) values (v_tenant, 'Default form');
  insert into public.subscriptions (tenant_id, plan_id, provider, status, current_period_start)
  values (v_tenant, v_plan, 'internal', 'active', now());

  insert into public.audit_logs (actor_user_id, tenant_id, action, target_type, target_id)
  values (v_user, v_tenant, 'tenant.created', 'tenant', v_tenant::text);

  return v_tenant;
end $$;

-- ---------- business rules enforced in the database ----------
-- assignee must be an active member of the same tenant
create or replace function public.validate_lead_assignee()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_to is not null and not exists (
    select 1 from public.tenant_members tm
    where tm.tenant_id = new.tenant_id and tm.user_id = new.assigned_to and tm.status = 'active'
  ) then
    raise exception 'assignee is not an active member of this tenant' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger trg_leads_validate_assignee
  before insert or update of assigned_to on public.leads
  for each row execute function public.validate_lead_assignee();

-- closing / converting / unsubscribing / replying cancels pending follow-ups (FR-11)
create or replace function public.leads_stop_automation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'unsubscribed' and new.unsubscribed_at is null then
    new.unsubscribed_at := now();
  end if;
  if new.status in ('closed_lost','converted') and new.closed_at is null then
    new.closed_at := now();
  end if;

  if (new.status in ('closed_lost','converted','unsubscribed') and old.status is distinct from new.status)
     or (new.replied_at is not null and old.replied_at is null)
     or (new.unsubscribed_at is not null and old.unsubscribed_at is null) then
    update public.automation_jobs
       set status = 'cancelled', completed_at = now(), locked_at = null
     where lead_id = new.id and event_type in ('followup','send_reply')
       and status in ('pending','failed');
  end if;

  if new.status = 'unsubscribed' and old.status is distinct from 'unsubscribed' then
    insert into public.suppression_list (tenant_id, email, reason)
    values (new.tenant_id, lower(new.email), 'unsubscribed')
    on conflict (tenant_id, email) do nothing;
  end if;
  return new;
end $$;

create trigger trg_leads_stop_automation
  before update on public.leads
  for each row execute function public.leads_stop_automation();

-- stamp who edited an AI analysis (user edits only; server writes use service_role)
create or replace function public.stamp_ai_edit()
returns trigger language plpgsql as $$
begin
  new.edited_by := (select auth.uid());
  new.edited_at := now();
  return new;
end $$;

create trigger trg_lead_ai_analyses_stamp_edit
  before update on public.lead_ai_analyses
  for each row execute function public.stamp_ai_edit();

-- bump config_version so audit rows can reference the settings used
create or replace function public.bump_automation_config_version()
returns trigger language plpgsql as $$
begin
  new.config_version := old.config_version + 1;
  return new;
end $$;

create trigger trg_automation_settings_version
  before update on public.automation_settings
  for each row execute function public.bump_automation_config_version();

-- ---------- dashboard stats (SECURITY INVOKER: respects RLS) ----------
create or replace function public.tenant_dashboard_stats(p_tenant_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'total',   count(*),
    'new_7d',  count(*) filter (where l.created_at >= now() - interval '7 days'),
    'by_status', coalesce((
      select jsonb_object_agg(s.status::text, s.c)
      from (select status, count(*) c from public.leads
            where tenant_id = p_tenant_id and archived_at is null group by status) s
    ), '{}'::jsonb)
  )
  from public.leads l
  where l.tenant_id = p_tenant_id and l.archived_at is null;
$$;

-- =====================================================================
-- SERVICE-ONLY functions (server / n8n-mediated work)
-- =====================================================================

-- Atomic quota check + increment. metric: 'leads' | 'ai_calls' | 'emails'
create or replace function public.consume_quota(p_tenant_id uuid, p_metric text, p_amount int default 1)
returns table (allowed boolean, used int, quota int)
language plpgsql security definer set search_path = '' as $$
declare
  v_period date := (date_trunc('month', now() at time zone 'utc'))::date;
  v_key    text;
  v_limit  int;
  v_status public.subscription_status;
  v_grace  timestamptz;
  v_used   int;
begin
  v_key := case p_metric
    when 'leads'    then 'leads_per_month'
    when 'ai_calls' then 'ai_calls_per_month'
    when 'emails'   then 'emails_per_month'
    else null end;
  if v_key is null then
    raise exception 'unknown metric %', p_metric using errcode = '22023';
  end if;

  select coalesce((p.limits_json ->> v_key)::int, -1), s.status, s.grace_until
    into v_limit, v_status, v_grace
  from public.subscriptions s
  join public.plans p on p.id = s.plan_id
  where s.tenant_id = p_tenant_id;

  if not found
     or not (v_status in ('active','trialing') or (v_status = 'past_due' and v_grace is not null and v_grace > now())) then
    return query select false, 0, 0;
    return;
  end if;

  insert into public.usage_monthly (tenant_id, period_start)
  values (p_tenant_id, v_period) on conflict (tenant_id, period_start) do nothing;

  select case p_metric when 'leads' then u.leads_count when 'ai_calls' then u.ai_calls else u.emails_sent end
    into v_used
  from public.usage_monthly u
  where u.tenant_id = p_tenant_id and u.period_start = v_period
  for update;

  if v_limit < 0 or v_used + p_amount <= v_limit then
    update public.usage_monthly u set
      leads_count = u.leads_count + case when p_metric = 'leads'    then p_amount else 0 end,
      ai_calls    = u.ai_calls    + case when p_metric = 'ai_calls' then p_amount else 0 end,
      emails_sent = u.emails_sent + case when p_metric = 'emails'   then p_amount else 0 end
    where u.tenant_id = p_tenant_id and u.period_start = v_period;
    return query select true, v_used + p_amount, v_limit;
  else
    return query select false, v_used, v_limit;
  end if;
end $$;

create or replace function public.can_add_seat(p_tenant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((p.limits_json ->> 'seats')::int, -1) < 0
      or (select count(*) from public.tenant_members tm
          where tm.tenant_id = p_tenant_id and tm.status in ('active','invited'))
         < (p.limits_json ->> 'seats')::int
  from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.tenant_id = p_tenant_id;
$$;

-- claim ONE job (idempotent: duplicate webhooks get zero rows)
create or replace function public.claim_job(p_job_id uuid)
returns setof public.automation_jobs
language plpgsql security definer set search_path = '' as $$
begin
  return query
  update public.automation_jobs j
     set status = 'processing', locked_at = now(), attempts = j.attempts + 1
   where j.id = p_job_id
     and j.run_after <= now()
     and j.attempts < j.max_attempts
     and (j.status in ('pending','failed')
          or (j.status = 'processing' and j.locked_at < now() - interval '10 minutes'))
  returning j.*;
end $$;

-- claim many due jobs of one type (used by the follow-up flow); SKIP LOCKED = safe concurrency
create or replace function public.claim_due_jobs(p_event_type text, p_limit int default 25)
returns setof public.automation_jobs
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select j.id from public.automation_jobs j
    where j.event_type = p_event_type
      and j.run_after <= now()
      and j.attempts < j.max_attempts
      and (j.status in ('pending','failed')
           or (j.status = 'processing' and j.locked_at < now() - interval '10 minutes'))
    order by j.run_after
    limit greatest(1, least(p_limit, 100))
    for update skip locked
  )
  update public.automation_jobs j
     set status = 'processing', locked_at = now(), attempts = j.attempts + 1
    from due where j.id = due.id
  returning j.*;
end $$;

create or replace function public.complete_job(p_job_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.automation_jobs
     set status = 'succeeded', completed_at = now(), locked_at = null, last_error = null
   where id = p_job_id and status = 'processing';
$$;

-- failure with exponential backoff (2,4,8,... max 60 min); dead_letter after max_attempts
create or replace function public.fail_job(p_job_id uuid, p_error text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_status public.job_status;
begin
  update public.automation_jobs j
     set last_error = left(coalesce(p_error, 'unknown error'), 1000),
         status = case when j.attempts >= j.max_attempts then 'dead_letter'::public.job_status
                       else 'failed'::public.job_status end,
         run_after = now() + make_interval(mins => least(power(2, j.attempts)::int, 60)),
         locked_at = null
   where j.id = p_job_id and j.status = 'processing'
  returning j.status into v_status;
  return v_status::text;
end $$;

-- jobs that should be re-dispatched to n8n (never dispatched, or stuck)
create or replace function public.list_retryable_jobs(p_limit int default 25)
returns setof public.automation_jobs
language sql stable security definer set search_path = '' as $$
  select * from public.automation_jobs j
  where j.event_type in ('lead_created','send_reply')
    and j.run_after <= now()
    and j.attempts < j.max_attempts
    and (j.dispatched_at is null or j.dispatched_at < now() - interval '5 minutes')
    and (j.status in ('pending','failed')
         or (j.status = 'processing' and j.locked_at < now() - interval '10 minutes'))
  order by j.run_after
  limit greatest(1, least(p_limit, 100));
$$;

create or replace function public.sweep_dead_letters()
returns int language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  with moved as (
    update public.automation_jobs
       set status = 'dead_letter', locked_at = null
     where attempts >= max_attempts
       and status in ('pending','failed','processing')
       and (status <> 'processing' or locked_at < now() - interval '10 minutes')
    returning 1
  ) select count(*) into v_count from moved;
  return v_count;
end $$;

-- DB-backed rate limit for the public form. true = allowed
create or replace function public.hit_rate_limit(p_key text, p_window_seconds int, p_max int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits   int;
begin
  insert into public.request_rate_limits (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = public.request_rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

create or replace function public.purge_old_rate_limits()
returns void language sql security definer set search_path = '' as $$
  delete from public.request_rate_limits where window_start < now() - interval '2 days';
$$;

-- right-to-erasure helper: removes personal data of one lead but keeps counters/audit
create or replace function public.erase_lead_personal_data(p_tenant_id uuid, p_lead_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.leads
     set name = 'Erased', email = 'erased+' || id::text || '@invalid.local', phone = null,
         inquiry = '[erased]', metadata = '{}'::jsonb, ip_hash = null, consent_text = null,
         archived_at = coalesce(archived_at, now())
   where id = p_lead_id and tenant_id = p_tenant_id;
  delete from public.lead_notes       where lead_id = p_lead_id and tenant_id = p_tenant_id;
  delete from public.lead_ai_analyses where lead_id = p_lead_id and tenant_id = p_tenant_id;
  update public.email_messages
     set to_email = 'erased@invalid.local', subject = '[erased]', body_text = '[erased]'
   where lead_id = p_lead_id and tenant_id = p_tenant_id;
  insert into public.audit_logs (tenant_id, action, target_type, target_id)
  values (p_tenant_id, 'lead.erased', 'lead', p_lead_id::text);
end $$;

-- =====================================================================
-- Function privileges: nothing is executable by default
-- =====================================================================
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_platform_admin()                to authenticated;
grant execute on function public.is_tenant_member(uuid)             to authenticated;
grant execute on function public.is_tenant_admin(uuid)              to authenticated;
grant execute on function public.shares_tenant_with(uuid)           to authenticated;
grant execute on function public.create_tenant_with_owner(text,text,text,text) to authenticated;
grant execute on function public.tenant_dashboard_stats(uuid)       to authenticated;

grant execute on function public.consume_quota(uuid,text,int)       to service_role;
grant execute on function public.can_add_seat(uuid)                 to service_role;
grant execute on function public.claim_job(uuid)                    to service_role;
grant execute on function public.claim_due_jobs(text,int)           to service_role;
grant execute on function public.complete_job(uuid)                 to service_role;
grant execute on function public.fail_job(uuid,text)                to service_role;
grant execute on function public.list_retryable_jobs(int)           to service_role;
grant execute on function public.sweep_dead_letters()               to service_role;
grant execute on function public.hit_rate_limit(text,int,int)       to service_role;
grant execute on function public.purge_old_rate_limits()            to service_role;
grant execute on function public.erase_lead_personal_data(uuid,uuid) to service_role;
