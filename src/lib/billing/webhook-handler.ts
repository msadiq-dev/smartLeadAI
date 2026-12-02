import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerEvent } from '@/lib/observability/logger';
import {
  BillingWebhookError,
  getBillingProvider,
  type BillingProvider,
  type BillingWebhookEvent,
} from '@/lib/billing/provider';
import type { PaymentEventStatus, PlanCode } from '@/types/database';

export interface PaymentWebhookDeps {
  provider?: BillingProvider;
  adminClient?: SupabaseClient;
  now?: () => Date;
}

export interface PaymentWebhookResult {
  status: number;
  body: {
    ok: boolean;
    duplicate?: boolean;
    ignored?: boolean;
    stale?: boolean;
    retried?: boolean;
    eventId?: string;
    error?: string;
  };
}

interface ExistingSubscriptionSnapshot {
  id: string;
  status: string;
  current_period_start: string | null;
  current_period_end: string | null;
  updated_at: string | null;
}

async function resolveTargetPlanId(
  adminClient: SupabaseClient,
  event: BillingWebhookEvent
): Promise<string | null> {
  if (event.planId) {
    const { data, error } = await adminClient
      .from('plans')
      .select('id')
      .eq('id', event.planId)
      .maybeSingle();

    if (error || !data) return null;
    return data.id as string;
  }

  if (event.planCode) {
    const { data, error } = await adminClient
      .from('plans')
      .select('id')
      .eq('code', event.planCode as PlanCode)
      .maybeSingle();

    if (error || !data) return null;
    return data.id as string;
  }

  return null;
}

function isStaleEventComparedToSubscription(
  event: BillingWebhookEvent,
  existingSub: ExistingSubscriptionSnapshot | null
): boolean {
  if (!existingSub) return false;

  const eventOccurredMs = event.occurredAt ? Date.parse(event.occurredAt) : Number.NaN;
  const subUpdatedMs = existingSub.updated_at ? Date.parse(existingSub.updated_at) : Number.NaN;
  if (
    Number.isFinite(eventOccurredMs) &&
    Number.isFinite(subUpdatedMs) &&
    eventOccurredMs < subUpdatedMs
  ) {
    return true;
  }

  const eventPeriodStartMs = event.hasExplicitPeriodStart
    ? Date.parse(event.currentPeriodStart)
    : Number.NaN;
  const subPeriodStartMs = existingSub.current_period_start
    ? Date.parse(existingSub.current_period_start)
    : Number.NaN;

  if (
    Number.isFinite(eventPeriodStartMs) &&
    Number.isFinite(subPeriodStartMs) &&
    eventPeriodStartMs < subPeriodStartMs
  ) {
    return true;
  }

  return false;
}

async function updatePaymentEventRow(
  adminClient: SupabaseClient,
  paymentEventId: string | null,
  event: BillingWebhookEvent,
  patch: {
    status: PaymentEventStatus;
    error: string | null;
    processed_at?: string | null;
  }
): Promise<boolean> {
  const query = adminClient.from('payment_events').update(patch);
  const { error } = paymentEventId
    ? await query.eq('id', paymentEventId)
    : await query
        .eq('provider', event.provider)
        .eq('provider_event_id', event.providerEventId);

  return !error;
}

export async function handlePaymentWebhook(
  request: Request,
  deps: PaymentWebhookDeps = {}
): Promise<PaymentWebhookResult> {
  const provider = deps.provider ?? getBillingProvider('gateway');

  let event: BillingWebhookEvent;
  try {
    event = await provider.verifyWebhook(request);
  } catch (err) {
    if (err instanceof BillingWebhookError) {
      logServerEvent('warn', 'billing.webhook.verification_failed', {
        code: err.code,
        status: err.status,
      });
      return {
        status: err.status,
        body: { ok: false, error: err.message },
      };
    }

    logServerEvent('error', 'billing.webhook.unexpected_verify_error', {});
    return {
      status: 500,
      body: { ok: false, error: 'Unable to verify webhook.' },
    };
  }

  const adminClient = deps.adminClient ?? createAdminClient();
  const receivedIso = (deps.now ? deps.now() : new Date()).toISOString();

  // H1 Step 1: Record payment_events as 'received' BEFORE touching subscriptions
  let paymentEventId: string | null = null;
  let isRetryRecovery = false;

  const { data: insertedEvent, error: eventInsertErr } = await adminClient
    .from('payment_events')
    .insert({
      provider: event.provider,
      provider_event_id: event.providerEventId,
      tenant_id: event.tenantId,
      event_type: event.eventType,
      status: 'received',
      error: null,
      payload: event.rawPayload,
      received_at: receivedIso,
      processed_at: null,
    })
    .select('id')
    .single();

  if (eventInsertErr) {
    if (eventInsertErr.code === '23505') {
      const { data: existingEvent, error: fetchExistingErr } = await adminClient
        .from('payment_events')
        .select('id, status')
        .eq('provider', event.provider)
        .eq('provider_event_id', event.providerEventId)
        .maybeSingle<{ id: string; status: PaymentEventStatus }>();

      if (fetchExistingErr || !existingEvent) {
        logServerEvent('error', 'billing.webhook.duplicate_lookup_failed', {
          provider: event.provider,
          providerEventId: event.providerEventId,
        });
        return {
          status: 500,
          body: { ok: false, error: 'Failed checking existing payment event state.' },
        };
      }

      if (existingEvent.status === 'processed' || existingEvent.status === 'ignored') {
        logServerEvent('info', 'billing.webhook.duplicate_ignored', {
          provider: event.provider,
          providerEventId: event.providerEventId,
          tenantId: event.tenantId,
          status: existingEvent.status,
        });
        return {
          status: 200,
          body: { ok: true, duplicate: true, eventId: event.providerEventId },
        };
      }

      // Retry recovery for prior 'failed' or interrupted 'received' delivery
      const { data: reclaimed, error: reclaimErr } = await adminClient
        .from('payment_events')
        .update({
          status: 'received',
          error: null,
          event_type: event.eventType,
          tenant_id: event.tenantId,
          payload: event.rawPayload,
          received_at: receivedIso,
          processed_at: null,
        })
        .eq('id', existingEvent.id)
        .in('status', ['failed', 'received'])
        .select('id')
        .maybeSingle<{ id: string }>();

      if (reclaimErr) {
        logServerEvent('error', 'billing.webhook.retry_reclaim_failed', {
          provider: event.provider,
          providerEventId: event.providerEventId,
        });
        return {
          status: 500,
          body: { ok: false, error: 'Failed reclaiming payment event for retry.' },
        };
      }

      if (!reclaimed) {
        return {
          status: 200,
          body: { ok: true, duplicate: true, eventId: event.providerEventId },
        };
      }

      paymentEventId = reclaimed.id;
      isRetryRecovery = true;
    } else if (eventInsertErr.code === '23503') {
      logServerEvent('warn', 'billing.webhook.invalid_tenant_reference', {
        provider: event.provider,
        providerEventId: event.providerEventId,
        tenantId: event.tenantId,
      });
      return {
        status: 400,
        body: { ok: false, error: 'Referenced workspace or plan does not exist.' },
      };
    } else {
      logServerEvent('error', 'billing.webhook.event_insert_failed', {
        provider: event.provider,
        providerEventId: event.providerEventId,
        code: eventInsertErr.code ?? 'unknown',
      });
      return {
        status: 500,
        body: { ok: false, error: 'Failed recording payment event.' },
      };
    }
  } else if (insertedEvent && typeof insertedEvent.id === 'string') {
    paymentEventId = insertedEvent.id;
  }

  // H1 Step 2: Resolve target plan
  const planId = await resolveTargetPlanId(adminClient, event);
  if (!planId) {
    await updatePaymentEventRow(adminClient, paymentEventId, event, {
      status: 'failed',
      error: 'referenced_plan_not_found',
    });
    return {
      status: 400,
      body: { ok: false, error: 'Referenced plan does not exist.' },
    };
  }

  // H1 Step 3: Stale-event guard against current subscription state
  const { data: existingSub, error: existingSubErr } = await adminClient
    .from('subscriptions')
    .select('id, status, current_period_start, current_period_end, updated_at')
    .eq('tenant_id', event.tenantId)
    .maybeSingle<ExistingSubscriptionSnapshot>();

  if (existingSubErr) {
    await updatePaymentEventRow(adminClient, paymentEventId, event, {
      status: 'failed',
      error: 'subscription_lookup_failed',
    });
    logServerEvent('error', 'billing.webhook.subscription_lookup_failed', {
      tenantId: event.tenantId,
      providerEventId: event.providerEventId,
      code: existingSubErr.code ?? 'unknown',
    });
    return {
      status: 500,
      body: { ok: false, error: 'Failed loading current subscription state.' },
    };
  }

  const completedIso = (deps.now ? deps.now() : new Date()).toISOString();

  if (isStaleEventComparedToSubscription(event, existingSub)) {
    await updatePaymentEventRow(adminClient, paymentEventId, event, {
      status: 'ignored',
      error: 'stale_event_ignored',
      processed_at: completedIso,
    });

    logServerEvent('info', 'billing.webhook.stale_ignored', {
      provider: event.provider,
      providerEventId: event.providerEventId,
      tenantId: event.tenantId,
    });

    return {
      status: 200,
      body: {
        ok: true,
        duplicate: false,
        ignored: true,
        stale: true,
        eventId: event.providerEventId,
      },
    };
  }

  // H1 Step 4: Upsert subscription state
  const subscriptionUpsertPayload: Record<string, unknown> = {
    tenant_id: event.tenantId,
    plan_id: planId,
    provider: event.provider,
    status: event.status,
    current_period_start: event.currentPeriodStart,
    current_period_end: event.currentPeriodEnd,
    updated_at: completedIso,
    ...(event.providerCustomerId !== undefined
      ? { provider_customer_id: event.providerCustomerId }
      : {}),
    ...(event.providerSubscriptionId !== undefined
      ? { provider_subscription_id: event.providerSubscriptionId }
      : {}),
    ...(event.cancelAtPeriodEnd !== undefined
      ? { cancel_at_period_end: event.cancelAtPeriodEnd }
      : {}),
    ...(event.graceUntil !== undefined
      ? { grace_until: event.graceUntil }
      : event.status === 'active'
        ? { grace_until: null }
        : {}),
    ...(event.manualReference !== undefined
      ? { manual_reference: event.manualReference }
      : {}),
  };

  const { error: subUpdateErr } = await adminClient
    .from('subscriptions')
    .upsert(subscriptionUpsertPayload, { onConflict: 'tenant_id' });

  if (subUpdateErr) {
    const isRefErr = subUpdateErr.code === '23503';
    await updatePaymentEventRow(adminClient, paymentEventId, event, {
      status: 'failed',
      error: isRefErr ? 'invalid_tenant_or_plan' : 'subscription_update_failed',
    });

    if (isRefErr) {
      logServerEvent('warn', 'billing.webhook.invalid_subscription_tenant', {
        tenantId: event.tenantId,
        providerEventId: event.providerEventId,
      });
      return {
        status: 400,
        body: { ok: false, error: 'Referenced workspace or plan does not exist.' },
      };
    }

    logServerEvent('error', 'billing.webhook.subscription_update_failed', {
      tenantId: event.tenantId,
      providerEventId: event.providerEventId,
      code: subUpdateErr.code ?? 'unknown',
    });
    return {
      status: 500,
      body: { ok: false, error: 'Failed updating subscription state.' },
    };
  }

  // H1 Step 5: Mark payment_events as 'processed' ONLY AFTER subscription update succeeded
  const markedProcessed = await updatePaymentEventRow(adminClient, paymentEventId, event, {
    status: 'processed',
    error: null,
    processed_at: completedIso,
  });

  if (!markedProcessed) {
    await updatePaymentEventRow(adminClient, paymentEventId, event, {
      status: 'failed',
      error: 'event_finalize_failed',
    });
    logServerEvent('error', 'billing.webhook.event_finalize_failed', {
      tenantId: event.tenantId,
      providerEventId: event.providerEventId,
    });
    return {
      status: 500,
      body: { ok: false, error: 'Subscription updated, but finalizing event ledger failed.' },
    };
  }

  const { error: auditErr } = await adminClient.from('audit_logs').insert({
    actor_user_id: null,
    tenant_id: event.tenantId,
    action: 'billing.subscription_updated_via_webhook',
    target_type: 'subscription',
    target_id: event.tenantId,
    metadata: {
      provider: event.provider,
      provider_event_id: event.providerEventId,
      event_type: event.eventType,
      plan_id: planId,
      status: event.status,
      current_period_start: event.currentPeriodStart,
      current_period_end: event.currentPeriodEnd,
      retried: isRetryRecovery,
    },
  });

  if (auditErr) {
    logServerEvent('error', 'billing.webhook.audit_log_failed', {
      tenantId: event.tenantId,
      providerEventId: event.providerEventId,
      code: auditErr.code ?? 'unknown',
    });
  }

  logServerEvent('info', 'billing.webhook.processed', {
    provider: event.provider,
    providerEventId: event.providerEventId,
    tenantId: event.tenantId,
    status: event.status,
    retried: isRetryRecovery,
  });

  return {
    status: 200,
    body: {
      ok: true,
      duplicate: false,
      ...(isRetryRecovery ? { retried: true } : {}),
      eventId: event.providerEventId,
    },
  };
}
