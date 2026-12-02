# SmartLead AI — Data Export & Deletion Runbook

This runbook covers self-serve owner controls and manual platform operator procedures for handling access, export, correction, unsubscribe, and deletion requests during the pilot.

---

## 1. Self-Serve Workspace Controls (Owner-Only)

### A. Export All Leads (`GET /api/leads/export`)
- **Who can run:** Active workspace **owner** only (`staff` receives `403`, anonymous receives `401`).
- **UI locations:** `Leads` page (`Export CSV` button) and `Settings → Workspace` (`Export leads (CSV)` button).
- **Safeguards:**
  - Rejects any `tenantId` / `tenant_id` query parameter (`400`) and derives `tenant_id` strictly from the authenticated user's RLS membership lookup (`tenant_members` + `tenants`).
  - Streams paginated batches (`500` rows/batch) using the caller's authenticated RLS Supabase client (verifying batch 1 succeeds before starting the `200` CSV stream).
  - Passes every cell through `neutralizeCsvExportCell` to prevent spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
  - Rate-limited to **5 exports per 10 minutes per tenant**.
  - Records a non-PII `audit_logs` entry (`action = 'leads.exported'`, `{ format: 'csv', row_count }`) only after the owner role & RLS fetch succeed.

### B. Delete Workspace (`deleteWorkspaceAction`)
- **Who can run:** Active workspace **owner** only.
- **UI location:** `Settings → Workspace → Delete workspace`.
- **Confirmation:** Owner must type the workspace's exact `slug` (for example `karachi-homes-pilot`) before submitting.
- **What happens:**
  1. Strict input validation rejects unexpected client fields (including any forged `tenantId`).
  2. Server re-authenticates the user, enforces a per-user deletion rate limit (`5` attempts / 10 minutes), verifies active `owner` membership + stored `slug` via the caller's own RLS client, and confirms the typed slug matches BEFORE touching `createAdminClient()`.
  3. Deletes the `tenants` row via `createAdminClient()` filtered by both verified `id` and `owner_user_id`; aborts without signing out or auditing if deletion fails or affects zero rows.
  4. PostgreSQL `ON DELETE CASCADE` removes all tenant-owned child tables:
     - `tenant_members`
     - `subscriptions`
     - `automation_settings`
     - `public_forms`
     - `leads` (which also cascades `lead_events`, `lead_ai_analyses`, and `automation_jobs.lead_id`)
     - `lead_events`
     - `lead_ai_analyses`
     - `automation_jobs`
     - `usage_monthly`
     - `import_jobs`
     - `business_knowledge`
     - `email_suppressions`
  5. Writes a non-PII `audit_logs` entry (`tenant_id = NULL`, `action = 'workspace.deleted'`, `target_id = tenantId`, `{ deleted_slug }`) only after cascade delete succeeds, avoiding phantom audit rows on failure.
  6. Signs out the caller's Supabase Auth session and redirects to `/`.

---

## 2. Single-Lead Requests (Correction, Unsubscribe, Hard Delete)

- **Do-not-contact / Unsubscribe:** Agency staff or owner marks the lead as **Unsubscribed / Do not contact** on `/leads/[leadId]`. This cancels pending follow-up reminders, locks reply helpers, and inserts the normalized email into `email_suppressions`.
- **Hard Delete Single Lead:** Workspace **owner** deletes the lead from `/leads/[leadId]` (staff cannot delete leads per RLS). PostgreSQL cascades removal to:
  - `lead_events` (`ON DELETE CASCADE`)
  - `lead_ai_analyses` (`ON DELETE CASCADE`)
  - `automation_jobs` (`ON DELETE CASCADE`)

---

## 3. Manual Platform Operator SQL Runbook (Verified Requests Only)

Use only when a verified workspace owner or data subject sends a written request that cannot be completed self-serve. **Never** paste lead PII (`name`, `email`, `phone`, `inquiry`, `suggested_reply`) into tickets or logs—reference UUIDs only.

### Delete a single lead by UUID (cascades `lead_events`, `lead_ai_analyses`, `automation_jobs`)
```sql
-- Verify counts before deletion (UUIDs/counts only, no PII columns)
SELECT
  (SELECT count(*) FROM public.lead_events WHERE lead_id = '<lead-uuid>') AS events_count,
  (SELECT count(*) FROM public.lead_ai_analyses WHERE lead_id = '<lead-uuid>') AS ai_count,
  (SELECT count(*) FROM public.automation_jobs WHERE lead_id = '<lead-uuid>') AS jobs_count;

DELETE FROM public.leads
WHERE id = '<lead-uuid>'
  AND tenant_id = '<tenant-uuid>';
```

### Delete an entire tenant workspace by UUID
```sql
BEGIN;
  INSERT INTO public.audit_logs (actor_user_id, tenant_id, action, target_type, target_id, metadata)
  VALUES (NULL, '<tenant-uuid>', 'workspace.deleted_manual', 'tenant', '<tenant-uuid>', '{"reason":"verified_owner_request"}'::jsonb);

  DELETE FROM public.tenants WHERE id = '<tenant-uuid>';
COMMIT;
```

### Delete a Supabase Auth user account (after workspace transfer or deletion)
- Delete from **Supabase Dashboard → Authentication → Users** (or via Supabase Admin Auth API `deleteUser(uid)`), which cascades `public.profiles` and remaining `tenant_members` rows.
