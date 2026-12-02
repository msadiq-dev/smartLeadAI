import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';

export function OverLimitBanner({
  tenantSlug,
  overQuotaCount,
  singleLead = false,
}: {
  tenantSlug: string;
  overQuotaCount: number;
  singleLead?: boolean;
}) {
  if (!singleLead && overQuotaCount <= 0) {
    return null;
  }

  return (
    <div
      role="status"
      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
        <p className="min-w-0 wrap-anywhere">
          <strong className="font-semibold">Over limit:</strong>{' '}
          {singleLead
            ? 'This lead was captured after your workspace reached its monthly lead quota. It was saved safely so no inquiry is lost.'
            : `${overQuotaCount} ${overQuotaCount === 1 ? 'lead was' : 'leads were'} captured after your workspace reached its monthly plan limit. Every inquiry is saved safely for manual follow-up.`}
        </p>
      </div>
      <Link
        href={`/app/${encodeURIComponent(tenantSlug)}/billing`}
        className="inline-flex min-h-11 items-center text-xs font-semibold text-amber-900 underline underline-offset-2 shrink-0 hover:text-amber-950"
      >
        Manage plan &amp; limits
      </Link>
    </div>
  );
}
