# SmartLead AI — Production & Preview Deployment Checklist

Follow this exact order to deploy **SmartLead AI** to **Vercel** + **Supabase** + **Cloudflare Turnstile** + **Resend**.

---

## Step 1: Pre-Flight Code & Database Checks

1. Verify local build, typecheck, tests, and bundle secret scan pass:
   ```bash
   npm run lint
   npm test
   npm run build
   npm run check:secrets
   ```
2. Create **separate** Supabase projects for **Preview/Staging** and **Production** (never share database instances or secret keys across environments).
3. In your Production Supabase Dashboard -> **SQL Editor**, apply all migration files in `supabase/migrations/` in exact numeric order (`202611200001` through `202611200007`), then run:
   - `supabase/verify.sql` -> confirm Result 5 shows `overall_status = 'PASS'`.
   - `supabase/tests/audit.sql` -> confirm all security assertions pass.

---

## Step 2: Confirm `.gitignore` & Push to GitHub

1. Confirm `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.*.local`, `*.pem`, and `*.key` are ignored by `.gitignore`, while `.env.example` and `.env.local.example` (names only, no values) remain tracked:
   ```bash
   git status --ignored
   ```
2. Commit and push your clean repository to GitHub:
   ```bash
   git add -A
   git commit -m "Prepare deployment configuration and health checks"
   git push origin main
   ```

---

## Step 3: Import Repository in Vercel

1. Open **Vercel Dashboard -> Add New... -> Project**.
2. Select your GitHub repository and click **Import**.
3. Keep the default **Next.js** framework preset (`npm run build` / `.next`), Node.js `20.x` or `22.x`, and root directory `./`.
4. Do **not** skip Step 4 below — configure all environment variables before relying on the first live deployment (Next.js embeds `NEXT_PUBLIC_*` at build time).

---

## Step 4: Add Every Environment Variable in Vercel (Production & Preview)

In **Vercel -> Project Settings -> Environment Variables**, add each variable separately for **Production** and **Preview**. Never check the **Production** scope for test/preview flags.

### Core & Integration Variables

| Variable Name | Secret? | Required? | Preview Scope | Production Scope |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | **No** (Public) | Yes | Preview/Staging Supabase Project URL | Production Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)* | **No** (Public) | Yes | Preview Supabase anon/publishable key | Production Supabase anon/publishable key |
| `NEXT_PUBLIC_APP_URL` | **No** (Public) | Yes | `https://<your-preview-alias-or-domain>` | `https://<your-production-domain>` *(update & redeploy in Step 8)* |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | **No** (Public) | Yes in Prod (optional in dev) | Turnstile Preview widget site key | Turnstile Production widget site key *(bound to prod domain)* |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | **No** (Public) | Optional | Support inbox for `/privacy` & `/terms` | Support inbox for `/privacy` & `/terms` |
| `SUPABASE_SERVICE_ROLE_KEY` *(or `SUPABASE_SECRET_KEY`)* | **YES (Secret)** | Yes | Preview Supabase service-role / secret key | Production Supabase service-role / secret key |
| `GEMINI_API_KEY` | **YES (Secret)** | Yes (for AI) | Preview Gemini API key | Dedicated Production Gemini API key |
| `GEMINI_MODEL` | **No** (Config) | Yes (for AI) | Active Gemini model ID | Active Gemini model ID |
| `TURNSTILE_SECRET_KEY` | **YES (Secret)** | Yes (for forms) | Preview Turnstile secret key | Production Turnstile secret key |
| `CRON_SECRET` | **YES (Secret)** | Yes | Random 32-byte hex (`openssl rand -hex 32`) | Separate random 32-byte hex (`openssl rand -hex 32`) |
| `PAYMENT_WEBHOOK_SECRET` | **YES (Secret)** | Yes when hosted billing webhook active | Preview webhook HMAC secret (min 16 chars) | Production webhook HMAC secret (min 16 chars) |
| `UNSUBSCRIBE_TOKEN_SECRET` | **YES (Secret)** | Yes when signed unsubscribe links active | Preview HMAC secret (min 16 chars) | Production HMAC secret (min 16 chars) |
| `BILLING_PROVIDER` | **No** (Config) | Optional (`manual` default) | `manual` or `gateway` | `manual` or `gateway` |
| `BILLING_BANK_NAME` | **No** (Config) | Optional (`manual` billing) | Test bank details (if needed) | Agency manual payment bank name |
| `BILLING_BANK_ACCOUNT_TITLE` | **No** (Config) | Optional (`manual` billing) | Test account title | Production account title |
| `BILLING_BANK_ACCOUNT_NUMBER` | **No** (Config) | Optional (`manual` billing) | Test account number | Production account number |
| `BILLING_BANK_IBAN` | **No** (Config) | Optional (`manual` billing) | Test IBAN | Production IBAN |
| `BILLING_BANK_INSTRUCTIONS` | **No** (Config) | Optional (`manual` billing) | Optional transfer notes | Production transfer verification notes |

### Optional Pricing & Rate-Limit Tunables (Server-only, Optional)

| Variable Name | Secret? | Default |
| --- | --- | --- |
| `AI_INPUT_PRICE_PER_MTOK_MINOR` / `AI_OUTPUT_PRICE_PER_MTOK_MINOR` | **No** (Server config) | Unset (`null` cost estimate) |
| `AI_TIMEOUT_MS` / `AI_MAX_OUTPUT_TOKENS` | **No** (Server config) | `20000` / `2048` |
| `AI_MANUAL_RATE_LIMIT` / `AI_MANUAL_RATE_WINDOW_SECONDS` | **No** (Server config) | `15` / `60` |
| `AI_MANUAL_DAILY_CAP` / `AI_MANUAL_DAILY_WINDOW_SECONDS` | **No** (Server config) | `50` / `86400` |
| `PUBLIC_INTAKE_MAX_BYTES` | **No** (Server config) | `16384` |
| `PUBLIC_INTAKE_BURST_LIMIT` / `PUBLIC_INTAKE_BURST_WINDOW_SECONDS` | **No** (Server config) | `5` / `60` |
| `PUBLIC_DAILY_IP_CAP` / `PUBLIC_DAILY_TENANT_CAP` / `PUBLIC_DAILY_CAP_WINDOW_SECONDS` | **No** (Server config) | `20` / `200` / `86400` |
| `CSV_MAX_FILE_BYTES` / `CSV_MAX_DATA_ROWS` / `CSV_MAX_COLUMNS` / `CSV_MAX_CELL_LENGTH` | **No** (Server config) | `2097152` / `500` / `30` / `4000` |
| `CSV_IMPORT_PREVIEW_RATE_LIMIT` / `CSV_IMPORT_COMMIT_RATE_LIMIT` / `CSV_IMPORT_RATE_WINDOW_SECONDS` | **No** (Server config) | `20` / `10` / `60` |
| `CSV_EXPORT_BATCH_SIZE` / `CSV_EXPORT_RATE_LIMIT` / `CSV_EXPORT_RATE_WINDOW_SECONDS` | **No** (Server config) | `500` / `5` / `600` |
| `WORKSPACE_DELETE_RATE_LIMIT` / `WORKSPACE_DELETE_RATE_WINDOW_SECONDS` | **No** (Server config) | `5` / `600` |

### Non-Production Only Flags (**NEVER SET IN PRODUCTION**)

| Variable Name | Secret? | Preview Scope | Production Scope |
| --- | --- | --- | --- |
| `E2E_MOCK_AI` | **No** (Test flag) | Optional (`1` in isolated CI only) | **MUST BE UNSET** (app refuses boot & fails `/api/health/deep` if set) |
| `ALLOW_PREVIEW_FRAMING` | **No** (Preview flag) | Optional (`1` only if embedded in preview iframe) | **MUST BE UNSET** (app refuses boot & enforces `X-Frame-Options: DENY` + `frame-ancestors 'none'`) |

---

## Step 5: Set Supabase Auth Site URL & Redirect URLs

1. Open **Production Supabase Dashboard -> Authentication -> URL Configuration**.
2. Set **Site URL** to your Vercel Production URL (or attached custom domain):
   - `https://<your-production-domain>`
3. Add **Redirect URLs**:
   - `https://<your-production-domain>/auth/callback`
   - Do **not** leave `http://localhost:3000` or wildcard `*.vercel.app` URLs in Production.
4. *(Preview Project)* On your separate **Preview/Staging** Supabase project, set **Site URL** to your Preview URL and add `https://<your-preview-domain>/auth/callback`.

---

## Step 6: Add Resend Domain DNS Records & Custom SMTP

1. Open **Resend Dashboard -> Domains -> Add Domain** (for example, `mail.<your-production-domain>` or `<your-production-domain>`).
2. Copy the DNS records provided by Resend into your DNS provider (Cloudflare / Route53 / Namecheap):
   - **DKIM** (`TXT` or `CNAME` record(s) under `_domainkey`)
   - **SPF** (`TXT` record for the sending subdomain / root `v=spf1 include:... ~all`)
   - **MX** (bounce return-path MX record provided by Resend)
   - **DMARC** (`TXT` record at `_dmarc.<your-domain>`, e.g., `v=DMARC1; p=quarantine; rua=mailto:dmarc@<your-domain>`)
3. Click **Verify DNS Records** in Resend until status shows **Verified**.
4. Create a scoped **Resend API key** (`Sending access` for your verified domain).
5. Open **Production Supabase Dashboard -> Authentication -> SMTP Settings -> Enable Custom SMTP**:
   - **Host:** `smtp.resend.com`
   - **Port:** `465` (TLS) or `587` (STARTTLS)
   - **Username:** `resend`
   - **Password:** `<your-resend-api-key>`
   - **Sender email / name:** `<no-reply@your-verified-domain>` / `SmartLead AI`
6. Update **Authentication -> Emails** templates so confirmation and reset links route cleanly via `{{ .SiteURL }}/auth/callback`.

---

## Step 7: Add Payment & Resend Webhook URLs

1. **Payment Webhook URL** (if `BILLING_PROVIDER=gateway` or hosted checkout is active):
   - Endpoint URL: `https://<your-production-domain>/api/webhooks/payments`
   - Signing header: HMAC-SHA256 signature computed with `PAYMENT_WEBHOOK_SECRET` (verified by `src/lib/billing/provider.ts` & `src/app/api/webhooks/payments/route.ts`).
2. **Resend Webhook URL** (delivery, bounce, complaint events):
   - In **Resend Dashboard -> Webhooks -> Add Webhook**, select events `email.bounced`, `email.complained`, `email.delivered`, and point it at your Resend webhook endpoint URL (`https://<your-production-domain>/api/webhooks/resend`).
   - Note: `src/app/api/webhooks/payments/route.ts` is active today; if you wire automated bounce ingestion from Resend into `email_suppressions`, deploy the `/api/webhooks/resend` route handler with Svix/Resend signature verification and record its signing secret in Vercel before enabling live deliveries on that URL.

---

## Step 8: Set `NEXT_PUBLIC_APP_URL` to Production URL & Redeploy

1. Attach your final custom domain in **Vercel -> Project Settings -> Domains** and verify TLS certificate issuance.
2. Ensure Cloudflare Turnstile widget **Hostnames** include both `<your-production-domain>` and (if applicable) your `.vercel.app` preview/alias domain.
3. Confirm `NEXT_PUBLIC_APP_URL` in **Vercel -> Environment Variables (Production)** matches the exact canonical origin (`https://<your-production-domain>`, **no trailing slash**).
4. Go to **Vercel -> Deployments -> Latest Production Deployment -> ... -> Redeploy** so Next.js rebuilds client bundles with the finalized `NEXT_PUBLIC_APP_URL` and security CSP origin.

---

## Step 9: Post-Deploy Verification

Run these checks immediately after the redeploy finishes:

1. **Public Health Endpoint (`/api/health`):**
   ```bash
   curl -i https://<your-production-domain>/api/health
   ```
   Confirm `HTTP 200`, `Cache-Control: no-store`, and JSON containing `{ "ok": true, "status": "ok", "version": "<app-version>", ... }` with **zero secrets**.
2. **Deep Health Endpoint (`/api/health/deep`):**
   - Unauthenticated `GET /api/health/deep` -> `401 Unauthorized`.
   - `GET /api/health/deep` with `Authorization: Bearer <CRON_SECRET>` -> `200` with `components: { config: "ok", database: "ok", plans: "ok" }`.
3. **Security Headers Check:**
   - `curl -sI https://<your-production-domain>/` confirms:
     - `Content-Security-Policy` (allows `'self'`, Turnstile `https://challenges.cloudflare.com`, Supabase `https://*.supabase.co`, `frame-ancestors 'none'`, `object-src 'none'`)
     - `X-Content-Type-Options: nosniff`
     - `Referrer-Policy: strict-origin-when-cross-origin`
     - `X-Frame-Options: DENY`
     - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
   - `/login`, `/dashboard`, and `/f/<publicFormId>` include `X-Robots-Tag: noindex, nofollow, noarchive`.
4. **End-to-End Smoke:**
   - Sign up / sign in redirects to `https://<your-production-domain>/auth/callback` and lands inside the app.
   - Public form `/f/<publicFormId>` renders Turnstile without CSP console errors and accepts a valid submission.

---

## Step 10: How to Roll Back a Bad Deployment in Vercel

1. Open **Vercel Dashboard -> Your Project -> Deployments**.
2. Locate the last verified healthy **Production** deployment (check its commit SHA and timestamp).
3. Click the **`...` menu** on that healthy deployment and select **Instant Rollback**.
4. Confirm the rollback; Vercel immediately re-routes Production traffic to the previous immutable build output (takes a few seconds, no rebuild wait).
5. Verify recovery with `curl -i https://<your-production-domain>/api/health` and `/api/health/deep`.
6. **Important notes:**
   - Rolling back a Vercel deployment restores code and the `NEXT_PUBLIC_*` values baked into that earlier build, **not** database schema changes or updated server environment variables.
   - If the bad deploy also included an additive migration, leave the database schema backward-compatible or deploy a forward-fix SQL migration rather than dropping columns while rolling back code.

---

## Step 11: How to Rotate Each Secret (Zero Downtime)

Rotate secrets one at a time and always **redeploy before revoking the old key** so active serverless functions never hit an authentication gap:

1. **`SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY`:**
   - In **Supabase Dashboard -> Settings -> API** (or **API Keys**), create/generate a new secret key.
   - Update `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) in **Vercel -> Environment Variables**, then **Redeploy**.
   - Confirm `GET /api/health/deep` (with `CRON_SECRET`) returns `200`, then revoke/delete the old Supabase secret key.
2. **`NEXT_PUBLIC_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`:**
   - Generate a new anon/publishable key in Supabase Dashboard.
   - Update `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel and **Redeploy** (required so browser bundles inline the new key).
   - Verify login and SSR pages work, then revoke the old publishable key in Supabase.
3. **`GEMINI_API_KEY`:**
   - Create a new Production API key in **Google AI Studio** (`https://aistudio.google.com/apikey`).
   - Update `GEMINI_API_KEY` in Vercel -> **Redeploy**.
   - Test a manual AI lead qualification in the app, then delete the old key in Google AI Studio.
4. **`TURNSTILE_SECRET_KEY`:**
   - In **Cloudflare Dashboard -> Turnstile -> Widget -> Settings**, rotate the widget secret.
   - Update `TURNSTILE_SECRET_KEY` in Vercel -> **Redeploy**.
   - Submit a test inquiry on `/f/<publicFormId>` to verify challenge verification succeeds.
5. **`CRON_SECRET`:**
   - Generate a new secret: `openssl rand -hex 32`.
   - Update `CRON_SECRET` in Vercel -> **Redeploy**.
   - Update the matching secret in your cron caller (**Supabase Vault** `smartlead_cron_secret` or Vercel Cron config).
   - Verify `GET /api/health/deep` succeeds `200` with the new Bearer token and rejects `401` with the old token.
6. **`PAYMENT_WEBHOOK_SECRET`:**
   - Update/roll the signing secret in your payment gateway dashboard first (or note the grace secret if supported).
   - Update `PAYMENT_WEBHOOK_SECRET` in Vercel -> **Redeploy**, then send a test webhook event to `/api/webhooks/payments` and confirm signature validation passes (`200`) while unsigned/old-secret requests fail (`401`).
7. **`UNSUBSCRIBE_TOKEN_SECRET`:**
   - Generate a new secret (`openssl rand -hex 32`), update `UNSUBSCRIBE_TOKEN_SECRET` in Vercel -> **Redeploy**.
   - Note: rotating `UNSUBSCRIBE_TOKEN_SECRET` invalidates previously minted one-click unsubscribe tokens immediately; schedule rotation during a low-send window or after a full email campaign cycle.
8. **Resend SMTP / API Key:**
   - In **Resend Dashboard -> API Keys**, create a new domain-scoped sending key.
   - Update the SMTP password in **Supabase Dashboard -> Authentication -> SMTP Settings** (and any Resend env secret in Vercel if configured, followed by a redeploy).
   - Send a test signup/reset email, confirm delivery, then revoke the old key in Resend.
