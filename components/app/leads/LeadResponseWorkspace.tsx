'use client';

import { useCallback, useState } from 'react';
import type { AiLanguage } from '@/lib/ai/schema';
import { LeadAiPanel, type LeadAiAnalysisRow } from './LeadAiPanel';
import { LeadEmailReplyForm } from './LeadEmailReplyForm';

interface LeadResponseWorkspaceProps {
  leadId: string;
  leadPhone: string | null;
  leadEmail: string | null;
  leadStatus: string;
  isSuppressed: boolean;
  businessName: string;
  replyToAddress: string;
  timezone: string;
  analysis: LeadAiAnalysisRow | null;
  missingInformation: string[];
}

function normalizeInitialLanguage(raw: string | null | undefined): AiLanguage {
  if (raw === 'ur') return 'ur';
  if (raw === 'roman_ur' || raw === 'roman_urdu') return 'roman_ur';
  return 'en';
}

export function LeadResponseWorkspace({
  leadId,
  leadPhone,
  leadEmail,
  leadStatus,
  isSuppressed,
  businessName,
  replyToAddress,
  timezone,
  analysis,
  missingInformation,
}: LeadResponseWorkspaceProps) {
  const [liveDraft, setLiveDraft] = useState(analysis?.suggested_reply ?? '');
  const [liveLanguage, setLiveLanguage] = useState<AiLanguage>(
    normalizeInitialLanguage(analysis?.reply_language)
  );

  const handleDraftChange = useCallback(
    (nextDraft: string, nextLang: AiLanguage) => {
      setLiveDraft(nextDraft);
      setLiveLanguage(nextLang);
    },
    []
  );

  return (
    <div className="space-y-6">
      <LeadAiPanel
        leadId={leadId}
        leadPhone={leadPhone}
        timezone={timezone}
        analysis={analysis}
        missingInformation={missingInformation}
        onDraftChange={handleDraftChange}
      />

      <LeadEmailReplyForm
        leadId={leadId}
        leadEmail={leadEmail}
        leadStatus={leadStatus}
        isSuppressed={isSuppressed}
        businessName={businessName}
        replyToAddress={replyToAddress}
        currentDraft={liveDraft}
        replyLanguage={liveLanguage}
      />
    </div>
  );
}
