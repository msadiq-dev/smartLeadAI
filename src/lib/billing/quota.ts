import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logServerEvent } from '@/lib/observability/logger';

export type QuotaMetric = 'leads' | 'ai_calls' | 'emails';

export type QuotaDecisionReason =
  | 'allowed'
  | 'quota_exceeded'
  | 'inactive_subscription'
  | 'rpc_error'
  | 'invalid_response';

export interface ConsumeQuotaResult {
  allowed: boolean;
  used: number;
  quota: number;
  reason: QuotaDecisionReason;
}

/**
 * H2 Fail-Closed Quota Guard:
 * Atomically checks subscription status (active | trialing | past_due within grace_until)
 * and increments `usage_monthly` via the DB `consume_quota` SECURITY DEFINER RPC.
 *
 * Fails CLOSED (`allowed: false`) on any RPC error, empty/malformed response,
 * missing/inactive subscription, or exceeded monthly quota.
 */
export async function consumeTenantQuota(
  adminClient: SupabaseClient,
  tenantId: string,
  metric: QuotaMetric,
  amount = 1
): Promise<ConsumeQuotaResult> {
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 10_000) {
    return {
      allowed: false,
      used: 0,
      quota: 0,
      reason: 'invalid_response',
    };
  }

  try {
    const { data, error } = await adminClient.rpc('consume_quota', {
      p_tenant_id: tenantId,
      p_metric: metric,
      p_amount: amount,
    });

    if (error) {
      logServerEvent('error', 'billing.quota.rpc_failed', {
        tenantId,
        metric,
        code: (error as { code?: string }).code ?? 'unknown',
      });
      return {
        allowed: false,
        used: 0,
        quota: 0,
        reason: 'rpc_error',
      };
    }

    const row = Array.isArray(data)
      ? (data[0] as { allowed?: unknown; used?: unknown; quota?: unknown } | undefined)
      : (data as { allowed?: unknown; used?: unknown; quota?: unknown } | null);

    if (!row || typeof row.allowed !== 'boolean') {
      logServerEvent('error', 'billing.quota.invalid_rpc_payload', {
        tenantId,
        metric,
      });
      return {
        allowed: false,
        used: 0,
        quota: 0,
        reason: 'invalid_response',
      };
    }

    const used = typeof row.used === 'number' && Number.isFinite(row.used) ? row.used : 0;
    const quota = typeof row.quota === 'number' && Number.isFinite(row.quota) ? row.quota : 0;

    if (row.allowed !== true) {
      const reason: QuotaDecisionReason =
        used === 0 && quota === 0 ? 'inactive_subscription' : 'quota_exceeded';
      return {
        allowed: false,
        used,
        quota,
        reason,
      };
    }

    return {
      allowed: true,
      used,
      quota,
      reason: 'allowed',
    };
  } catch {
    logServerEvent('error', 'billing.quota.unexpected_exception', {
      tenantId,
      metric,
    });
    return {
      allowed: false,
      used: 0,
      quota: 0,
      reason: 'rpc_error',
    };
  }
}
