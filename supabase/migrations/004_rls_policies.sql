-- =====================================================================
-- SmartLead AI | Migration 004 | Row Level Security + least-privilege grants
-- Model:
--   * anon         : no table access (except active plans for the pricing page)
--   * authenticated: access only through RLS + column-level grants
--   * service_role : bypasses RLS; used ONLY in server code (route handlers)
-- Staff see only leads assigned to them or unassigned; owner/admin see all.
-- =====================================================================

-- ---------- 0. Safe by default ----------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables    from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;

-- ---------- 1. Enable RLS everywhere ----------
alter table public.profiles             enable row level security;
alter table public.platform_admins      enable row level security;   -- no policies = no client access
alter table public.plans                enable row level security;
alter table public.tenants              enable row level security;
alter table public.tenant_members       enable row level security;
alter table public.lead_forms           enable row level security;
alter table public.leads                enable row level security;
alter table public.lead_notes           enable row level security;
alter table public.business_knowledge   enable row level security;
alter table public.lead_ai_analyses     enable row level security;
alter table public.automation_settings  enable row level security;
alter table public.automation_jobs      enable row level security;
alter table public.automation_logs      enable row level security;
alter table public.email_messages       enable row level security;
alter table public.email_events         enable row level security;
alter table public.suppression_list     enable row level security;
alter table public.subscriptions        enable row level security;
alter table public.payment_events       enable row level security;   -- no policies = no client access
alter table public.usage_monthly        enable row level security;
alter table public.audit_logs           enable row level security;
alter table public.request_rate_limits  enable row level security;   -- no policies = no client access

-- ---------- 2. Grants (column-level where it matters) ----------
grant select on public.plans to anon, authenticated;
grant insert, update, delete on public.plans to authenticated;           -- gated by platform-admin policy

grant select on public.profiles to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

grant select on public.tenants to authenticated;
grant update (name, business_type, website, timezone, support_email) on public.tenants to authenticated;

grant select, delete on public.tenant_members to authenticated;
grant insert (tenant_id, user_id, role, status, invited_by) on public.tenant_members to authenticated;
grant update (role, status) on public.tenant_members to authenticated;

grant select, delete on public.lead_forms to authenticated;
grant insert (tenant_id, name, allowed_origins, success_message) on public.lead_forms to authenticated;
grant update (name, active, allowed_origins, success_message) on public.lead_forms to authenticated;

grant select, delete on public.leads to authenticated;
grant insert (tenant_id, name, email, phone, inquiry, source, status, priority, assigned_to)
  on public.leads to authenticated;
grant update (name, email, phone, inquiry, status, priority, assigned_to, archived_at,
              last_contacted_at, replied_at)
  on public.leads to authenticated;

grant select, delete on public.lead_notes to authenticated;
grant insert (tenant_id, lead_id, author_id, body) on public.lead_notes to authenticated;
grant update (body) on public.lead_notes to authenticated;

grant select, delete on public.business_knowledge to authenticated;
grant insert (tenant_id, category, question, answer, approved) on public.business_knowledge to authenticated;
grant update (category, question, answer, approved) on public.business_knowledge to authenticated;

grant select on public.lead_ai_analyses to authenticated;
grant update (summary, intent, priority, suggested_reply, requires_review) on public.lead_ai_analyses to authenticated;

grant select on public.automation_settings to authenticated;
grant update (ai_enabled, auto_send_enabled, followup_enabled, delay_hours, max_followups,
              sender_name, reply_to_email, notify_email, digest_enabled)
  on public.automation_settings to authenticated;

-- read-only for the browser (written by server only)
grant select on public.automation_jobs, public.automation_logs, public.email_messages,
                public.email_events, public.suppression_list, public.subscriptions,
                public.usage_monthly, public.audit_logs
  to authenticated;

-- ---------- 3. Policies ----------
-- plans: public pricing for everyone; platform admin manages
create policy plans_select_anon  on public.plans for select to anon          using (active);
create policy plans_select_auth  on public.plans for select to authenticated using (active or public.is_platform_admin());
create policy plans_admin_insert on public.plans for insert to authenticated with check (public.is_platform_admin());
create policy plans_admin_update on public.plans for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy plans_admin_delete on public.plans for delete to authenticated using (public.is_platform_admin());

-- profiles
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_tenant_with(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- tenants (no client INSERT/DELETE: use create_tenant_with_owner())
create policy tenants_select on public.tenants for select to authenticated
  using (public.is_tenant_member(id) or public.is_platform_admin());
create policy tenants_update on public.tenants for update to authenticated
  using (public.is_tenant_admin(id)) with check (public.is_tenant_admin(id));

-- tenant_members: admins manage staff/admin rows; the owner row is untouchable from the client
create policy members_select on public.tenant_members for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy members_insert on public.tenant_members for insert to authenticated
  with check (public.is_tenant_admin(tenant_id) and role in ('admin','staff'));
create policy members_update on public.tenant_members for update to authenticated
  using (public.is_tenant_admin(tenant_id) and role <> 'owner' and user_id <> (select auth.uid()))
  with check (role in ('admin','staff'));
create policy members_delete on public.tenant_members for delete to authenticated
  using (public.is_tenant_admin(tenant_id) and role <> 'owner');

-- lead_forms
create policy forms_select on public.lead_forms for select to authenticated using (public.is_tenant_member(tenant_id));
create policy forms_insert on public.lead_forms for insert to authenticated with check (public.is_tenant_admin(tenant_id));
create policy forms_update on public.lead_forms for update to authenticated
  using (public.is_tenant_admin(tenant_id)) with check (public.is_tenant_admin(tenant_id));
create policy forms_delete on public.lead_forms for delete to authenticated using (public.is_tenant_admin(tenant_id));

-- leads (public submissions are inserted by the server with service_role, never by anon)
create policy leads_select on public.leads for select to authenticated
  using (public.is_tenant_admin(tenant_id)
         or (public.is_tenant_member(tenant_id) and (assigned_to is null or assigned_to = (select auth.uid()))));
create policy leads_insert on public.leads for insert to authenticated
  with check (public.is_tenant_member(tenant_id)
              and (public.is_tenant_admin(tenant_id) or assigned_to is null or assigned_to = (select auth.uid())));
create policy leads_update on public.leads for update to authenticated
  using (public.is_tenant_admin(tenant_id)
         or (public.is_tenant_member(tenant_id) and (assigned_to is null or assigned_to = (select auth.uid()))))
  with check (public.is_tenant_member(tenant_id)
              and (public.is_tenant_admin(tenant_id) or assigned_to is null or assigned_to = (select auth.uid())));
create policy leads_delete on public.leads for delete to authenticated using (public.is_tenant_admin(tenant_id));

-- lead children: visible only if the parent lead is visible (the sub-select itself is subject to leads RLS)
create policy notes_select on public.lead_notes for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_notes.lead_id and l.tenant_id = lead_notes.tenant_id));
create policy notes_insert on public.lead_notes for insert to authenticated
  with check (author_id = (select auth.uid())
              and exists (select 1 from public.leads l where l.id = lead_notes.lead_id and l.tenant_id = lead_notes.tenant_id));
create policy notes_update on public.lead_notes for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy notes_delete on public.lead_notes for delete to authenticated
  using (author_id = (select auth.uid()) or public.is_tenant_admin(tenant_id));

create policy analyses_select on public.lead_ai_analyses for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_ai_analyses.lead_id and l.tenant_id = lead_ai_analyses.tenant_id));
create policy analyses_update on public.lead_ai_analyses for update to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_ai_analyses.lead_id and l.tenant_id = lead_ai_analyses.tenant_id))
  with check (exists (select 1 from public.leads l where l.id = lead_ai_analyses.lead_id and l.tenant_id = lead_ai_analyses.tenant_id));

-- knowledge base: members read, admins write (approval = admin decision)
create policy knowledge_select on public.business_knowledge for select to authenticated using (public.is_tenant_member(tenant_id));
create policy knowledge_insert on public.business_knowledge for insert to authenticated with check (public.is_tenant_admin(tenant_id));
create policy knowledge_update on public.business_knowledge for update to authenticated
  using (public.is_tenant_admin(tenant_id)) with check (public.is_tenant_admin(tenant_id));
create policy knowledge_delete on public.business_knowledge for delete to authenticated using (public.is_tenant_admin(tenant_id));

-- automation settings
create policy settings_select on public.automation_settings for select to authenticated using (public.is_tenant_member(tenant_id));
create policy settings_update on public.automation_settings for update to authenticated
  using (public.is_tenant_admin(tenant_id)) with check (public.is_tenant_admin(tenant_id));

-- read-only operational data
create policy jobs_select on public.automation_jobs for select to authenticated using (public.is_tenant_admin(tenant_id));
create policy logs_select on public.automation_logs for select to authenticated using (public.is_tenant_admin(tenant_id));
create policy emails_select on public.email_messages for select to authenticated
  using (public.is_tenant_admin(tenant_id)
         or (lead_id is not null and exists (select 1 from public.leads l where l.id = email_messages.lead_id and l.tenant_id = email_messages.tenant_id)));
create policy email_events_select on public.email_events for select to authenticated
  using (public.is_tenant_admin(tenant_id)
         or (lead_id is not null and exists (select 1 from public.leads l where l.id = email_events.lead_id and l.tenant_id = email_events.tenant_id)));
create policy suppression_select on public.suppression_list for select to authenticated using (public.is_tenant_admin(tenant_id));

-- billing visibility (platform admin sees billing/usage/audit, NOT leads)
create policy subs_select on public.subscriptions for select to authenticated
  using (public.is_tenant_admin(tenant_id) or public.is_platform_admin());
create policy usage_select on public.usage_monthly for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_platform_admin());
create policy audit_select on public.audit_logs for select to authenticated
  using (public.is_platform_admin() or (tenant_id is not null and public.is_tenant_admin(tenant_id)));
