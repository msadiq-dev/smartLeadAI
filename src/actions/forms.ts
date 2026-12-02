'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import {
  parseAllowedOrigins,
  updatePublicFormSchema,
} from '@/lib/validation/leads';
import type { ActionResult } from '@/actions/leads';

export async function updatePublicFormAction(
  rawInput: unknown
): Promise<
  ActionResult<{ active: boolean; allowedOrigins: string[]; successMessage: string | null }>
> {
  const context = await getCurrentWorkspaceContext();
  if (!context || !context.workspace || context.workspace.status !== 'active') {
    return { ok: false, error: 'Authentication and an active workspace are required.' };
  }

  if (context.workspace.role !== 'owner' && context.workspace.role !== 'admin') {
    return { ok: false, error: 'Only workspace owners or admins can update public form settings.' };
  }

  const parsed = updatePublicFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: 'Invalid form settings.' };
  }

  const originResult = parseAllowedOrigins(parsed.data.allowedOriginsText);
  if (!originResult.valid) {
    return { ok: false, error: originResult.error };
  }

  const cleanSuccessMessage = parsed.data.successMessage?.trim() || null;

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from('lead_forms')
    .update({
      active: parsed.data.active,
      allowed_origins: originResult.origins,
      success_message: cleanSuccessMessage,
    })
    .eq('tenant_id', context.workspace.tenantId)
    .eq('id', parsed.data.formId)
    .select('id, active, allowed_origins, success_message')
    .maybeSingle();

  if (error || !updated) {
    return { ok: false, error: 'Unable to update public form settings.' };
  }

  const admin = createAdminClient();
  await admin.from('audit_logs').insert({
    actor_user_id: context.userId,
    tenant_id: context.workspace.tenantId,
    action: 'lead_form.updated',
    target_type: 'lead_form',
    target_id: updated.id as string,
    metadata: {
      active: updated.active,
      allowed_origins_count: originResult.origins.length,
      has_custom_success_message: Boolean(cleanSuccessMessage),
    },
  });

  revalidatePath('/forms');
  return {
    ok: true,
    data: {
      active: Boolean(updated.active),
      allowedOrigins: originResult.origins,
      successMessage: (updated.success_message as string | null) ?? null,
    },
  };
}
