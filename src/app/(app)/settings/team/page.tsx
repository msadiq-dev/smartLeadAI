import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { SettingsNav } from '@/components/settings/settings-nav';
import { TeamInvitePanel } from '@/components/workspace/team-invite-panel';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { getWorkspaceUsageAndTeam } from '@/lib/reminders/queries';

export const dynamic = 'force-dynamic';

export default async function TeamSettingsPage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const details = await getWorkspaceUsageAndTeam(context.workspace.tenantId);

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Team members</h1>
          <p className="mt-1 text-sm text-slate-600">
            Invite teammates, manage staff and admin roles, and monitor seat usage for{' '}
            {context.workspace.name}.
          </p>
        </div>

        <SettingsNav />

        <TeamInvitePanel
          tenantSlug={context.workspace.slug}
          timezone={context.workspace.timezone}
          callerRole={context.workspace.role}
          seatsLimit={details.seatsLimit}
          members={details.teamMembers}
        />
      </div>
    </AppShell>
  );
}
