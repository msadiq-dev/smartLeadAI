# SmartLead AI — Security Review (Milestone 6 Pilot Hardening)

This document records the technical security audit, personal data flows, `service_role` inventory, HTTP hardening controls, and residual risks prior to onboarding pilot agencies.

---

## 1. Automated Security Audit Gates

1. **PostgreSQL Schema, RLS & Function Audit (`supabase/verify.sql` + `supabase/tests/audit.sql` + `public.run_security_self_audit()`):**
   - Verifies **every table in `public`** has `relrowsecurity = true`.
   - Verifies **no RLS policy** grants access to `anon` or `public` on any tenant or sensitive table (only catalog table `public.plans` permits read-only `SELECT` for `anon` via `plans_select_anon_active`, separated cleanly in `202611200002`).
   - Verifies `INSERT` and `UPDATE` policies enforce `WITH CHECK` (including `lead_events_insert_member` verifying same-tenant `lead_id` ownership in `202611200003`).
   - Verifies **every `SECURITY DEFINER` function** pins `SET search_path = public, pg_temp` (including trigger helper `public.prevent_tenant_id_change()` in `202611200001`).
   - Verifies helper/workspace/trigger/user-facing functions revoke `anon`/`PUBLIC` `EXECUTE`, and server-only RPCs (`check_rate_limit`, `increment_usage_monthly`, `reserve_ai_call`, `record_ai_usage_metrics`, `claim_due_reminders`, `run_security_self_audit`) grant `EXECUTE` only to `service_role`.
   - Live integration suite (`tests/rls/*.test.ts`), `supabase/verify.sql`, and `supabase/tests/audit.sql` must be executed by the operator against a live Supabase project (none run automatically without live credentials).

2. **Client Bundle Secret Scan (`scripts/check-bundle-secrets.mjs` / `npm run check:secrets`):**
   - Scans `.next/static` after `npm run build` for forbidden secret names (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `TURNSTILE_SECRET_KEY`, `CRON_SECRET`), `service_role`, and any runtime secret values set in the build environment.

3. **No-PII Server Logging Verification (`src/lib/observability/logger.ts` + `tests/unit/milestone6.test.ts`):**
   - Server code routes logging through `logServerEvent()` / `NoopErrorMonitor`, which strips `email`, `phone`, `inquiry`, `suggested_reply`, `rawBody`, `body`, `question`, `answer`, `name`, `password`, and `token`.
   - Unit test source scan verifies no raw `console.(log|info|warn|error)` calls exist in server modules outside `logger.ts`.

---

## 2. Personal Data Flow

| Stage | Data Collected / Sent | Storage / Processor | Access Boundary |
| :--- | :--- | :--- | :--- |
| Hosted public form (`/f/[publicFormId]` -> `POST /api/public/leads`) | Lead name, email and/or phone, inquiry text, preferred language, consent checkbox timestamp, Cloudflare Turnstile token | Next.js Route Handler -> Cloudflare Turnstile verify API -> Supabase Postgres (`leads`, `lead_events`, `usage_monthly`) | Anonymous visitors cannot `SELECT` any table; writes occur after Turnstile, body limit, burst + per-IP daily (`20/day`) caps, and origin checks pass. Above `200`/tenant/day, valid leads still save with `ai_status = 'limit_reached'` & `daily_cap_exceeded = true` (Decision 8). |
| Agency CRM & CSV Import (`/leads`, `/leads/import`) | Lead contact & inquiry details uploaded or entered by agency staff | Authenticated Next.js Server Actions/Routes -> Supabase Postgres (`leads`, `import_jobs`) | Tenant-isolated via Supabase Auth session + PostgreSQL RLS (`is_tenant_member(tenant_id)`). `tenant_id` is immutable on update. |
| AI Qualification & Drafts (`src/lib/ai/service.ts`) | Agency's **approved** `business_knowledge` items, lead first name/name, inquiry text, preferred language (**email and phone are excluded**) | Next.js Server -> Google Gemini API (`@google/genai`) -> `lead_ai_analyses` | Server-only API key (`GEMINI_API_KEY`); atomic monthly quota check (`reserve_ai_call`) + daily manual cap (`50/day/tenant`). `E2E_MOCK_AI` is hard-blocked in production (`src/instrumentation.ts`, `mock-guard.ts`, `/api/health/deep`). |
| Reply Delivery | Edited draft text + target contact | Local staff device (`navigator.clipboard`, `mailto:`, `https://wa.me/<digits>?text=...`) | Human review & manual click required; `automation_settings.auto_send_enabled` is DB-constrained to `false`. |
| Owner Export & Deletion | Full workspace lead CSV (`GET /api/leads/export`) or workspace delete (`deleteWorkspaceAction`) | Streaming Next.js Route / Server Action -> Supabase Postgres + `audit_logs` | Rejects client `tenantId` overrides; re-verifies active `owner` via user's own RLS client before `service_role` calls; CSV cells pass through `neutralizeCsvExportCell`; deletion writes non-PII `audit_logs` (`tenant_id = null`) only after cascade delete succeeds. |

---

## 3. Complete Inventory of `createAdminClient()` (`service_role`) Usages

`createAdminClient()` is imported from `src/lib/supabase/admin.ts` (guarded by `import 'server-only'`) and is ONLY used where client RLS intentionally blocks direct access or no user session exists:

1. **`src/app/api/public/leads/route.ts` & `src/app/(public-form)/f/[publicFormId]/page.tsx`**:
   - *Why needed:* Unauthenticated visitors submitting or viewing `/f/[publicFormId]` have no Supabase Auth session, and `public_forms` has zero `anon` SELECT policies so form IDs cannot be enumerated. Looks up a single form by exact opaque `public_form_id`.
2. **`src/lib/leads/intake.ts` (`processLeadIntake`)**:
   - *Why needed:* Invoked both from public form intake (anonymous, `dbClient` omitted) and authenticated CRM actions (`dbClient` passed for `leads`/`lead_events`, while `adminClient` calls `increment_usage_monthly`, which is `service_role`-only so clients cannot tamper with billing usage counters).
3. **`src/lib/csv/import-service.ts` (`getTenantMonthlyLeadQuota` & `commitCsvImport`)**:
   - *Why needed:* Reads `usage_monthly` (zero client RLS policies) and increments `leads_count` via `increment_usage_monthly` (`service_role`-only RPC) after verifying the authenticated caller's membership and `role` via RLS.
4. **`src/lib/ai/service.ts` (`qualifyLeadWithAi`)**:
   - *Why needed:* Runs both inside `after()` after public form intake (no user session) and from manual trigger; reserves AI quota via `reserve_ai_call`, records token metrics via `record_ai_usage_metrics`, and writes `lead_ai_analyses` (no client `INSERT` policy so clients cannot forge AI audit trails). All queries are strictly filtered by verified `tenantId` and `leadId`.
5. **`src/lib/ai/queries.ts` (`getAiUsageSummary`)**:
   - *Why needed:* Reads `usage_monthly.ai_calls` (zero client RLS policies) strictly filtered by the authenticated user's verified `tenantId`.
6. **`src/lib/reminders/queries.ts` (`getWorkspaceUsageAndTeam`)**:
   - *Why needed:* Reads `usage_monthly` strictly filtered by verified `tenantId` for the `/settings/workspace` usage meters.
7. **`src/lib/reminders/cron-service.ts` (`runDueRemindersCronBatch`)**:
   - *Why needed:* Executed by `/api/cron/reminders` (authenticated via `CRON_SECRET`, no user session) to call `claim_due_reminders` (`service_role`-only RPC) and update claimed jobs/leads.
8. **`src/lib/rate-limit/supabase-limiter.ts` (`SupabaseRateLimiter`)**:
   - *Why needed:* `rate_limits` has zero client RLS policies; calls `check_rate_limit` (`service_role`-only RPC) to enforce IP/user/tenant rate caps.
9. **`src/actions/forms.ts` (`updatePublicFormAction`)**:
   - *Why needed:* Updates `public_forms` via authenticated RLS client, then writes a non-PII event to `audit_logs` (which intentionally forbids client `INSERT` via RLS so users cannot forge audit history).
10. **`src/app/api/leads/export/route.ts` & `src/actions/workspace.ts` (`deleteWorkspaceAction`)**:
    - *Why needed:* After verifying active `owner` role via RLS/workspace context: (a) writes non-PII `audit_logs` records (`leads.exported` / `workspace.deleted`), and (b) executes `DELETE FROM tenants WHERE id = tenantId` because `tenants` intentionally has no client `DELETE` policy (requiring typed `slug` confirmation in `deleteWorkspaceAction` before cascade delete).
11. **`src/app/api/health/deep/route.ts`**:
    - *Why needed:* Behind `CRON_SECRET` Bearer auth; executes a non-PII `SELECT id, limits FROM plans LIMIT 10` connectivity & canonical-limit check without returning any tenant or lead data.

---

## 4. Residual Risks & Pilot Mitigations

1. **Draft Legal Policies:** `/privacy` and `/terms` are clearly marked *"Draft: must be reviewed by a qualified advisor before launch"* and must be reviewed with legal counsel and updated with final retention windows before general public launch.
2. **Client-Side Turnstile Widget Script:** CSP includes `'unsafe-inline'` in `script-src`/`style-src` for Next.js hydration and Turnstile widget compatibility (`frame-ancestors 'none'` and `object-src 'none'` remain strictly enforced).
3. **WhatsApp / Email Client Delivery:** Replies open on the agent's own WhatsApp/email client; SmartLead AI logs the click event (`whatsapp_click` / `mailto_click` / `copy_reply`) rather than external delivery receipts.
4. **Error Monitoring:** `NoopErrorMonitor` emits sanitized JSON logs to Vercel runtime logs without sending PII to external trackers; plug in a vendor adapter inside `src/lib/observability/monitor.ts` if external alerting is desired post-pilot.
