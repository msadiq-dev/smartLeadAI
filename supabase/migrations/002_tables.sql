-- =====================================================================
-- SmartLead AI | Migration 002 | Tables & indexes
-- Every tenant-owned table has tenant_id. Child tables of leads use a
-- composite FK (lead_id, tenant_id) so a child row can never point to a
-- lead of another tenant, even if written by buggy server code.
-- =====================================================================

-- ---------- Identity & platform ----------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.plans (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,                 -- free | starter | pro | business
  name             text not null,
  price            numeric(12,2) not null default 0 check (price >= 0),
  currency         text not null default 'USD',
  billing_interval text not null default 'month' check (billing_interval in ('month','year','custom')),
  -- keys: leads_per_month, ai_calls_per_month, emails_per_month, seats  (-1 or missing = unlimited)
  limits_json      jsonb not null default '{}'::jsonb,
  features_json    jsonb not null default '{}'::jsonb,
  active           boolean not null default true,
  sort_order       int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- ---------- Tenancy ----------
create table public.tenants (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 2 and 120),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$'),
  business_type text,
  website       text,
  timezone      text not null default 'UTC',
  support_email text,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  status        text not null default 'active' check (status in ('active','suspended','deleted')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

create table public.tenant_members (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       public.tenant_role not null default 'staff',
  status     public.member_status not null default 'active',
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);
create index tenant_members_user_idx on public.tenant_members (user_id) where status = 'active';

create table public.lead_forms (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null references public.tenants(id) on delete cascade,
  name            text not null default 'Default form',
  public_key      text not null unique default replace(gen_random_uuid()::text, '-', ''),
  active          boolean not null default true,
  allowed_origins text[] not null default '{}',
  success_message text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, tenant_id)
);
create index lead_forms_tenant_idx on public.lead_forms (tenant_id);

-- ---------- Leads ----------
create table public.leads (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  form_id          uuid references public.lead_forms(id) on delete set null,
  name             text not null check (char_length(name) between 1 and 200),
  email            text not null check (char_length(email) <= 254 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone            text check (phone is null or char_length(phone) <= 40),
  inquiry          text not null check (char_length(inquiry) between 1 and 5000),
  source           text not null default 'web_form',
  status           public.lead_status not null default 'new',
  priority         public.lead_priority,
  assigned_to      uuid references auth.users(id) on delete set null,
  consent_at       timestamptz,
  consent_text     text,
  unsubscribed_at  timestamptz,
  replied_at       timestamptz,
  last_contacted_at timestamptz,
  closed_at        timestamptz,
  archived_at      timestamptz,
  followup_count   int not null default 0,
  metadata         jsonb not null default '{}'::jsonb,   -- safe data only (e.g. over_quota flag, utm)
  ip_hash          text,                                  -- salted hash, never the raw IP
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, tenant_id)
);
create index leads_tenant_created_idx  on public.leads (tenant_id, created_at desc);
create index leads_tenant_status_idx   on public.leads (tenant_id, status);
create index leads_tenant_assigned_idx on public.leads (tenant_id, assigned_to);
create index leads_tenant_email_idx    on public.leads (tenant_id, lower(email));

create table public.lead_notes (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  lead_id    uuid not null,
  author_id  uuid default auth.uid() references auth.users(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (lead_id, tenant_id) references public.leads(id, tenant_id) on delete cascade
);
create index lead_notes_lead_idx on public.lead_notes (lead_id, created_at desc);

-- ---------- AI ----------
create table public.business_knowledge (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  category   text not null default 'faq',
  question   text not null check (char_length(question) between 1 and 500),
  answer     text not null check (char_length(answer) between 1 and 4000),
  approved   boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index business_knowledge_tenant_idx on public.business_knowledge (tenant_id) where approved;

create table public.lead_ai_analyses (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null,
  lead_id             uuid not null,
  summary             text not null,
  intent              text not null check (char_length(intent) <= 80),
  priority            public.lead_priority not null,
  suggested_reply     text,
  confidence          numeric(4,3) not null check (confidence between 0 and 1),
  requires_review     boolean not null default true,
  review_reasons      text[] not null default '{}',
  missing_information text[] not null default '{}',
  model               text not null,
  prompt_version      text not null default 'v1',
  config_version      int,
  edited_by           uuid references auth.users(id) on delete set null,
  edited_at           timestamptz,
  created_at          timestamptz not null default now(),
  foreign key (lead_id, tenant_id) references public.leads(id, tenant_id) on delete cascade,
  unique (id, tenant_id)
);
create index lead_ai_analyses_lead_idx on public.lead_ai_analyses (lead_id, created_at desc);

-- ---------- Automation ----------
create table public.automation_settings (
  tenant_id          uuid primary key references public.tenants(id) on delete cascade,
  ai_enabled         boolean not null default true,
  auto_send_enabled  boolean not null default false,
  followup_enabled   boolean not null default false,
  delay_hours        int not null default 48 check (delay_hours between 1 and 720),
  max_followups      int not null default 1 check (max_followups between 0 and 5),
  sender_name        text,
  sender_email       text,          -- set/verified by server only
  reply_to_email     text,
  notify_email       text,
  digest_enabled     boolean not null default true,
  auto_send_tested_at timestamptz,  -- set by server after a successful test email
  config_version     int not null default 1,
  updated_at         timestamptz not null default now(),
  -- auto-send can only be ON after a test email succeeded
  constraint auto_send_requires_test check (not auto_send_enabled or auto_send_tested_at is not null)
);

create table public.automation_jobs (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  lead_id         uuid not null,
  event_type      text not null check (event_type in ('lead_created','send_reply','followup')),
  status          public.job_status not null default 'pending',
  run_after       timestamptz not null default now(),
  idempotency_key text not null unique,
  attempts        int not null default 0,
  max_attempts    int not null default 5,
  last_error      text,
  payload         jsonb not null default '{}'::jsonb,
  dispatched_at   timestamptz,
  locked_at       timestamptz,
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  foreign key (lead_id, tenant_id) references public.leads(id, tenant_id) on delete cascade
);
create index automation_jobs_work_idx   on public.automation_jobs (event_type, run_after)
  where status in ('pending','failed','processing');
create index automation_jobs_tenant_idx on public.automation_jobs (tenant_id, created_at desc);
create index automation_jobs_lead_idx   on public.automation_jobs (lead_id);

create table public.automation_logs (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants(id) on delete cascade,
  lead_id        uuid,
  job_id         uuid references public.automation_jobs(id) on delete set null,
  workflow       text not null,
  action         text not null,
  status         public.log_status not null,
  safe_metadata  jsonb not null default '{}'::jsonb,   -- NEVER put PII, tokens or secrets here
  correlation_id text,
  created_at     timestamptz not null default now(),
  foreign key (lead_id, tenant_id) references public.leads(id, tenant_id) on delete cascade
);
create index automation_logs_tenant_idx on public.automation_logs (tenant_id, created_at desc);

-- ---------- Email ----------
create table public.email_messages (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null,
  lead_id             uuid,
  kind                text not null check (kind in ('reply','followup','test','digest','notification')),
  to_email            text not null,
  from_email          text not null,
  subject             text not null,
  body_text           text not null,
  provider            text not null default 'resend',
  provider_message_id text,
  status              text not null default 'queued' check (status in ('queued','sent','failed','delivered','bounced','complained')),
  idempotency_key     text not null unique,
  analysis_id         uuid,
  sent_by             text not null default 'automation' check (sent_by in ('automation','user')),
  sent_by_user        uuid references auth.users(id) on delete set null,
  error               text,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz,
  foreign key (tenant_id) references public.tenants(id) on delete cascade,
  foreign key (lead_id, tenant_id) references public.leads(id, tenant_id) on delete cascade,
  foreign key (analysis_id, tenant_id) references public.lead_ai_analyses(id, tenant_id) on delete set null (analysis_id),
  unique (id, tenant_id)
);
create index email_messages_tenant_idx on public.email_messages (tenant_id, created_at desc);
create index email_messages_lead_idx   on public.email_messages (lead_id);
create index email_messages_provider_idx on public.email_messages (provider_message_id);

create table public.email_events (
  id                  uuid primary key default gen_random_uuid(),
  tenant_id           uuid not null references public.tenants(id) on delete cascade,
  lead_id             uuid,
  email_message_id    uuid,
  provider_message_id text,
  provider_event_id   text unique,
  event_type          text not null,          -- delivered | bounced | complained | opened | clicked ...
  occurred_at         timestamptz not null default now(),
  foreign key (lead_id, tenant_id) references public.leads(id, tenant_id) on delete cascade,
  foreign key (email_message_id, tenant_id) references public.email_messages(id, tenant_id) on delete cascade
);
create index email_events_tenant_idx on public.email_events (tenant_id, occurred_at desc);

create table public.suppression_list (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references public.tenants(id) on delete cascade,
  email      text not null,                    -- always stored lowercase
  reason     text not null check (reason in ('unsubscribed','bounced','complained','manual')),
  created_at timestamptz not null default now(),
  unique (tenant_id, email)
);

-- ---------- Billing ----------
create table public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  tenant_id                uuid not null unique references public.tenants(id) on delete cascade,
  plan_id                  uuid not null references public.plans(id) on delete restrict,
  provider                 text not null default 'internal',   -- internal | manual | <payment gateway>
  provider_customer_id     text,
  provider_subscription_id text,
  status                   public.subscription_status not null default 'active',
  current_period_start     timestamptz,
  current_period_end       timestamptz,
  cancel_at_period_end     boolean not null default false,
  grace_until              timestamptz,
  manual_reference         text,                                -- bank transfer / invoice reference
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create unique index subscriptions_provider_sub_uidx
  on public.subscriptions (provider, provider_subscription_id) where provider_subscription_id is not null;

create table public.payment_events (       -- webhook idempotency ledger
  id                uuid primary key default gen_random_uuid(),
  provider          text not null,
  provider_event_id text not null,
  event_type        text not null,
  tenant_id         uuid,
  payload           jsonb not null default '{}'::jsonb,
  status            text not null default 'received' check (status in ('received','processed','ignored','failed')),
  error             text,
  received_at       timestamptz not null default now(),
  processed_at      timestamptz,
  unique (provider, provider_event_id)
);

create table public.usage_monthly (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete cascade,
  period_start date not null,
  leads_count  int not null default 0,
  ai_calls     int not null default 0,
  emails_sent  int not null default 0,
  updated_at   timestamptz not null default now(),
  unique (tenant_id, period_start)
);

-- ---------- Audit & abuse protection ----------
create table public.audit_logs (
  id            uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  tenant_id     uuid,                       -- no FK: audit trail must survive tenant deletion
  action        text not null,
  target_type   text,
  target_id     text,
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index audit_logs_tenant_idx on public.audit_logs (tenant_id, created_at desc);

create table public.request_rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         int not null default 1,
  primary key (key, window_start)
);
