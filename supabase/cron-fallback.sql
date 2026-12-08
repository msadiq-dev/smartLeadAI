-- SmartLead AI — Supabase pg_cron + pg_net Fallback Scheduler
-- Use this when deploying on Vercel Hobby (where vercel.json crons are limited to 1/day)
-- or whenever you want database-driven 10-minute cron execution.
--
-- Prerequisites in Supabase Dashboard -> Database -> Extensions:
--   1. Enable `pg_cron`
--   2. Enable `pg_net`
--   3. Enable `supabase_vault` (enabled by default on Supabase projects)
--
-- IMPORTANT: Replace `https://YOUR_PRODUCTION_DOMAIN` and `YOUR_CRON_SECRET` before running.
-- Store secrets in Supabase Vault so `CRON_SECRET` is never embedded in pg_cron job command logs.

-- 1. Enable required extensions
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Store the production endpoint URL and CRON_SECRET in Supabase Vault
--    (Skip or use vault.update_secret if these names already exist.)
SELECT vault.create_secret(
  'https://YOUR_PRODUCTION_DOMAIN/api/cron/process-jobs',
  'smartlead_cron_url',
  'SmartLead AI production cron worker URL'
);

SELECT vault.create_secret(
  'YOUR_CRON_SECRET',
  'smartlead_cron_secret',
  'Bearer secret matching CRON_SECRET env var in Vercel'
);

-- 3. Remove any previous version of the job before scheduling
SELECT cron.unschedule('smartlead-process-jobs')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'smartlead-process-jobs'
);

-- 4. Schedule worker execution every 10 minutes via pg_net HTTP GET
SELECT cron.schedule(
  'smartlead-process-jobs',
  '*/10 * * * *',
  $$
  SELECT net.http_get(
    url := (
      SELECT decrypted_secret
      FROM vault.decrypted_secrets
      WHERE name = 'smartlead_cron_url'
      LIMIT 1
    ),
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (
        SELECT decrypted_secret
        FROM vault.decrypted_secrets
        WHERE name = 'smartlead_cron_secret'
        LIMIT 1
      )
    ),
    timeout_milliseconds := 10000
  );
  $$
);

-- 5. Verification queries (run manually to inspect execution history):
-- SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'smartlead-process-jobs';
-- SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
-- SELECT id, status_code, error_msg, created FROM net._http_response ORDER BY created DESC LIMIT 10;
