'use server';

import { revalidatePath } from 'next/cache';
import { sanitizeEmailHeaderText } from '@/lib/email/html';
import { getEmailSenderConfig, getMailTransport } from '@/lib/email/transport';
import { normalizePlanRow } from '@/lib/plans/normalize';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import { requestUpgradeSchema } from '@/lib/validation/plans';

export interface RequestUpgradeResult {
  ok: boolean;
  message: string;
}

export async function requestPlanUpgradeAction(input: {
  requestedPlanCode?: string;
  note?: string;
}): Promise<RequestUpgradeResult> {
  const parsed = requestUpgradeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? 'Invalid upgrade request details.',
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();
  const admin = createAdminClient();

  const { data: allowed } = await admin.rpc('hit_rate_limit', {
    p_key: `upgrade_req:${membership.tenant.id}`,
    p_max: 3,
    p_window_seconds: 3600,
  });

  if (allowed === false) {
    return {
      ok: false,
      message:
        'An upgrade request was already sent recently. Please wait before submitting another.',
    };
  }

  const [subRes, plansRes] = await Promise.all([
    supabase
      .from('subscriptions')
      .select('plan_id, status, plans(*)')
      .eq('tenant_id', membership.tenant.id)
      .in('status', ['active', 'trialing', 'past_due'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from('plans').select('*').eq('active', true),
  ]);

  const allPlans = (plansRes.data ?? []).map((row) =>
    normalizePlanRow(row as unknown as Record<string, unknown>)
  );

  const joinedPlanRaw = subRes.data?.plans ?? null;
  const joinedPlanObj = Array.isArray(joinedPlanRaw)
    ? (joinedPlanRaw[0] ?? null)
    : joinedPlanRaw;
  const currentPlan = joinedPlanObj
    ? normalizePlanRow(joinedPlanObj as unknown as Record<string, unknown>)
    : allPlans.find((p) => p.id === subRes.data?.plan_id) ?? null;

  const requestedCode = parsed.data.requestedPlanCode.trim();
  const requestedPlan = requestedCode
    ? allPlans.find((p) => p.code === requestedCode || p.id === requestedCode) ??
      null
    : null;

  let senderConfig: ReturnType<typeof getEmailSenderConfig>;
  let transport: ReturnType<typeof getMailTransport>;
  try {
    senderConfig = getEmailSenderConfig();
    transport = getMailTransport();
  } catch (err) {
    const safeMsg =
      err instanceof Error
        ? err.message
        : 'Email server configuration is incomplete.';
    return { ok: false, message: safeMsg };
  }

  const ownerEmail =
    process.env.PLATFORM_OWNER_EMAIL?.trim() || senderConfig.fromAddress;
  const requesterEmail = sanitizeEmailHeaderText(
    membership.user.email ||
      membership.tenant.support_email ||
      senderConfig.fromAddress
  );
  const safeRequesterName = sanitizeEmailHeaderText(
    membership.user.displayName || 'Workspace member'
  );

  const subject = sanitizeEmailHeaderText(
    `[SmartLead AI] Plan upgrade request: ${membership.tenant.name}`
  );

  const textLines = [
    'A workspace has requested a plan upgrade during the SmartLead AI pilot.',
    '',
    `Workspace: ${membership.tenant.name} (${membership.tenant.slug})`,
    `Tenant ID: ${membership.tenant.id}`,
    `Requested by: ${safeRequesterName} <${requesterEmail}>`,
    `Role: ${membership.role}`,
    `Current plan: ${currentPlan ? `${currentPlan.name} (${currentPlan.code})` : 'None'}`,
    `Subscription status: ${subRes.data?.status ?? 'none'}`,
    `Requested plan: ${requestedPlan ? `${requestedPlan.name} (${requestedPlan.code})` : requestedCode || 'Not specified'}`,
    '',
    'Notes from customer:',
    parsed.data.note || '(No additional notes provided)',
    '',
    'To activate after verifying bank or mobile-wallet transfer, visit /admin and run Activate Plan.',
  ];

  let providerMessageId: string | null = null;
  try {
    const info = await transport.sendMail({
      from: {
        name: sanitizeEmailHeaderText(senderConfig.fromName) || 'SmartLead AI',
        address: senderConfig.fromAddress,
      },
      to: ownerEmail,
      replyTo: requesterEmail,
      subject,
      text: textLines.join('\n'),
    });
    providerMessageId = info.messageId ?? null;
  } catch {
    return {
      ok: false,
      message:
        'Could not send your upgrade request email right now. Please check Email settings or try again shortly.',
    };
  }

  await admin.from('audit_logs').insert({
    tenant_id: membership.tenant.id,
    actor_user_id: membership.user.id,
    action: 'plan_upgrade_requested',
    details: {
      current_plan_code: currentPlan?.code ?? null,
      requested_plan_code: requestedPlan?.code ?? (requestedCode || null),
      note: parsed.data.note || null,
      provider_message_id: providerMessageId,
    },
  });

  revalidatePath('/app/usage');
  revalidatePath('/admin/audit');

  return {
    ok: true,
    message:
      'Upgrade request sent. Our team will share bank or mobile-wallet transfer details shortly.',
  };
}
