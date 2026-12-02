# Security Walkthrough

This document summarizes the security review and hardening applied across `src/app/api/` and `src/lib/` in **SmartLead AI**, alongside the unit and API test verification results.

# Security Summary

- **Dependency Audit (`bun audit`):** Checked 498 installed packages and found **0 known vulnerabilities**.
- **Client/Server Secret & Admin Client Boundary:** Every usage of `createAdminClient()` is restricted to Next.js Server Components, API route handlers, Server Actions, and `server-only` modules. Zero `'use client'` modules import `@/lib/supabase/admin`, `@/lib/supabase/server`, `@/lib/env.server`, or `@/lib/security/turnstile`.
- **HTML Injection Surface:** Zero raw HTML injection sinks (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`) exist in `src/`.
- **Constant-Time Secret & Signature Comparisons:** Added `safeEqual` (fixed 32-byte SHA-256 digests + `crypto.timingSafeEqual`) in `src/lib/security/safe-equal.ts`, and updated `src/lib/security/cron-auth.ts` and `src/lib/billing/provider.ts` to compare webhook HMACs and Bearer tokens without length or prefix timing leaks. Added HMAC-SHA256 `signUnsubscribeToken` / `verifyUnsubscribeToken` in `src/lib/security/unsubscribe-token.ts` using `safeEqual` and strict timestamp expiration checks.
- **Internal Worker Endpoints & Authentication Fail-Closed Checks:** Added `POST /api/internal/reminders/claim` and `POST /api/internal/reminders/complete` (`src/lib/reminders/internal-handler.ts`), enforcing `CRON_SECRET` Bearer authentication before body parsing, Zod UUID/outcome validation, `not_claimable` conflict safety, `tenant_id` scoping on updates, idempotent completion, and `Cache-Control: no-store`. Added missing `isPublicEnvConfigured()` fail-closed `503` checks before default Supabase calls in `src/lib/workspace/invite-handler.ts` and `src/app/api/workspace/members/[userId]/route.ts`.
- **Tenant Scoping & Provider Verification:** Enforced `tenant_id` predicates on all `automation_jobs` updates in `src/lib/reminders/cron-service.ts`, verified signed webhook payloads match the expected `BillingProvider` name in `src/lib/billing/provider.ts`, and mapped foreign-key `23503` violations cleanly to HTTP `400` in `src/lib/billing/webhook-handler.ts`.
- **Log Redaction & Sanitized Error Responses:** Expanded `src/lib/observability/logger.ts` to normalize key names (stripping `-` and `_` case-insensitively) so camelCase and snake_case secrets/PII are always redacted alongside `whsec_` and full JWT substrings. Replaced raw database error strings and missing env var hints with generic client responses and structured error-code logging across `src/lib/ai/service.ts`, `src/lib/billing/provider.ts`, `src/lib/csv/import-service.ts`, `src/lib/admin/actions-handler.ts`, `src/lib/workspace/settings-handlers.ts`, `src/lib/workspace/team-handler.ts`, and `src/lib/workspace/invite-handler.ts`.
- **Validation, Cache Control & Error Tracking:** Added Zod `previewOptionsSchema`, `export const dynamic = 'force-dynamic'`, `Cache-Control: no-store`, and `getErrorMonitor().captureException(...)` on `/api/leads/import/preview` and `/api/leads/import/commit`, plus `force-dynamic` and `Cache-Control: no-store` on webhook, cron, member invite, member update/delete, and public intake routes.

## PoC Verification

All verification checks below were executed locally against TypeScript/Vitest test suites and Next.js build tooling (no live hosted Supabase PostgreSQL instance is connected in this environment, so live database RLS tests report skipped and SQL RLS scripts remain unexecuted against a live database):

1. **Vitest Unit & Internal API Tests (`npm test`):**
   - `tests/unit/security-and-core.test.ts` verifies:
     - Zod env schemas (`parsePublicEnv`, `parseServerCoreEnv`, `parseCronEnv`, `parsePaymentWebhookEnv`, `parseUnsubscribeTokenEnv`, `parseGeminiEnv`, `parseTurnstileEnv`, tunables) and rejection of `NEXT_PUBLIC_` secrets.
     - `safeEqual` constant-time behavior across equal, mismatched, prefix-truncated, UTF-8, and nullish values.
     - `signUnsubscribeToken` & `verifyUnsubscribeToken` across valid tokens, tampered payloads, tampered HMAC signatures, wrong secrets, malformed formats, and expired tokens.
     - CSV formula neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`, leading whitespace) and RFC-4180 export escaping.
     - Deterministic AI post-processing safety checks (`rawValid`, low confidence `< 0.7`, flagged intents, sensitive keywords, prompt injection defense, localized holding replies, and `new -> ai_qualified` transition guard).
     - Quota helpers (`readCanonicalPlanLimit`, `tryReadCanonicalPlanLimit`, `readSeatLimit`, `readCsvExportEnabled`, `isLeadOverQuota`, `getTenantMonthlyLeadQuota`, `isWorkspaceMonthlyLeadsOverQuota`).
   - `tests/unit/internal-api.test.ts` verifies HTTP route handlers and core worker logic for `/api/internal/reminders/claim` and `/api/internal/reminders/complete`:
     - Returns `401` with `Cache-Control: no-store` when missing, non-Bearer, invalid Bearer token, or unset `CRON_SECRET`.
     - Returns `200 { ok: false, reason: 'not_claimable' }` when a job is missing, already `processing`/`done`, or mismatched on `tenantId`.
     - Atomically claims `pending -> processing` once and returns `{ ok: true, idempotent: false }` on first completion and `{ ok: true, idempotent: true }` on repeat completion calls without extra database writes.
2. **Database RLS Documentation (`scripts/rls-check.md`):**
   - Documents exact `psql` and Supabase SQL Editor instructions, script mapping (`supabase/006_rls_tests.sql` alongside `supabase/tests/audit.sql`, `supabase/verify.sql`, and `tests/rls/*.test.ts`), and expected pass/fail indicators.
3. **Secret Scan & Production Build/Lint (`npm run check:secrets`, `next build`, `eslint` + `tsc --noEmit`):**
   - Verified zero tracked secrets, zero compile/type errors, and clean ESLint pass.
