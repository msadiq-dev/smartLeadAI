'use server';

import { revalidatePath } from 'next/cache';
import { getSafeErrorMessage } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { getCurrentTenant } from '@/lib/tenant';
import { automationSettingsSchema } from '@/lib/validation/knowledge';

export interface AiSettingsActionResult {
  ok: boolean;
  message: string;
}

export async function updateAutomationSettingsAction(input: {
  ai_enabled: boolean;
  auto_send_enabled: boolean;
  auto_send_confirmed?: boolean;
  followup_enabled: boolean;
  delay_hours: number;
}): Promise<AiSettingsActionResult> {
  const membership = await getCurrentTenant();
  if (!membership) {
    return { ok: false, message: 'Please sign in to an active workspace.' };
  }
  if (membership.role !== 'owner') {
    return {
      ok: false,
      message: 'Only workspace owners can update AI and automation settings.',
    };
  }

  const parsed = automationSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid AI settings.',
    };
  }

  const supabase = await createClient();

  const { data: current } = await supabase
    .from('automation_settings')
    .select('auto_send_enabled')
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  const wasAutoSendEnabled = current?.auto_send_enabled ?? false;

  // Enforce confirmation server-side when turning auto-send from off to on.
  if (
    !wasAutoSendEnabled &&
    parsed.data.auto_send_enabled &&
    !parsed.data.auto_send_confirmed
  ) {
    return {
      ok: false,
      message: 'Please confirm the warning dialog before enabling auto-send.',
    };
  }

  const { error } = await supabase.from('automation_settings').upsert(
    {
      tenant_id: membership.tenant.id,
      ai_enabled: parsed.data.ai_enabled,
      auto_send_enabled: parsed.data.auto_send_enabled,
      followup_enabled: parsed.data.followup_enabled,
      delay_hours: parsed.data.delay_hours,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'tenant_id' }
  );

  if (error) {
    return { ok: false, message: getSafeErrorMessage(error) };
  }

  revalidatePath('/app/ai-settings');
  return { ok: true, message: 'AI and automation settings saved.' };
}
