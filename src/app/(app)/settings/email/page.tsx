import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { SettingsNav } from '@/components/settings/settings-nav';
import { EmailSettingsForm } from '@/components/settings/email-settings-form';
import { getTenantAutomationSettings } from '@/lib/ai/queries';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';

export const dynamic = 'force-dynamic';

export default async function EmailSettingsPage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const settings = await getTenantAutomationSettings(context.workspace.tenantId);

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Email settings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure sender identity, verify delivery with a test email, and manage auto-send
            protection for {context.workspace.name}.
          </p>
        </div>

        <SettingsNav />

        <EmailSettingsForm
          isOwner={context.workspace.role === 'owner'}
          userEmail={context.email}
          timezone={context.workspace.timezone}
          initialSenderName={settings.senderName || context.workspace.name}
          initialReplyToEmail={settings.replyToEmail || context.workspace.supportEmail || ''}
          initialAutoSendTestedAt={settings.autoSendTestedAt}
          initialAutoSendEnabled={settings.autoSendEnabled}
        />
      </div>
    </AppShell>
  );
}
