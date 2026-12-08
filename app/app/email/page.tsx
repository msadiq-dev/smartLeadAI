import type { Metadata } from 'next';
import { EmailSettingsPanel } from '@/components/app/email/EmailSettingsPanel';
import { getEmailRuntimeSummary } from '@/lib/email/transport';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Email Settings',
};

export default async function EmailSettingsPage() {
  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const { data: logs } = await supabase
    .from('email_logs')
    .select('id, to_email, subject, status, error_text, created_at')
    .eq('tenant_id', membership.tenant.id)
    .order('created_at', { ascending: false })
    .limit(15);

  const { fromAddress, smtpSummary } = getEmailRuntimeSummary();

  const replyToAddress =
    membership.tenant.support_email?.trim() ||
    membership.user.email ||
    'Not configured';

  return (
    <section aria-labelledby="email-settings-heading" className="space-y-5">
      <div>
        <h1
          id="email-settings-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Email Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Verify SMTP delivery, inspect your sender identity, and review DNS
          authentication for {membership.tenant.name}.
        </p>
      </div>

      <EmailSettingsPanel
        senderName={membership.tenant.name}
        fromAddress={fromAddress}
        replyToAddress={replyToAddress}
        userEmail={membership.user.email}
        smtpSummary={smtpSummary}
        timezone={membership.tenant.timezone}
        recentLogs={logs ?? []}
      />
    </section>
  );
}
