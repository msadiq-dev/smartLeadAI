# SmartLead AI

Multi-tenant B2B SaaS for lead capture, AI qualification, and human-approved replies in English, Urdu, and Roman Urdu.

## Stack

- Next.js 15 (App Router, TypeScript, Tailwind CSS)
- Supabase (Postgres, Auth, RLS)
- Google Gemini API (`@google/genai`)
- Nodemailer (SMTP)
- Vercel Cron

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in all required values:
   ```bash
   cp .env.example .env.local
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.

## Scripts

- `npm run dev` - Start Next.js dev server on port 3000
- `npm run build` - Build for production
- `npm run lint` - Run ESLint
- `npm test` - Run Vitest unit tests

## Environment Variables

### Public (`NEXT_PUBLIC_*`)
- `NEXT_PUBLIC_SITE_URL` - Canonical site URL (e.g. `https://example.com` or `http://localhost:3000`)
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Supabase publishable anon key
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` - Cloudflare Turnstile site key

### Server-only (never expose to browser)
- `SUPABASE_SERVICE_ROLE_KEY` - Supabase service role key (intake, cron, unsubscribe, super-admin only)
- `GEMINI_API_KEY` - Google Gemini API key
- `GEMINI_MODEL` - Gemini model name
- `SMTP_HOST` - SMTP server hostname
- `SMTP_PORT` - SMTP server port
- `SMTP_USER` - SMTP username
- `SMTP_PASS` - SMTP password
- `EMAIL_FROM_ADDRESS` - Default sender email address
- `EMAIL_FROM_NAME` - Default sender display name
- `CRON_SECRET` - Bearer secret for `/api/cron/*`
- `UNSUBSCRIBE_SECRET` - HMAC secret for signed unsubscribe links
- `TURNSTILE_SECRET_KEY` - Cloudflare Turnstile server secret key

## Testing Background Jobs Locally

Trigger the background worker manually with your `CRON_SECRET`:

```bash
curl -i -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/process-jobs
```

