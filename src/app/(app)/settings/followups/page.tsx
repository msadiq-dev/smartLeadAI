import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { SettingsNav } from '@/components/settings/settings-nav';
import { FollowupSettingsForm } from '@/components/settings/followup-settings-form';
import { getTenantAutomationSettings } from '@/lib/ai/queries';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';

export const dynamic = 'force-dynamic';

export default async function FollowupSettingsPage() {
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
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Follow-up settings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Control automatic follow-up reminder scheduling, delay intervals, and per-lead caps for{' '}
            {context.workspace.name}.
          </p>
        </div>

        <SettingsNav />

        <FollowupSettingsForm
          isOwner={context.workspace.role === 'owner'}
          initialFollowupEnabled={settings.followupEnabled}
          initialDelayHours={settings.delayHours}
          initialMaxFollowups={settings.maxFollowups}
        />
      </div>
    </AppShell>
  );
}
