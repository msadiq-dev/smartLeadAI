# SmartLead AI — Local, AI Studio Preview & Vercel Setup Guide

## 1. Environment Files (`.env`, `.env.example`, `.env.local`)

- `.env`: Contains **only** non-secret shared defaults (`NEXT_PUBLIC_APP_URL="http://localhost:3000"`). Never put keys, tokens, or passwords in `.env`.
- `.env.example`: Tracked template documenting all required and optional variable names with zero secrets.
- `.env.local`: Gitignored local overrides where you paste your real local/dev values.

### Next.js `.env` Loading Order
1. `process.env` (host OS / Vercel / AI Studio Secrets) — highest precedence
2. `.env.local` (always loaded except `test`, overrides `.env`)
3. `.env.development` / `.env.production` (mode-specific)
4. `.env` (shared non-secret defaults only)

**Important:** Vercel does **not** deploy or read `.env.local`. Every variable required by Preview or Production must be configured directly in **Vercel → Project Settings → Environment Variables**, and server-only secrets (especially `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY`) must be entered as **non-public** (never prefixed with `NEXT_PUBLIC_`).

### Step 1: Create or edit `.env.local`
If `.env.local` does not exist yet on a fresh clone, copy `.env.example`:
```bash
cp .env.example .env.local
```
Never commit `.env`, `.env.local`, `.env.*.local`, `.env.production`, `.env.development`, `*.pem`, or `*.key` (all are ignored in `.gitignore`). If a required variable is missing or still set to `PASTE_YOUR_VALUE_HERE`, development startup prints ONLY missing variable **names** (never values) once to the server terminal (`src/instrumentation.ts`), while the UI renders nothing sensitive and production fails closed.

### Step 2: Complete Environment Variables Reference (`NEXT_PUBLIC_*` vs. Server-Only)

| Variable | Visibility | Required? | Where to find / generate value | Local (`.env.local`) | Vercel Preview | Vercel Production |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Public (browser)** | Yes | **Local:** `supabase status` API URL. **Hosted:** Supabase Dashboard → **Settings → API → Project URL**. | Local/Dev Supabase URL | Dev/Staging Supabase URL | Prod Supabase URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(alias: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)* | **Public (browser)** | Yes | **Local:** `supabase status` `anon` key. **Hosted:** Supabase Dashboard → **Settings → API → `anon` / publishable key**. | Local/Dev anon key | Dev/Staging anon key | Prod anon key |
| `NEXT_PUBLIC_APP_URL` | **Public (browser)** | Yes | Your canonical app origin without trailing slash. | `http://localhost:3000` (default from `.env`) | Preview `https://...` URL | Production `https://...` URL |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | **Public (browser)** | Optional (dev) / Yes (prod) | **Local dev only:** use Cloudflare official always-pass dummy sitekey from `.env.example`. **Preview/Prod:** Cloudflare Dashboard → **Turnstile → Add widget**. | Dummy test sitekey | Real Turnstile widget key | Real Production widget key |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | **Public (browser)** | Optional | Support email shown on `/privacy` and `/terms`. | Optional | Preview support email | Real agency support email |
| `SUPABASE_SERVICE_ROLE_KEY` *(alias: `SUPABASE_SECRET_KEY`)* | **Server-only (SECRET)** | Yes | **Local:** `supabase status` `service_role` key. **Hosted:** Supabase Dashboard → **Settings → API → Reveal secret** (non-public in Vercel). | Local/Dev service-role key | Dev/Staging service-role key | Prod service-role key |
| `GEMINI_API_KEY` | **Server-only (SECRET)** | Yes (for AI) | Google AI Studio → **API keys** (`https://aistudio.google.com/apikey`). | Dev key | Dev/Preview key | Dedicated Prod key |
| `GEMINI_MODEL` | **Server-only** | Yes (for AI) | Official model ID from `https://ai.google.dev/gemini-api/docs/models` (no hardcoded default). | Active Gemini model ID | Active Gemini model ID | Tested Prod model ID |
| `TURNSTILE_SECRET_KEY` | **Server-only (SECRET)** | Yes (for forms) | **Local dev only:** Cloudflare official dummy secret from `.env.example`. **Preview/Prod:** Cloudflare Dashboard → **Turnstile** widget secret. | Dummy test secret | Real Turnstile secret | Real Production secret |
| `CRON_SECRET` | **Server-only (SECRET)** | Yes (cron / deep health) | Generate via `openssl rand -hex 32` (min 16 chars; distinct per environment). | Local random hex | Preview random hex | Dedicated Prod hex |
| `AI_INPUT_PRICE_PER_MTOK_MINOR` / `AI_OUTPUT_PRICE_PER_MTOK_MINOR` | **Server-only** | Optional | Integer minor units per 1M tokens for estimated cost metrics. | Commented / unset | Optional | Optional |
| `AI_TIMEOUT_MS`, `AI_MAX_OUTPUT_TOKENS`, `AI_MANUAL_RATE_LIMIT`, `AI_MANUAL_RATE_WINDOW_SECONDS`, `AI_MANUAL_DAILY_CAP`, `AI_MANUAL_DAILY_WINDOW_SECONDS` | **Server-only** | Optional | Zod-validated AI timeout (`20000`), output cap (`2048`), burst (`15`/`60s`), daily cap (`50`/`86400s`). | Commented (defaults) | Optional override | Optional override |
| `PUBLIC_INTAKE_MAX_BYTES`, `PUBLIC_INTAKE_BURST_LIMIT`, `PUBLIC_INTAKE_BURST_WINDOW_SECONDS`, `PUBLIC_DAILY_IP_CAP`, `PUBLIC_DAILY_TENANT_CAP`, `PUBLIC_DAILY_CAP_WINDOW_SECONDS` | **Server-only** | Optional | Zod-validated public intake byte limit (`16384`), burst (`5`/`60s`), IP cap (`20`/`86400s`), tenant cap (`200`/`86400s`). | Commented (defaults) | Optional override | Optional override |
| `CSV_MAX_FILE_BYTES`, `CSV_MAX_DATA_ROWS`, `CSV_MAX_COLUMNS`, `CSV_MAX_CELL_LENGTH`, `CSV_IMPORT_PREVIEW_RATE_LIMIT`, `CSV_IMPORT_COMMIT_RATE_LIMIT`, `CSV_IMPORT_RATE_WINDOW_SECONDS`, `CSV_EXPORT_BATCH_SIZE`, `CSV_EXPORT_RATE_LIMIT`, `CSV_EXPORT_RATE_WINDOW_SECONDS` | **Server-only** | Optional | Zod-validated CSV bounds (`2097152`, `500` rows, `30` cols, `4000` chars), import rate limits (`20`/`10` per `60s`), export batch/limits (`500`, `5`/`600s`). | Commented (defaults) | Optional override | Optional override |
| `WORKSPACE_DELETE_RATE_LIMIT`, `WORKSPACE_DELETE_RATE_WINDOW_SECONDS` | **Server-only** | Optional | Zod-validated workspace deletion rate limit (`5` per `600s`). | Commented (defaults) | Optional override | Optional override |
| `E2E_MOCK_AI` | **Test-only** | Optional | Set `1` only for local/CI Playwright E2E runs (`playwright.config.ts`). **Forbidden in Production.** | Unset unless running E2E | Unset or `1` (non-prod only) | **Must be unset** |
| `ALLOW_PREVIEW_FRAMING` | **Non-prod preview only** | Optional | Set `1` only when `NODE_ENV !== 'production'` and `VERCEL_ENV !== 'production'` (e.g., AI Studio preview). **Forbidden in Production.** | Unset (or `1` in AI Studio) | Only if needed in Preview | **Must be unset** |

---

## 2. Local Supabase Development Project

### Prerequisites
- Node.js 22+ and npm (or Bun)
- Docker Desktop + [Supabase CLI](https://supabase.com/docs/guides/cli)

### Steps
1. Install project dependencies:
   ```bash
   npm install
   ```
2. Start your local Supabase stack (Postgres, Auth, Studio, Kong API):
   ```bash
   supabase start
   ```
3. Apply all migrations (`supabase/RUN_ORDER.md`) and seed plans:
   ```bash
   supabase db reset
   ```
4. Retrieve your local API URL, `anon` key, and `service_role` key via `supabase status`, then paste them into `.env.local` replacing every `PASTE_YOUR_VALUE_HERE`.
5. Run the Next.js development server on port 3000:
   ```bash
   npm run dev
   ```
6. Run unit tests + live RLS isolation tests against local or dev Supabase:
   ```bash
   TEST_SUPABASE_URL="http://127.0.0.1:54321" \
   TEST_SUPABASE_ANON_KEY="<local-anon-key>" \
   TEST_SUPABASE_SERVICE_ROLE_KEY="<local-service-role-key>" \
   npm test
   ```
   To run the 30-lead multilingual AI evaluation set against the live Gemini API (writes `tests/ai-eval/eval-results.csv` for native-speaker review):
   ```bash
   GEMINI_API_KEY="<your-key>" GEMINI_MODEL="<your-gemini-model-id>" npm run eval:ai
   ```
   *(Never use Cloudflare's local-dev dummy test keys in Preview or Production; create a real Turnstile widget in Cloudflare and set your real site/secret keys in Vercel Environment Variables.)*

---

## 3. Google AI Studio Preview Environment

- **Important:** When deploying/restarting from clean workspace source or sharing the app outside your local disk, the AI Studio preview container does **not** carry gitignored `.env.local` files from your local machine.
- In Google AI Studio Build, open your project's **Secrets** panel (in the AI Studio project **Settings / Secrets** UI) and add the required environment variables there:
  - Set `ALLOW_PREVIEW_FRAMING=1` so the AI Studio preview iframe is permitted in non-production (`NODE_ENV` and `VERCEL_ENV` both not `"production"`).
  - Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` (matching your preview origin), `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY` (AI Studio can also manage/inject `GEMINI_API_KEY` automatically for server-side routes), `GEMINI_MODEL`, `TURNSTILE_SECRET_KEY`, and `CRON_SECRET`.
- If you are editing directly inside the live AI Studio container workspace, `.env.local` in `/app/applet` is read by `next dev`, **but** any secrets you need persisted across container resets or shared previews should be configured in AI Studio's **Secrets** panel (and never committed to `.env` or `.env.example`).

---

## 4. Hosted Supabase Dev Project + Vercel Preview & Production

1. **Create a dedicated Supabase Dev project** (separate from Production) in the Supabase Dashboard.
2. Apply the 4 consolidated migrations (`202611200001` through `202611200004`) via **Supabase Dashboard → SQL Editor** (follow `supabase/RUN_ALL.md`, then run `supabase/verify.sql`) or via Supabase CLI (`supabase/RUN_ORDER.md`):
   ```bash
   supabase link --project-ref <dev-project-ref>
   supabase db push
   ```
3. Configure **Supabase Auth → URL Configuration** on the dev project:
   - **Site URL:** Your primary Vercel preview/staging URL (or `http://localhost:3000` during local dev)
   - **Redirect URLs:**
     - `http://localhost:3000/auth/callback`
     - `https://*.vercel.app/auth/callback`
4. Import your GitHub repository in **Vercel → Project Settings → Environment Variables** and configure **Preview** and **Production** scopes **separately** (never share keys, databases, or `CRON_SECRET` between Preview and Production). Vercel does **not** read `.env.local`, so every variable below must be entered directly in Vercel:
   - **Public (`NEXT_PUBLIC_*`)** — select Preview or Production respectively:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
     - `NEXT_PUBLIC_APP_URL` (`https://...` matching each scope)
     - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (real Cloudflare Turnstile site key; never local-dev dummy test keys in Production)
     - Optional: `NEXT_PUBLIC_SUPPORT_EMAIL`
   - **Server-only (non-public; keep unprefixed, never expose to browser):**
     - `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`)
     - `GEMINI_API_KEY`
     - `GEMINI_MODEL`
     - `TURNSTILE_SECRET_KEY`
     - `CRON_SECRET` (`openssl rand -hex 32`)
     - Optional: `AI_INPUT_PRICE_PER_MTOK_MINOR`, `AI_OUTPUT_PRICE_PER_MTOK_MINOR`, and any server rate-limit/CSV/AI tunable overrides documented in `.env.example`
   - Do **NOT** set `ALLOW_PREVIEW_FRAMING` or `E2E_MOCK_AI` in **Production** (the server refuses startup and `/api/health/deep` fails `503` if either is set in production).
   - For secret rotation procedures across all keys, see `docs/DEPLOY.md` Section 7.
5. Open a Pull Request on GitHub to trigger a Vercel Preview deployment and verify `/api/health`, `/signup`, email confirmation via `/auth/callback`, `/onboarding`, `/dashboard`, `/settings/ai`, `/settings/workspace`, `/activity`, and `/leads/[leadId]`.
6. Verify build, static secret scan, and Playwright smoke tests locally/CI:
   ```bash
   npm run build && npm run check:secrets

   npx playwright install chromium   # first time only
   E2E_OWNER_EMAIL="owner@example.com" \
   E2E_OWNER_PASSWORD="..." \
   E2E_PUBLIC_FORM_ID="frm_..." \
   npm run test:e2e
   ```
   Optional E2E env vars: `E2E_STAFF_EMAIL`, `E2E_STAFF_PASSWORD`, `PLAYWRIGHT_BASE_URL`, `PLAYWRIGHT_SKIP_WEBSERVER=1`.

---

## 3. Scheduling Due Follow-Up Reminders (`/api/cron/reminders`)

`/api/cron/reminders` accepts **both** `POST` (used by Supabase `pg_cron` + `pg_net`) and `GET` (used by Vercel Cron). Accepting both methods is safe because:
1. **Secret required:** Every `GET` and `POST` request must present `Authorization: Bearer <CRON_SECRET>`, verified with constant-time comparison (`verifyCronBearerToken`). Unauthenticated requests return `401`.
2. **Idempotent execution:** `claim_due_reminders` uses `UPDATE ... WHERE id IN (... FOR UPDATE SKIP LOCKED)`, and `runDueRemindersCronBatch` re-checks current lead status, `archived_at`, `email_suppressions`, and recent `lead_replied` events before marking a reminder due or cancelled. Repeated triggers do not create duplicate reminder events or overwrite contacted/closed leads.

### Which scheduler to use for sub-daily runs
- **Use Supabase `pg_cron` + `pg_net` + Vault (`POST`) for sub-daily runs** (for example every 15 minutes). Supabase `pg_cron` can run at 15-minute intervals regardless of your Vercel plan tier.
- **Vercel Cron (`GET`)** is restricted to **at most once per day** on the Vercel Hobby plan (sub-daily cron expressions require Vercel Pro or higher; see Vercel Cron pricing/limits docs to verify current quotas).

### Option A (Recommended for sub-daily frequency): Supabase `pg_cron` + `pg_net` + Vault
1. In Supabase Dashboard → **Database → Extensions**, enable `pg_cron` and `pg_net`.
2. Store your deployment base URL and `CRON_SECRET` in **Supabase Vault** (never hardcode secrets in SQL files):
   ```sql
   SELECT vault.create_secret('https://<your-vercel-domain>', 'smartlead_app_url');
   SELECT vault.create_secret('<your-cron-secret>', 'smartlead_cron_secret');
   ```
3. Schedule a `pg_cron` job (e.g., every 15 minutes) that posts to `/api/cron/reminders`:
   ```sql
   SELECT cron.schedule(
     'smartlead-due-reminders',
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

### Option B: Vercel Cron (`GET /api/cron/reminders`)
- On the **Vercel Hobby** plan, set a once-daily UTC schedule in `vercel.json` (sub-daily schedules require Vercel Pro+ or Option A above).
- Vercel automatically sends an HTTP `GET` request with `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is configured in Vercel Environment Variables:
  ```json
  {
    "$schema": "https://openapi.vercel.sh/vercel.json",
    "crons": [
      {
        "path": "/api/cron/reminders",
        "schedule": "0 5 * * *"
      }
    ]
  }
  ```
- Verify `/api/cron/reminders` manually against a local or preview server:
  ```bash
  # Expect HTTP 401 without secret:
  curl -i -X POST http://localhost:3000/api/cron/reminders
  # Expect HTTP 200 JSON summary with secret:
  curl -i -X POST http://localhost:3000/api/cron/reminders \
    -H "Authorization: Bearer $CRON_SECRET"
  ```


