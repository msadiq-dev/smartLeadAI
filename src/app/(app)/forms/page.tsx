import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { PublicFormSettingsCard } from '@/components/forms/public-form-settings-card';
import { getPublicEnv } from '@/lib/env';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { getTenantPublicForm } from '@/lib/leads/queries';

export const dynamic = 'force-dynamic';

export default async function FormsPage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const form = await getTenantPublicForm(context.workspace.tenantId);
  const baseUrl = getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, '');

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Public inquiry form</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage your hosted lead capture link for {context.workspace.name}.
          </p>
        </div>

        {form ? (
          <PublicFormSettingsCard
            form={form}
            hostedUrl={`${baseUrl}/f/${form.publicKey}`}
            userRole={context.workspace.role}
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            No public form is configured for this workspace.
          </div>
        )}
      </div>
    </AppShell>
  );
}
