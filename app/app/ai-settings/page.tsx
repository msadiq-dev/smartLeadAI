import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AiSettingsForm,
  type AutomationSettingsValues,
} from '@/components/app/ai-settings/AiSettingsForm';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'AI Settings',
};

export default async function AiSettingsPage() {
  const membership = await requireCurrentTenant();
  const isOwner = membership.role === 'owner';
  const supabase = await createClient();

  const { data: settingsRow } = await supabase
    .from('automation_settings')
    .select('ai_enabled, auto_send_enabled, followup_enabled, delay_hours')
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  const initialSettings: AutomationSettingsValues = {
    ai_enabled: settingsRow?.ai_enabled ?? true,
    auto_send_enabled: settingsRow?.auto_send_enabled ?? false,
    followup_enabled: settingsRow?.followup_enabled ?? false,
    delay_hours: settingsRow?.delay_hours ?? 24,
  };

  return (
    <section aria-labelledby="ai-settings-heading" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            id="ai-settings-heading"
            className="text-2xl font-semibold tracking-tight text-slate-900"
          >
            AI &amp; Automation Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Control how AI drafting and follow-up reminders behave in{' '}
            {membership.tenant.name}.
          </p>
        </div>

        {isOwner && (
          <Link
            href="/app/jobs"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50"
          >
            View background jobs
          </Link>
        )}
      </div>

      <AiSettingsForm initialSettings={initialSettings} isOwner={isOwner} />
    </section>
  );
}
