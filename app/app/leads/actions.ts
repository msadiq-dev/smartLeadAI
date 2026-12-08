'use server';

import { revalidatePath } from 'next/cache';
import {
  getSafeErrorMessage,
  mapDatabaseError,
  type AppErrorCode,
} from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import { normalizePhoneToE164PK } from '@/lib/validation/intake';
import { createManualLeadSchema } from '@/lib/validation/leads';

export interface CreateManualLeadResult {
  ok: boolean;
  message: string;
  code?: AppErrorCode;
  leadId?: string;
}

export async function createManualLeadAction(input: {
  name: string;
  email: string;
  phone: string;
  inquiry: string;
  sourceDetail: string;
  consentBasis: string;
  language: string;
}): Promise<CreateManualLeadResult> {
  const parsed = createManualLeadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Please check the lead details.',
    };
  }

  const phoneResult = normalizePhoneToE164PK(parsed.data.phone);
  if (!phoneResult.ok) {
    return {
      ok: false,
      message: phoneResult.error,
    };
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  // Insert with the signed-in user's client so RLS enforces tenant isolation;
  // database triggers handle deduplication flags and phone cleanup.
  const { data: createdLead, error: insertError } = await supabase
    .from('leads')
    .insert({
      tenant_id: membership.tenant.id,
      name: parsed.data.name,
      email: parsed.data.email || null,
      phone: phoneResult.phone,
      inquiry: parsed.data.inquiry || null,
      source: 'manual',
      source_detail: parsed.data.sourceDetail,
      status: 'new',
      consent_basis: parsed.data.consentBasis,
      consent_at: new Date().toISOString(),
      language: parsed.data.language || null,
    })
    .select('id')
    .single();

  if (insertError || !createdLead) {
    const mapped = mapDatabaseError(insertError);
    return {
      ok: false,
      code: mapped.code,
      message: mapped.message,
    };
  }

  const { error: eventError } = await supabase.from('lead_events').insert({
    tenant_id: membership.tenant.id,
    lead_id: createdLead.id,
    event_type: 'created',
    actor_user_id: membership.user.id,
    payload: {
      source: 'manual',
      source_detail: parsed.data.sourceDetail,
    },
  });

  if (eventError) {
    return {
      ok: false,
      message: getSafeErrorMessage(eventError),
    };
  }

  revalidatePath('/app');
  revalidatePath('/app/leads');
  return {
    ok: true,
    message: 'Lead created.',
    leadId: createdLead.id,
  };
}
