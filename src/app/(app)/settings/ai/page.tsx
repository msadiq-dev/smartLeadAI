import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { SettingsNav } from '@/components/settings/settings-nav';
import { AiSettingsManager } from '@/components/ai/ai-settings-manager';
import { getAiSettingsAndKnowledge } from '@/lib/ai/queries';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';

export const dynamic = 'force-dynamic';

export default async function AiSettingsPage() {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const data = await getAiSettingsAndKnowledge(context.workspace.tenantId);

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            AI &amp; Knowledge Base
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage verified agency knowledge and AI qualification settings for{' '}
            {context.workspace.name}.
          </p>
        </div>

        <SettingsNav />

        <AiSettingsManager
          isOwner={context.workspace.role === 'owner'}
          initialSettings={data.settings}
          initialKnowledge={data.knowledgeItems}
          approvedCount={data.approvedCount}
          approvedChars={data.approvedChars}
          exceedsPromptCap={data.exceedsPromptCap}
          aiUsage={{
            aiCallsUsed: data.usage.aiCallsUsed,
            aiCallsLimit: data.usage.aiCallsLimit,
          }}
        />
      </div>
    </AppShell>
  );
}
