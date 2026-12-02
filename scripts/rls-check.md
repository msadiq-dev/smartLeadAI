# Row-Level Security (RLS) & Database Security Verification Guide

This guide explains how to run the SQL RLS verification suite against a **development or staging** Supabase PostgreSQL database after all migrations have been applied, and what passing vs. failing output looks like.

> **Do not run destructive test scripts against a production database.** Use a clean dev/staging Supabase project, and apply all files in `supabase/migrations/` in numeric order first (see `supabase/RUN_ALL.md`).

---

## Script Mapping in This Repository

If you are following the numbered checklist that references `supabase/tests/006_rls_tests.sql`, note that the live database schema is defined in `supabase/migrations/002_tables.sql`, `003_functions_triggers.sql`, and `004_rls_policies.sql`:

1. **Live Schema & Functions (`supabase/migrations/002_tables.sql`, `003_functions_triggers.sql`, `004_rls_policies.sql`)** — Defines the 19 live `public` tables, RLS policies, and `SECURITY DEFINER` RPCs (`create_tenant_with_owner`, `tenant_dashboard_stats`, `consume_quota`, `hit_rate_limit`, `can_add_seat`, `claim_job`, `claim_due_jobs`, `complete_job`, `fail_job`, `list_retryable_jobs`, `sweep_dead_letters`, `erase_lead_personal_data`).
2. **Database Verification Script (`supabase/tests/006_rls_tests.sql`)** — Add the official `006` SQL verification script when provided, then run it with `psql` or the Supabase SQL Editor.
3. **Live Vitest Cross-Tenant Isolation Suite (`tests/rls/*.test.ts`)** — Exercises real Supabase Auth users (`ownerA`, `staffA`, `ownerB`, `outsider`, `anon`) against the live API/PostgREST layer.

---

## Option 1: Run via `psql` (Recommended)

Set your **development** database connection string (never commit credentials) and fail immediately on any assertion error using `ON_ERROR_STOP=1`:

```bash
export DATABASE_URL="postgresql://postgres:<DB_PASSWORD>@db.<DEV_PROJECT_REF>.supabase.co:5432/postgres?sslmode=require"

# Run the 006 SQL verification script once present:
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/006_rls_tests.sql
```

---

## Option 2: Run via Supabase Dashboard SQL Editor (No CLI Required)

1. Open your dev/staging project in the **Supabase Dashboard**.
2. Go to **SQL Editor -> New query**.
3. Paste the entire contents of **`supabase/tests/006_rls_tests.sql`** (once added) and click **Run**.

---

## Option 3: Run Live Cross-Tenant Behavioral RLS Tests (Vitest)

The SQL scripts verify catalog configuration (RLS flags, policies, role grants, `search_path`), while `tests/rls/*.test.ts` prove cross-tenant isolation using real JWT sessions:

```bash
export TEST_SUPABASE_URL="https://<DEV_PROJECT_REF>.supabase.co"
export TEST_SUPABASE_ANON_KEY="<DEV_ANON_KEY>"
export TEST_SUPABASE_SERVICE_ROLE_KEY="<DEV_SERVICE_ROLE_KEY>"

npm test -- tests/rls/
```

Windows PowerShell:

```powershell
$env:TEST_SUPABASE_URL="https://<DEV_PROJECT_REF>.supabase.co"
$env:TEST_SUPABASE_ANON_KEY="<DEV_ANON_KEY>"
$env:TEST_SUPABASE_SERVICE_ROLE_KEY="<DEV_SERVICE_ROLE_KEY>"
npm test -- tests/rls/
```

---

## What a PASS Looks Like

### 1. Live Schema Verification (`002`, `003`, `004` + `006_rls_tests.sql`)
- Every table in `public` (`tenants`, `tenant_members`, `profiles`, `plans`, `subscriptions`, `usage_monthly`, `request_rate_limits`, `lead_forms`, `leads`, `lead_ai_analyses`, `lead_notes`, `automation_settings`, `automation_jobs`, `automation_logs`, `business_knowledge`, `email_messages`, `suppression_list`, `audit_logs`, `payment_events`) has `rls_enabled = true`.
- Only `plans` (`SELECT`) has an `anon` policy; all tenant tables restrict client access to scoped `authenticated` policies.
- Internal tables (`request_rate_limits`, `usage_monthly`, `automation_jobs`, `suppression_list`, `payment_events`) lock out client mutations (`service_role` only).
- Every `SECURITY DEFINER` function (`create_tenant_with_owner`, `tenant_dashboard_stats`, `consume_quota`, `hit_rate_limit`, `can_add_seat`, `claim_job`, `claim_due_jobs`, `complete_job`, `fail_job`, `list_retryable_jobs`, `sweep_dead_letters`, `erase_lead_personal_data`) pins `search_path = public, pg_temp`, and server-only RPCs revoke `EXECUTE` from `public`, `anon`, and `authenticated`.

### 3. What a FAIL Looks Like
`psql` exits non-zero (with `ON_ERROR_STOP=1`) or SQL Editor shows a red error banner such as:
- `ERROR: SECURITY AUDIT FAILED: Public tables without RLS enabled: <table_name>`
- `ERROR: SECURITY AUDIT FAILED: SECURITY DEFINER functions without pinned search_path: <fn>`
- `ERROR: SECURITY AUDIT FAILED: Restricted functions callable by unauthorized roles: <fn>`
- `ERROR: SECURITY AUDIT FAILED: Unexpected anon/public RLS policies found: <table>.<policy>`
- Or `verify.sql` Result 5 displays `overall_status = 'FAIL'` with non-`(none)` values in `tables_missing_rls` or `definer_functions_missing_search_path`.
