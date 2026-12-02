'use client';

import { useState } from 'react';
import { LeadAiPanel } from '@/components/leads/lead-ai-panel';
import { LeadReplyComposer } from '@/components/leads/lead-reply-composer';
import type { AiStatus, LeadAiAnalysisView, LeadStatus } from '@/types/database';

export function LeadEngagementPanel({
  leadId,
  leadStatus,
  leadEmail,
  leadPhone,
  isEmailSuppressed,
  leadAiStatus,
  dailyCapExceeded = false,
  analyses,
  aiEnabled,
  aiCallsUsed,
  aiCallsLimit,
  workspaceName,
  workspaceTimezone,
}: {
  leadId: string;
  leadStatus: LeadStatus;
  leadEmail: string | null;
  leadPhone: string | null;
  isEmailSuppressed: boolean;
  leadAiStatus: AiStatus;
  dailyCapExceeded?: boolean;
  analyses: LeadAiAnalysisView[];
  aiEnabled: boolean;
  aiCallsUsed: number;
  aiCallsLimit: number | null;
  workspaceName: string;
  workspaceTimezone: string;
}) {
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string | null>(
    analyses[0]?.id ?? null
  );
  const [lastTopId, setLastTopId] = useState<string | null>(analyses[0]?.id ?? null);

  const currentTopId = analyses[0]?.id ?? null;
  if (currentTopId && currentTopId !== lastTopId) {
    setLastTopId(currentTopId);
    setSelectedAnalysisId(currentTopId);
  }

  const activeAnalysis =
    analyses.find((a) => a.id === selectedAnalysisId) ?? analyses[0] ?? null;

  return (
    <div className="contents lg:flex lg:flex-col lg:gap-6">
      <LeadAiPanel
        leadId={leadId}
        leadAiStatus={leadAiStatus}
        dailyCapExceeded={dailyCapExceeded}
        analyses={analyses}
        aiEnabled={aiEnabled}
        aiCallsUsed={aiCallsUsed}
        aiCallsLimit={aiCallsLimit}
        workspaceTimezone={workspaceTimezone}
        selectedAnalysisId={activeAnalysis?.id ?? null}
        onSelectAnalysis={(analysis) => setSelectedAnalysisId(analysis.id)}
      />

      <LeadReplyComposer
        leadId={leadId}
        leadStatus={leadStatus}
        leadEmail={leadEmail}
        leadPhone={leadPhone}
        isEmailSuppressed={isEmailSuppressed}
        workspaceName={workspaceName}
        activeAnalysis={activeAnalysis}
      />
    </div>
  );
}
