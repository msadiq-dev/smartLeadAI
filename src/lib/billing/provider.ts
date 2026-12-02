import 'server-only';
import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  getConfiguredBillingProviderName,
  getManualBillingInstructions,
  getPaymentWebhookSecret,
  type ManualBankInstructions,
} from '@/lib/env.server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerEvent } from '@/lib/observability/logger';
import { safeEqual } from '@/lib/security/safe-equal';
import type {
  PlanCode,
  SubscriptionProvider,
  SubscriptionStatus,
} from '@/types/database';

export interface BillingTenantRef {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  actorUserId?: string | null;
}

export interface BillingPlanRef {
  id: string;
  code: PlanCode;
  name: string;
  price: number;
  currency: string;
}

export interface CheckoutRequestOptions {
  manualReference?: string | null;
}

export interface CheckoutResult {
  url: string;
  requestId: string;
  instructions?: ManualBankInstructions | null;
}

export interface BillingWebhookEvent {
  provider: SubscriptionProvider;
  providerEventId: string;
  eventType: string;
  tenantId: string;
  planId?: string;
  planCode?: PlanCode;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string | null;
  occurredAt: string | null;
  hasExplicitPeriodStart: boolean;
  providerCustomerId?: string | null;
  providerSubscriptionId?: string | null;
  cancelAtPeriodEnd?: boolean;
  graceUntil?: string | null;
  manualReference?: string | null;
  rawPayload: Record<string, unknown>;
}

export interface BillingProvider {
  readonly id: SubscriptionProvider;
  createCheckout(
    tenant: BillingTenantRef,
    plan: BillingPlanRef,
    options?: CheckoutRequestOptions
  ): Promise<CheckoutResult>;
  verifyWebhook(request: Request): Promise<BillingWebhookEvent>;
}

export class BillingWebhookError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'BillingWebhookError';
    this.status = status;
    this.code = code;
  }
}

const webhookPayloadSchema = z
  .object({
    provider: z.enum(['internal', 'manual', 'gateway']).optional(),
    event_id: z.string().trim().min(1).max(200).optional(),
    id: z.string().trim().min(1).max(200).optional(),
    event_type: z.string().trim().min(1).max(120).default('subscription.updated'),
    tenant_id: z.string().uuid(),
    plan_id: z.string().uuid().optional(),
    plan_code: z.string().trim().regex(/^[a-z0-9][a-z0-9_-]{1,39}$/).optional(),
    status: z.enum([
      'trialing',
      'active',
      'past_due',
      'canceled',
      'manual_pending',
      'paused',
    ]),
    occurred_at: z.string().datetime().optional(),
    current_period_start: z.string().datetime().optional(),
    current_period_end: z.string().datetime().nullable().optional(),
    provider_customer_id: z.string().trim().max(200).nullable().optional(),
    provider_subscription_id: z.string().trim().max(200).nullable().optional(),
    cancel_at_period_end: z.boolean().optional(),
    grace_until: z.string().datetime().nullable().optional(),
    manual_reference: z.string().trim().max(200).nullable().optional(),
  })
  .refine((data) => Boolean(data.event_id || data.id), {
    message: 'Webhook payload must include event_id or id',
  })
  .refine((data) => Boolean(data.plan_id || data.plan_code), {
    message: 'Webhook payload must include plan_id or plan_code',
  });

export function signWebhookBodyHmacSha256(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

function normalizeHexSignature(headerValue: string): string | null {
  const trimmed = headerValue.trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith('sha256=') ? trimmed.slice(7).trim() : trimmed;
  if (!/^[a-fA-F0-9]{64}$/.test(candidate)) {
    return null;
  }
  return candidate.toLowerCase();
}

export async function verifyHmacPaymentWebhookRequest(
  request: Request,
  expectedProvider: SubscriptionProvider,
  getSecret: () => string = getPaymentWebhookSecret
): Promise<BillingWebhookEvent> {
  let secret: string;
  try {
    secret = getSecret();
  } catch {
    throw new BillingWebhookError(
      503,
      'WEBHOOK_SECRET_NOT_CONFIGURED',
      'Payment webhook secret is not configured.'
    );
  }

  const signatureHeader =
    request.headers.get('x-billing-signature') ??
    request.headers.get('x-webhook-signature') ??
    '';
  const providedHex = normalizeHexSignature(signatureHeader);

  if (!providedHex) {
    throw new BillingWebhookError(
      401,
      'INVALID_SIGNATURE',
      'Missing or malformed webhook signature.'
    );
  }

  const rawBody = await request.text();
  if (!rawBody || Buffer.byteLength(rawBody, 'utf8') > 256 * 1024) {
    throw new BillingWebhookError(400, 'INVALID_BODY', 'Webhook request body is invalid.');
  }

  const expectedHex = signWebhookBodyHmacSha256(rawBody, secret);

  if (!safeEqual(providedHex, expectedHex)) {
    throw new BillingWebhookError(401, 'INVALID_SIGNATURE', 'Webhook signature verification failed.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    throw new BillingWebhookError(400, 'INVALID_JSON', 'Webhook body is not valid JSON.');
  }

  const parsed = webhookPayloadSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new BillingWebhookError(400, 'INVALID_PAYLOAD', 'Webhook payload schema validation failed.');
  }

  const data = parsed.data;
  if (data.provider && data.provider !== expectedProvider) {
    throw new BillingWebhookError(
      400,
      'PROVIDER_MISMATCH',
      'Webhook provider does not match endpoint provider.'
    );
  }

  const providerEventId = data.event_id ?? data.id ?? '';
  const nowIso = new Date().toISOString();

  return {
    provider: expectedProvider,
    providerEventId,
    eventType: data.event_type,
    tenantId: data.tenant_id,
    planId: data.plan_id,
    planCode: data.plan_code,
    status: data.status,
    currentPeriodStart: data.current_period_start ?? nowIso,
    currentPeriodEnd: data.current_period_end ?? null,
    occurredAt: data.occurred_at ?? null,
    hasExplicitPeriodStart: Boolean(data.current_period_start),
    ...(data.provider_customer_id !== undefined
      ? { providerCustomerId: data.provider_customer_id }
      : {}),
    ...(data.provider_subscription_id !== undefined
      ? { providerSubscriptionId: data.provider_subscription_id }
      : {}),
    ...(data.cancel_at_period_end !== undefined
      ? { cancelAtPeriodEnd: data.cancel_at_period_end }
      : {}),
    ...(data.grace_until !== undefined ? { graceUntil: data.grace_until } : {}),
    ...(data.manual_reference !== undefined ? { manualReference: data.manual_reference } : {}),
    rawPayload: {
      event_id: providerEventId,
      event_type: data.event_type,
      tenant_id: data.tenant_id,
      plan_id: data.plan_id ?? null,
      plan_code: data.plan_code ?? null,
      status: data.status,
      occurred_at: data.occurred_at ?? null,
      current_period_start: data.current_period_start ?? nowIso,
      current_period_end: data.current_period_end ?? null,
    },
  };
}

export interface ProviderDeps {
  adminClient?: SupabaseClient;
  getInstructions?: () => ManualBankInstructions;
  getWebhookSecret?: () => string;
}

export class ManualProvider implements BillingProvider {
  readonly id: SubscriptionProvider = 'manual';
  private readonly deps: ProviderDeps;

  constructor(deps: ProviderDeps = {}) {
    this.deps = deps;
  }

  async createCheckout(
    tenant: BillingTenantRef,
    plan: BillingPlanRef,
    options?: CheckoutRequestOptions
  ): Promise<CheckoutResult> {
    const admin = this.deps.adminClient ?? createAdminClient();
    const requestId = crypto.randomUUID();
    const instructions = (this.deps.getInstructions ?? getManualBillingInstructions)();
    const cleanRef = options?.manualReference?.trim()
      ? options.manualReference.trim().slice(0, 200)
      : null;

    const { error } = await admin.from('audit_logs').insert({
      actor_user_id: tenant.actorUserId ?? null,
      tenant_id: tenant.tenantId,
      action: 'billing.manual_request',
      target_type: 'subscription',
      target_id: tenant.tenantId,
      metadata: {
        request_id: requestId,
        tenant_slug: tenant.tenantSlug,
        plan_id: plan.id,
        plan_code: plan.code,
        plan_name: plan.name,
        price: plan.price,
        currency: plan.currency,
        provider: 'manual',
        status: 'pending_verification',
        ...(cleanRef ? { manual_reference: cleanRef } : {}),
      },
    });

    if (error) {
      logServerEvent('error', 'billing.manual_request.audit_failed', {
        tenantId: tenant.tenantId,
        code: error.code ?? 'unknown',
      });
      throw new Error('Unable to record manual billing request.');
    }

    return {
      url: `/app/${encodeURIComponent(tenant.tenantSlug)}/billing?request=${encodeURIComponent(requestId)}#manual-instructions`,
      requestId,
      instructions,
    };
  }

  async verifyWebhook(request: Request): Promise<BillingWebhookEvent> {
    return verifyHmacPaymentWebhookRequest(
      request,
      'manual',
      this.deps.getWebhookSecret ?? getPaymentWebhookSecret
    );
  }
}

export class HostedCheckoutStubProvider implements BillingProvider {
  readonly id: SubscriptionProvider = 'gateway';
  private readonly deps: ProviderDeps;

  constructor(deps: ProviderDeps = {}) {
    this.deps = deps;
  }

  async createCheckout(
    tenant: BillingTenantRef,
    plan: BillingPlanRef
  ): Promise<CheckoutResult> {
    const admin = this.deps.adminClient ?? createAdminClient();
    const requestId = crypto.randomUUID();

    const { error } = await admin.from('audit_logs').insert({
      actor_user_id: tenant.actorUserId ?? null,
      tenant_id: tenant.tenantId,
      action: 'billing.gateway_checkout_created',
      target_type: 'subscription',
      target_id: tenant.tenantId,
      metadata: {
        request_id: requestId,
        tenant_slug: tenant.tenantSlug,
        plan_id: plan.id,
        plan_code: plan.code,
        plan_name: plan.name,
        price: plan.price,
        currency: plan.currency,
        provider: 'gateway',
        status: 'pending_webhook',
      },
    });

    if (error) {
      logServerEvent('error', 'billing.gateway_checkout.audit_failed', {
        tenantId: tenant.tenantId,
        code: error.code ?? 'unknown',
      });
      throw new Error('Unable to initialize checkout session.');
    }

    return {
      url: `/app/${encodeURIComponent(tenant.tenantSlug)}/billing?checkout=stub&plan=${encodeURIComponent(plan.code)}&request=${encodeURIComponent(requestId)}`,
      requestId,
      instructions: null,
    };
  }

  async verifyWebhook(request: Request): Promise<BillingWebhookEvent> {
    return verifyHmacPaymentWebhookRequest(
      request,
      'gateway',
      this.deps.getWebhookSecret ?? getPaymentWebhookSecret
    );
  }
}

export function getBillingProvider(
  override?: SubscriptionProvider,
  deps: ProviderDeps = {}
): BillingProvider {
  const mode = override ?? getConfiguredBillingProviderName();
  if (mode === 'gateway') {
    return new HostedCheckoutStubProvider(deps);
  }
  return new ManualProvider(deps);
}
