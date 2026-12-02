# SmartLead AI — Production Deployment Runbook

> See the complete step-by-step Vercel + GitHub + Supabase + Resend checklist in [`/DEPLOY.md`](../DEPLOY.md).

This runbook supplements `/DEPLOY.md` with Supabase `pg_cron` Vault scheduling, backup/restore drills, and non-PII platform admin inspection queries.

---

## 1. Separate Production Supabase & Security Checks

Never share a database or API keys between Dev/Preview and Production:
1. Provision a dedicated Production Supabase project and apply `supabase/migrations/202611200001` through `202611200007` (see `supabase/RUN_ALL.md`).
2. Run `supabase/verify.sql` (`overall_status = 'PASS'`) and `supabase/tests/audit.sql` in Production SQL Editor.
3. Follow [`/DEPLOY.md`](../DEPLOY.md) for Vercel Preview/Production environment variables, Supabase Auth Site URL & Redirect URLs, Resend DNS/SMTP, webhook URLs, `NEXT_PUBLIC_APP_URL` redeploy, rollback, and secret rotation.

---

## 2. Scheduler Setup (`/api/cron/reminders`)

`/api/cron/reminders` supports **both** `POST` (`pg_cron` + `pg_net`) and `GET` (Vercel Cron). Both paths require `Authorization: Bearer <CRON_SECRET>` and are idempotent (`claim_due_reminders` uses `FOR UPDATE SKIP LOCKED` and re-evaluates lead state before taking action).

- **Recommended for sub-daily reminder checks (e.g., every 15 minutes):** Use Supabase `pg_cron` + `pg_net` + **Supabase Vault** (never commit secrets in SQL):
  ```sql
  -- Run in Production SQL Editor after enabling pg_cron and pg_net extensions
  SELECT vault.create_secret('https://<your-production-domain>', 'smartlead_app_url');
  SELECT vault.create_secret('<your-production-cron-secret>', 'smartlead_cron_secret');

  SELECT cron.schedule(
    'smartlead-due-reminders-prod',
    '*/15 * * * *',
    $$
    SELECT net.http_post(
      url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'smartlead_app_url') || '/api/cron/reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'smartlead_cron_secret')
      ),
      body := '{}'::jsonb
    ) AS request_id;
    $$
  );
  ```

---

## 3. Backups & Restore Drill

- Verify your Supabase plan's backup tier in **Supabase Dashboard -> Database -> Backups** (Free plans do **not** include automatic daily backups; Pro/Team/Enterprise include daily backups and optional Point-in-Time Recovery).
- Before onboarding paying customers, perform one **restore test** into a temporary branch or staging project (`pg_dump` or Supabase Backup restore) and confirm `plans`, `tenants`, `leads`, and `run_security_self_audit()` pass.

---

## 4. Platform Admin SQL Runbook (Zero Lead PII)

Use only read-only metadata queries when checking tenant health—never query `leads.name`, `email`, `phone`, or `inquiry`:
```sql
-- Workspace usage & plan limits check (non-PII IDs and counts only)
SELECT
  t.id AS tenant_id,
  t.slug,
  p.code AS plan_code,
  s.status AS subscription_status,
  u.period_start,
  u.leads_count,
  u.ai_calls,
  (p.limits ->> 'leads_per_month')::integer AS leads_limit,
  (p.limits ->> 'ai_calls_per_month')::integer AS ai_limit
FROM public.tenants t
JOIN public.subscriptions s ON s.tenant_id = t.id
JOIN public.plans p ON p.id = s.plan_id
LEFT JOIN public.usage_monthly u
  ON u.tenant_id = t.id
 AND u.period_start = date_trunc('month', now() AT TIME ZONE 'UTC')::date
ORDER BY t.created_at DESC;
```
