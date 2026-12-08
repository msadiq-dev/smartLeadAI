# SmartLead AI — Production Deployment Guide (Vercel + Supabase)

Follow these 10 steps in order before opening SmartLead AI to customers.

---

## Step 1 — Git & Private GitHub Repository

1. Confirm `.gitignore` excludes `.env*`, `.env.local`, `.next/`, `.vercel`, `node_modules/`, and `*.tsbuildinfo` while preserving `!.env.example`.
2. Verify no secrets are staged, then initialize and push to a **private** GitHub repository:

```bash
git init -b main
git add .
git status   # Confirm no .env.local or key files appear
git commit -m "Initial production release"
git remote add origin https://github.com/<your-org-or-user>/<private-repo>.git
git push -u origin main
```

---

## Step 2 — Vercel Import & Environment Variables

1. In Vercel -> **Add New -> Project**, import your private GitHub repository (Framework Preset: **Next.js**).
2. Add every variable below in **Project Settings -> Environment Variables** for **both Production and Preview** before your first live traffic.

| Variable | Secret? | Scope | Where to get / recommended value |
| :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_SITE_URL` | No | Prod & Preview | Production: `https://yourdomain.com` (canonical, no trailing slash). Preview: `https://preview.yourdomain.com` or your preview origin. |
| `NEXT_PUBLIC_SUPABASE_URL` | No | Prod & Preview | Supabase -> **Project Settings -> Data API / API -> Project URL** (use staging Supabase on Preview if separated). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No | Prod & Preview | Supabase -> **Project Settings -> API -> anon public** key. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | Prod & Preview | Supabase -> **Project Settings -> API -> service_role** secret. Never expose to browser. |
| `GEMINI_API_KEY` | **Yes** | Prod & Preview | Google AI Studio -> **Get API Key**. |
| `GEMINI_MODEL` | No | Prod & Preview | Production Gemini model name, e.g. `gemini-2.5-flash`. |
| `SMTP_HOST` | No | Prod & Preview | SMTP provider host (e.g. `smtp.resend.com`, `smtp-relay.brevo.com`, `email-smtp.ap-south-1.amazonaws.com`). |
| `SMTP_PORT` | No | Prod & Preview | `465` (TLS) or `587` (STARTTLS). |
| `SMTP_USER` | **Yes** | Prod & Preview | SMTP username / API key ID from your email provider. |
| `SMTP_PASS` | **Yes** | Prod & Preview | SMTP password / API key secret from your email provider. |
| `EMAIL_FROM_ADDRESS` | No | Prod & Preview | Verified sender on your domain, e.g. `hello@yourdomain.com`. |
| `EMAIL_FROM_NAME` | No | Prod & Preview | Display name, e.g. `SmartLead AI`. |
| `CRON_SECRET` | **Yes** | Prod & Preview | Generate locally with `openssl rand -hex 32`. Vercel sends `Authorization: Bearer $CRON_SECRET` to `/api/cron/process-jobs`. |
| `UNSUBSCRIBE_SECRET` | **Yes** | Prod & Preview | Generate a **different** 32+ byte secret via `openssl rand -hex 32` for HMAC unsubscribe tokens. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | No | Prod & Preview | Cloudflare -> **Turnstile -> Site Key** (or Cloudflare test key on Preview). |
| `TURNSTILE_SECRET_KEY` | **Yes** | Prod & Preview | Cloudflare -> **Turnstile -> Secret Key** (or Cloudflare test secret on Preview). |
| `PLATFORM_OWNER_EMAIL` | No | Prod & Preview | Owner email receiving `/contact` messages and `/app/usage` upgrade requests. |
| `NEXT_PUBLIC_TWITTER_HANDLE` | No | Optional | Optional handle for OpenGraph/Twitter tags (e.g. `@smartleadai`). |
| `NEXT_PUBLIC_SUPPORT_WHATSAPP` | No | Optional | Optional WhatsApp support number shown on `/contact`. |

---

## Step 3 — Supabase Auth URLs, Templates & Email Limits

1. Open **Supabase -> Authentication -> URL Configuration**:
   - **Site URL**: `https://yourdomain.com`
   - **Redirect URLs**:
     - `https://yourdomain.com/auth/callback`
     - `https://yourdomain.com/auth/callback/**`
     - `http://localhost:3000/auth/callback`
     - `https://*-<your-vercel-team-slug>.vercel.app/auth/callback` (replace with your project's Vercel preview wildcard pattern)
2. Open **Authentication -> Emails (Templates)** and verify links use `{{ .SiteURL }}/auth/callback?...` or Supabase's default confirmation/recovery tokens compatible with `app/auth/callback/route.ts`.
3. **Default Supabase Auth Email Limit**:
   - Supabase's built-in email sender is strictly rate-limited (typically **~2–4 emails per hour** across your whole project and intended for development only).
   - Before onboarding pilot users, enable **Custom SMTP** under **Project Settings -> Authentication -> SMTP Settings** using the same verified SMTP domain credentials.

---

## Step 4 — Custom Domain, Canonical Redirect & HTTPS

1. In **Vercel -> Project Settings -> Domains**, add both `yourdomain.com` and `www.yourdomain.com`.
2. Choose **one canonical host** (either apex `yourdomain.com` or `www.yourdomain.com`) matching `NEXT_PUBLIC_SITE_URL`, and configure the secondary host in Vercel as a **301 / 308 Permanent Redirect** to the canonical host.
3. Add the DNS records Vercel provides (`A` record / `CNAME`) at your registrar and wait for **Valid Configuration** + automatic Let's Encrypt TLS certificate issuance.
4. Verify HTTPS and redirect behavior:

```bash
curl -I https://www.yourdomain.com
curl -I https://yourdomain.com
```

---

## Step 5 — Vercel Cron & Supabase `pg_cron` + `pg_net` Fallback

- `vercel.json` defines:
  ```json
  {
    "crons": [
      { "path": "/api/cron/process-jobs", "schedule": "*/10 * * * *" }
    ]
  }
  ```
- **Vercel Plan Limits to Verify**:
  - **Vercel Pro**: Supports `"*/10 * * * *"` (every 10 minutes) and `maxDuration = 60` (`app/api/cron/process-jobs/route.ts`).
  - **Vercel Hobby**: Cron jobs are limited to **once per day**; deployments fail if `schedule` runs more frequently than daily. If you are on Hobby, change `"schedule"` in `vercel.json` to `"0 6 * * *"` and run **`supabase/cron-fallback.sql`** in Supabase SQL Editor (`pg_cron` + `pg_net` + Vault) to run every 10 minutes.
- **Inspecting Cron Logs**:
  - **Vercel**: Project -> **Logs** (filter `/api/cron/process-jobs`) and Project -> **Settings -> Cron Jobs**.
  - **Supabase Fallback**: Query `cron.job_run_details` and `net._http_response` (included at the bottom of `supabase/cron-fallback.sql`).

---

## Step 6 — Email DNS Records (SPF, DKIM, DMARC) & Deliverability

1. Open your SMTP provider's **Domains / Sending Authentication** screen and publish the exact records it generates on your DNS host (Cloudflare / Namecheap / Route 53):
   - **SPF (`TXT` on `@` or mail subdomain)**: Merge into one `v=spf1` record, e.g. `v=spf1 include:_spf.yourprovider.com ~all`. Never publish two separate `v=spf1` TXT records on the same host.
   - **DKIM (`CNAME` or `TXT` selectors)**: Copy every selector record (often 2–3 records) verbatim; if using Cloudflare DNS, turn Proxy **OFF (DNS only / grey cloud)** for DKIM CNAMEs.
   - **DMARC (`TXT` on `_dmarc`)**: Start with monitoring/quarantine alignment, e.g.:
     `v=DMARC1; p=quarantine; rua=mailto:postmaster@yourdomain.com`
2. Once verified in your provider dashboard, log into `/app/email` in production:
   - Click **Verify SMTP connection**.
   - Click **Send test email to me**.
   - Send test replies from a lead detail page to **Gmail** and **Outlook**, and inspect mail headers (`Authentication-Results` showing `spf=pass`, `dkim=pass`, `dmarc=pass`).
   - Optionally check deliverability with Mail-Tester before launch.

---

## Step 7 — Cloudflare Turnstile Production Domains

1. Open **Cloudflare Dashboard -> Turnstile -> your widget -> Settings**.
2. Add your canonical domain (`yourdomain.com`, and `www.yourdomain.com` if applicable) to **Hostname Management**.
3. If testing on Vercel Preview URLs, either create a separate Turnstile widget for Preview (`*.vercel.app` or specific preview domain) or use Cloudflare's official test keys in Preview env vars only.

---

## Step 8 — Search Console, Bing Webmaster Tools & Preview `noindex`

1. **Google Search Console**:
   - Add a **Domain property** (`yourdomain.com`) and verify using the **DNS TXT** record.
   - Open **Sitemaps**, submit `https://yourdomain.com/sitemap.xml`, and confirm status reads **Success**.
   - Use **URL Inspection** on `https://yourdomain.com` -> **Request Indexing**.
2. **Bing Webmaster Tools**:
   - Import your verified site directly from Google Search Console or verify via DNS TXT, then submit `https://yourdomain.com/sitemap.xml`.
3. **Confirm Preview URLs are `noindex`**:
   - In `next.config.mjs`, any request where `VERCEL_ENV` is set and not `'production'` emits `X-Robots-Tag: noindex, nofollow`.
   - Verify with curl against a Preview deployment URL:
     ```bash
     curl -I https://<your-preview-deployment>.vercel.app/
     # Expect header: X-Robots-Tag: noindex, nofollow
     ```

---

## Step 9 — Production Smoke Test Checklist

Run all 9 end-to-end checks on the canonical production URL (`https://yourdomain.com`):

1. **Signup & Auth**: Create a test account via `/signup`, confirm email, arrive at `/app/onboarding`.
2. **Workspace**: Create a test agency workspace; verify `/app` Overview loads with zero console errors.
3. **Public Lead Form**: Open `/f/<public_form_id>` (and `/f/<public_form_id>?lang=ur`), pass Turnstile, submit a lead, verify HTTP 200 `{ ok: true }`.
4. **AI Analysis**: Open the new lead under `/app/leads` and confirm summary, priority, language, and suggested reply populated.
5. **WhatsApp Link**: Click **Open in WhatsApp**, confirm `wa.me/+92...` prefilled reply and `whatsapp_click` timeline entry.
6. **Email Send**: Send an edited email reply to a test inbox you control; confirm Gmail/Outlook delivery and `email_sent` log.
7. **Unsubscribe**: Click the unsubscribe link in the test email -> confirm `/unsubscribe` confirmation works and re-sending from `/app/leads/[id]` is blocked (`email_suppressions`).
8. **Cron Run**: Trigger `/api/cron/process-jobs` manually or wait 10 minutes; verify HTTP 200 `{ ok: true, ... }` and clean logs:
   ```bash
   curl -i -H "Authorization: Bearer $CRON_SECRET" https://yourdomain.com/api/cron/process-jobs
   ```
9. **Super Admin Activation**: Set `profiles.is_super_admin = true` for your admin account in Supabase SQL Editor, visit `/admin`, activate a plan for the test tenant, and confirm `/app/usage` updates + `audit_logs` entry appears. Also delete `app/app/_health/page.tsx` once DB checks are no longer needed.

---

## Step 10 — Backups, Logs & Uptime Monitoring

1. **Supabase Backups**: Check **Project Settings -> Database -> Backups** (enable daily scheduled backups / Point-in-Time Recovery on Pro plans).
2. **Vercel Log Checks**: Review **Deployments -> Logs** and **Runtime Logs** after deployment and enable Log Drains or email alerts for 5xx/cron failures.
3. **Uptime Monitor**: Point an external uptime monitor (Better Stack, UptimeRobot, or Checkly) at:
   - `GET https://yourdomain.com/api/health` (expect HTTP `200` and JSON `{"ok":true}`) every 1–5 minutes, alerting `PLATFORM_OWNER_EMAIL`.
