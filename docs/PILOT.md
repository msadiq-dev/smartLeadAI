# SmartLead AI — Pilot Agency Onboarding & Operations Guide

Operational guide for onboarding and supporting the first **2 Pakistan real estate pilot agencies** on MVP-Lite.

---

## 1. Agency Onboarding Checklist (Per Pilot Agency)

Complete these steps on a 20-minute onboarding call with the agency owner:

1. **Create Owner Account & Workspace (`/signup` -> `/onboarding`):**
   - Have the agency owner sign up with their real agency email, confirm email via link, and create their workspace (`business_type = real_estate`, timezone `Asia/Karachi`, default language `en`, `roman_ur`, or `ur`).
   - Confirm `/settings/workspace` displays the `Free Pilot` (or assigned pilot) plan and non-null monthly limits (`leads_per_month`, `ai_calls_per_month`).
2. **Populate Approved Knowledge Base (`/settings/ai`):**
   - Add **5–10 approved facts** covering:
     - Areas/societies covered (e.g., DHA Lahore/Karachi, Bahria Town, Gulberg)
     - Standard office hours, office address, and site-visit booking rules
     - Pricing/inventory policy (e.g., *"Rates depend on plot cutting/block; agent confirms live inventory by call/WhatsApp"*)
     - Commission / documentation FAQs in English, Urdu, or Roman Urdu
   - Confirm each item is toggled **Approved** (only approved items are passed to the AI prompt).
3. **Verify Hosted Public Inquiry Form (`/forms` -> `/f/[publicFormId]`):**
   - Copy the hosted form URL and submit 1 real test inquiry from a mobile phone.
   - Verify the **Consent Notice** names the agency and links `/privacy` and `/terms`.
   - If embedding/linking from a custom agency domain, configure `allowed_origins` on `/forms`; leave empty if used directly on SmartLead's hosted URL.
4. **Test Lead Detail, AI Draft & WhatsApp Handoff (`/leads/[leadId]`):**
   - Open the test lead, review the AI summary, intent, priority, missing-information list, and language-matched draft.
   - Edit a line in the reply composer, click **Open in WhatsApp**, confirm `https://wa.me/...` opens with the edited message, and verify the lead status updates to `contacted` with a scheduled follow-up reminder.
5. **Optional CSV Import (`/leads/import`):**
   - If migrating recent spreadsheets (up to 500 rows per upload), upload a small 10-row sample first, review duplicate flags, and commit.

---

## 2. Briefing Script: AI Drafts & Lead Consent

Share these two rules clearly with every agency owner and agent:

- **Human Review Before Sending:** *"SmartLead AI writes a draft reply using only the facts you approved in your Knowledge Base. It never sends WhatsApp messages or emails automatically, and it never invents plot availability or prices. Always check the draft—especially when the 'Requires human review' flag appears—before pressing Send inside WhatsApp or your email app."*
- **Lead Consent & Unsubscribes:** *"Every hosted form includes a consent notice naming your agency. When importing leads via CSV or adding manual leads, only add inquiries where the customer contacted your agency or gave permission. If a buyer asks not to be contacted again, immediately click 'Unsubscribe / Do not contact' on their lead page."*

---

## 3. Reading Pilot Metrics & Usage

Check **Dashboard** (`/dashboard`) and **Workspace & Usage** (`/settings/workspace`) during weekly check-ins:

- **Median time to first contact (minutes):** Tracks minutes between `leads.created_at` and `first_contacted_at` (set on first copy/mailto/WhatsApp click or move to `contacted`). Target for pilot agencies: under 15 minutes during business hours.
- **Uncontacted > 24h:** Count of active `new` / `ai_qualified` leads waiting over 24 hours without outreach—review these first on check-ins.
- **Draft adoption (`edited` vs `as-drafted`):** Measures how often agents tweak the AI reply before opening WhatsApp/email. High edit rates indicate missing items in the agency's Knowledge Base.
- **Monthly quota meters:** `Leads captured` and `AI qualification calls` vs plan limit (`leads_per_month`, `ai_calls_per_month`), plus daily protections (`20` public submissions/IP/day rejecting flood limit; `200` valid hosted-form submissions/tenant/day threshold above which inquiries still save safely with `ai_status = limit_reached` and a review notice on Dashboard/Leads).

---

## 4. Weekly Pilot Feedback Call Template

Hold a 15-minute call with each pilot owner at the end of Weeks 1, 2, 3, and 4:

```markdown
Agency Name: ____________________   Date: ____________   Week #: ___
1. Active Usage:
   - Leads captured this week: ___   - Leads replied via SmartLead: ___
   - Median first-contact time: ___ min   - Uncontacted > 24h: ___
2. AI Draft Quality (English / Urdu / Roman Urdu):
   - Which language drafts felt natural vs robotic?
   - Did the AI flag missing info accurately? Any missing Knowledge Base FAQs to add?
3. Workflow Friction:
   - Any issues with hosted form Turnstile, mobile layout, CSV import, or WhatsApp handoff?
   - Are reminders appearing at the right delay (default 24h)?
4. Top 1 Request for Next Iteration:
```

---

## 5. Known MVP-Lite Pilot Limitations

- **Click-to-chat WhatsApp only:** Opening WhatsApp requires an agent click; SmartLead AI does not connect to the WhatsApp Business API and does not receive inbound WhatsApp replies automatically.
- **No automated outbound email/SMS:** Email replies open in the agent's local mail client (`mailto:`) or via clipboard copy.
- **In-app reminders only:** Due follow-up reminders appear in the SmartLead dashboard/activity feed and do not push mobile SMS/WhatsApp alerts.
- **Single-owner UI:** Staff accounts can be seeded for testing, while self-serve staff invitation UI is scheduled post-pilot.
- **Manual plan changes:** Moving an agency off the Free Pilot tier is performed by a platform operator in SQL (`subscriptions.plan_id`), never self-serve in-app.
