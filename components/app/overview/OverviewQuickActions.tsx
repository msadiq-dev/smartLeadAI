'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Code2, Link2, Upload } from 'lucide-react';
import { NewLeadDialog } from '@/components/app/leads/NewLeadDialog';
import { useToast } from '@/components/ui/ToastProvider';

interface OverviewQuickActionsProps {
  publicFormUrl: string | null;
  embedSnippet: string | null;
}

export function OverviewQuickActions({
  publicFormUrl,
  embedSnippet,
}: OverviewQuickActionsProps) {
  const { showToast } = useToast();
  const [copiedType, setCopiedType] = useState<'link' | 'embed' | null>(null);

  async function copyText(
    value: string | null,
    type: 'link' | 'embed',
    successMessage: string
  ) {
    if (!value) {
      showToast('No active public form is configured yet.', 'error');
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
      showToast(successMessage, 'success');
    } catch {
      showToast('Could not access clipboard. Please copy manually.', 'error');
    }
  }

  return (
    <div
      aria-label="Quick actions"
      className="flex flex-wrap items-center gap-2.5"
    >
      <NewLeadDialog />

      <Link
        href="/app/import"
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
      >
        <Upload className="h-4 w-4" aria-hidden="true" />
        <span>Import CSV</span>
      </Link>

      <button
        type="button"
        disabled={!publicFormUrl}
        onClick={() =>
          copyText(publicFormUrl, 'link', 'Public form link copied.')
        }
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {copiedType === 'link' ? (
          <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        ) : (
          <Link2 className="h-4 w-4" aria-hidden="true" />
        )}
        <span>
          {copiedType === 'link' ? 'Link copied' : 'Copy public form link'}
        </span>
      </button>

      <button
        type="button"
        disabled={!embedSnippet}
        onClick={() =>
          copyText(embedSnippet, 'embed', 'Embed iframe snippet copied.')
        }
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {copiedType === 'embed' ? (
          <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
        ) : (
          <Code2 className="h-4 w-4" aria-hidden="true" />
        )}
        <span>
          {copiedType === 'embed' ? 'Embed copied' : 'Copy embed snippet'}
        </span>
      </button>
    </div>
  );
}
