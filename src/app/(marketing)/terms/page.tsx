import type { Metadata } from 'next';
import { MarketingHeader } from '@/components/marketing/marketing-header';
import { getPublicSupportEmail } from '@/lib/env';
import { enCopy } from '@/lib/i18n/en';

export const metadata: Metadata = {
  title: `Terms of Service (Draft) | ${enCopy.brandName}`,
  description:
    'Placeholder terms of service with legal review markers for SmartLead AI workspaces and hosted forms.',
};

export default function TermsPage() {
  const supportEmail = getPublicSupportEmail();

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 safe-bottom-pad">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <MarketingHeader active="terms" maxWidth="narrow" />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10 focus:outline-none"
      >
        <div
          role="note"
          className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950"
        >
          TODO (Legal Review Required): These Terms of Service are a pilot placeholder and must be
          reviewed and finalized by qualified legal counsel before commercial launch.
        </div>

        <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
          <header className="border-b border-slate-200 pb-4">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Terms of Service
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Pilot Release Placeholder · Applies to SmartLead AI workspaces and hosted forms
            </p>
          </header>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">1. Service scope</h2>
            <p>
              SmartLead AI provides lead intake forms, CSV import/export, AI-assisted qualification
              and reply drafting, outbound email configuration, and follow-up tracking for business
              workspaces.
            </p>
            <p className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              TODO [Legal Review]: Identify the contracting legal entity, acceptance mechanics,
              effective date, and SLA / uptime disclaimer terms.
            </p>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              2. Human review &amp; outbound messaging responsibility
            </h2>
            <p>
              AI-generated summaries and draft replies are suggestions only. Workspace owners and
              staff remain solely responsible for verifying pricing, availability, compliance
              wording, and recipient consent before sending messages or enabling auto-send.
            </p>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              3. Lawful lead collection &amp; billing terms
            </h2>
            <p>
              By importing leads or sharing a hosted form, you confirm you have a lawful basis to
              collect and contact those leads and will honor unsubscribe and erasure requests.
            </p>
            <p className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              TODO [Legal Review]: Add subscription billing, renewal, manual invoice verification,
              refund policy, and quota overage terms.
            </p>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              4. Liability limits, governing law &amp; disputes
            </h2>
            <p className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              TODO [Legal Review]: Draft limitation of liability cap, indemnification, warranty
              disclaimers, governing law, jurisdiction, and dispute resolution clauses.
            </p>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              5. Account deletion &amp; support
            </h2>
            <p className="wrap-anywhere">
              Workspace owners may export eligible lead data, erase lead personal data, or delete
              their workspace at any time. For support, contact{' '}
              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex min-h-11 items-center font-medium text-teal-800 underline underline-offset-2 wrap-anywhere"
              >
                {supportEmail}
              </a>
              .
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
