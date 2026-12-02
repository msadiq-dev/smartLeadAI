import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { getN8nInternalApiSecret } from '@/lib/env.server';
import { logServerEvent } from '@/lib/observability/logger';
import { verifyCronBearerToken } from '@/lib/security/cron-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import type { AutomationJobStatus } from '@/types/database';

const claimReminderBodySchema = z.object({
  jobId: z.string().uuid('jobId must be a valid UUID.'),
  tenantId: z.string().uuid('tenantId must be a valid UUID.').optional(),
});

const completeReminderBodySchema = z.object({
  jobId: z.string().uuid('jobId must be a valid UUID.'),
  tenantId: z.string().uuid('tenantId must be a valid UUID.').optional(),
  outcome: z.enum(['succeeded', 'done', 'cancelled']).default('succeeded'),
  cancelReason: z.string().trim().max(200).optional(),
});

export interface InternalReminderDeps {
  getCronSecret?: () => string;
  adminClient?: SupabaseClient;
  now?: () => Date;
}

export interface InternalApiResponse {
  status: number;
  body: Record<string, unknown>;
}

export function isInternalBearerAuthorized(
  authorizationHeader: string | null | undefined,
  deps: Pick<InternalReminderDeps, 'getCronSecret'> = {}
): boolean {
  let expectedSecret: string;
  try {
    expectedSecret = deps.getCronSecret
      ? deps.getCronSecret()
      : getN8nInternalApiSecret();
  } catch {
    return false;
  }

  return verifyCronBearerToken(authorizationHeader, expectedSecret);
}

interface AutomationJobRow {
  id: string;
  tenant_id: string;
  lead_id: string | null;
  status: AutomationJobStatus;
  attempts: number;
  payload: Record<string, unknown> | null;
}

export async function handleInternalClaimReminder(
  args: {
    authorizationHeader: string | null | undefined;
    rawBody: unknown;
  },
  deps: InternalReminderDeps = {}
): Promise<InternalApiResponse> {
  if (!isInternalBearerAuthorized(args.authorizationHeader, deps)) {
    return { status: 401, body: { ok: false, error: 'Unauthorized' } };
  }

  const parsed = claimReminderBodySchema.safeParse(args.rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid claim request.',
      },
    };
  }

  const { jobId, tenantId } = parsed.data;
  const admin = deps.adminClient ?? createAdminClient();
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();

  let lookup = admin
    .from('automation_jobs')
    .select('id, tenant_id, lead_id, status, attempts, payload')
    .eq('id', jobId);

  if (tenantId) {
    lookup = lookup.eq('tenant_id', tenantId);
  }

  const { data: existing, error: lookupErr } = await lookup.maybeSingle<AutomationJobRow>();
  if (lookupErr) {
    logServerEvent('error', 'internal.reminder.claim_lookup_failed', {
      jobId,
      code: lookupErr.code ?? 'unknown',
    });
    return { status: 500, body: { ok: false, error: 'Unable to check job status.' } };
  }

  if (!existing || (existing.status !== 'pending' && existing.status !== 'failed')) {
    return {
      status: 200,
      body: { ok: false, reason: 'not_claimable' },
    };
  }

  const { data: tenant, error: tenantErr } = await admin
    .from('tenants')
    .select('status')
    .eq('id', existing.tenant_id)
    .maybeSingle<{ status: string }>();

  if (tenantErr) {
    logServerEvent('error', 'internal.reminder.claim_tenant_lookup_failed', {
      jobId: existing.id,
      tenantId: existing.tenant_id,
      code: tenantErr.code ?? 'unknown',
    });
    return { status: 500, body: { ok: false, error: 'Unable to check workspace status.' } };
  }

  if (!tenant || tenant.status !== 'active') {
    return {
      status: 200,
      body: { ok: false, reason: 'tenant_inactive' },
    };
  }

  const { data: claimed, error: updateErr } = await admin
    .from('automation_jobs')
    .update({
      status: 'processing',
      locked_at: nowIso,
      attempts: (existing.attempts ?? 0) + 1,
    })
    .eq('id', existing.id)
    .eq('tenant_id', existing.tenant_id)
    .eq('status', existing.status)
    .select('id, tenant_id, lead_id, status, attempts, payload')
    .maybeSingle<AutomationJobRow>();

  if (updateErr) {
    logServerEvent('error', 'internal.reminder.claim_update_failed', {
      jobId: existing.id,
      tenantId: existing.tenant_id,
      code: updateErr.code ?? 'unknown',
    });
    return { status: 500, body: { ok: false, error: 'Unable to claim job.' } };
  }

  if (!claimed) {
    return {
      status: 200,
      body: { ok: false, reason: 'not_claimable' },
    };
  }

  logServerEvent('info', 'internal.reminder.claimed', {
    jobId: claimed.id,
    tenantId: claimed.tenant_id,
    attempts: claimed.attempts,
  });

  return {
    status: 200,
    body: {
      ok: true,
      job: {
        id: claimed.id,
        tenantId: claimed.tenant_id,
        leadId: claimed.lead_id,
        status: claimed.status,
        attempts: claimed.attempts,
      },
    },
  };
}

function normalizeTargetStatus(requestedOutcome: 'succeeded' | 'done' | 'cancelled'): AutomationJobStatus {
  return requestedOutcome === 'cancelled' ? 'cancelled' : 'succeeded';
}

function isMatchingCompletedOutcome(
  currentStatus: AutomationJobStatus,
  requestedOutcome: 'succeeded' | 'done' | 'cancelled'
): boolean {
  if (requestedOutcome === 'cancelled') {
    return currentStatus === 'cancelled';
  }
  return currentStatus === 'succeeded';
}

export async function handleInternalCompleteReminder(
  args: {
    authorizationHeader: string | null | undefined;
    rawBody: unknown;
  },
  deps: InternalReminderDeps = {}
): Promise<InternalApiResponse> {
  if (!isInternalBearerAuthorized(args.authorizationHeader, deps)) {
    return { status: 401, body: { ok: false, error: 'Unauthorized' } };
  }

  const parsed = completeReminderBodySchema.safeParse(args.rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        ok: false,
        error: parsed.error.issues[0]?.message ?? 'Invalid complete request.',
      },
    };
  }

  const { jobId, tenantId, outcome, cancelReason } = parsed.data;
  const admin = deps.adminClient ?? createAdminClient();
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();

  let lookup = admin
    .from('automation_jobs')
    .select('id, tenant_id, lead_id, status, attempts, payload')
    .eq('id', jobId);

  if (tenantId) {
    lookup = lookup.eq('tenant_id', tenantId);
  }

  const { data: existing, error: lookupErr } = await lookup.maybeSingle<AutomationJobRow>();
  if (lookupErr) {
    logServerEvent('error', 'internal.reminder.complete_lookup_failed', {
      jobId,
      code: lookupErr.code ?? 'unknown',
    });
    return { status: 500, body: { ok: false, error: 'Unable to check job status.' } };
  }

  if (!existing) {
    return {
      status: 200,
      body: { ok: false, reason: 'not_claimable' },
    };
  }

  const { data: tenant, error: tenantErr } = await admin
    .from('tenants')
    .select('status')
    .eq('id', existing.tenant_id)
    .maybeSingle<{ status: string }>();

  if (tenantErr) {
    logServerEvent('error', 'internal.reminder.complete_tenant_lookup_failed', {
      jobId: existing.id,
      tenantId: existing.tenant_id,
      code: tenantErr.code ?? 'unknown',
    });
    return { status: 500, body: { ok: false, error: 'Unable to check workspace status.' } };
  }

  if (!tenant || tenant.status !== 'active') {
    return {
      status: 200,
      body: { ok: false, reason: 'tenant_inactive' },
    };
  }

  if (isMatchingCompletedOutcome(existing.status, outcome)) {
    return {
      status: 200,
      body: {
        ok: true,
        idempotent: true,
        jobId: existing.id,
        status: existing.status,
      },
    };
  }

  if (existing.status !== 'processing') {
    return {
      status: 200,
      body: { ok: false, reason: 'not_claimable' },
    };
  }

  const targetStatus = normalizeTargetStatus(outcome);
  const existingPayload =
    existing.payload && typeof existing.payload === 'object' && !Array.isArray(existing.payload)
      ? existing.payload
      : {};
  const nextPayload =
    targetStatus === 'cancelled'
      ? { ...existingPayload, cancel_reason: cancelReason || 'cancelled_by_worker' }
      : existingPayload;

  const { data: completed, error: updateErr } = await admin
    .from('automation_jobs')
    .update({
      status: targetStatus,
      completed_at: nowIso,
      locked_at: null,
      payload: nextPayload,
    })
    .eq('id', existing.id)
    .eq('tenant_id', existing.tenant_id)
    .eq('status', 'processing')
    .select('id, tenant_id, lead_id, status, attempts, payload')
    .maybeSingle<AutomationJobRow>();

  if (updateErr) {
    logServerEvent('error', 'internal.reminder.complete_update_failed', {
      jobId: existing.id,
      tenantId: existing.tenant_id,
      code: updateErr.code ?? 'unknown',
    });
    return { status: 500, body: { ok: false, error: 'Unable to complete job.' } };
  }

  if (!completed) {
    const { data: reread } = await admin
      .from('automation_jobs')
      .select('id, status')
      .eq('id', existing.id)
      .eq('tenant_id', existing.tenant_id)
      .maybeSingle<{ id: string; status: AutomationJobStatus }>();

    if (reread && isMatchingCompletedOutcome(reread.status, outcome)) {
      return {
        status: 200,
        body: {
          ok: true,
          idempotent: true,
          jobId: reread.id,
          status: reread.status,
        },
      };
    }

    return {
      status: 200,
      body: { ok: false, reason: 'not_claimable' },
    };
  }

  logServerEvent('info', 'internal.reminder.completed', {
    jobId: completed.id,
    tenantId: completed.tenant_id,
    status: completed.status,
  });

  return {
    status: 200,
    body: {
      ok: true,
      idempotent: false,
      jobId: completed.id,
      status: completed.status,
    },
  };
}
