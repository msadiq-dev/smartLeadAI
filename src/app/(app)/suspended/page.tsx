import { redirect } from 'next/navigation';
import { AccountSuspendedView } from '@/components/workspace/account-suspended-view';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';

export const dynamic = 'force-dynamic';

export default async function SuspendedWorkspacePage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    redirect('/login');
  }

  if (context.workspace) {
    redirect('/dashboard');
  }

  if (!context.suspendedWorkspace) {
    redirect('/onboarding');
  }

  return (
    <AccountSuspendedView
      workspaceName={context.suspendedWorkspace.name}
      userEmail={context.email}
      supportEmail={context.suspendedWorkspace.supportEmail}
      role={context.suspendedWorkspace.role}
    />
  );
}
