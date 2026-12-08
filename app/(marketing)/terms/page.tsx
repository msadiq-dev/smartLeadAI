import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export const metadata = buildMetadata({
  title: 'Terms of Service | SmartLead AI',
  description:
    'Template terms of service governing SmartLead AI workspaces, AI draft review responsibilities, anti-spam rules, and pilot billing.',
  path: '/terms',
});

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <article className="rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-10">
        <header className="border-b border-[#1C1C1A]/12 pb-6">
          <p className="text-xs font-medium text-[#C4552D]">
            Legal notice: These template terms must be reviewed and finalized by
            a qualified lawyer before commercial launch.
          </p>
          <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#1C1C1A]">
            Terms of Service
          </h1>
          <p className="mt-2 text-sm text-[#4A4945]">
            Standard terms governing access to SmartLead AI workspaces,
            lead-management workflows, and pilot subscriptions.
          </p>
        </header>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#4A4945]">
          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              1. Workspace accounts and authorized users
            </h2>
            <p>
              Workspace owners are responsible for safeguarding account
              credentials, inviting only authorized team members, and assigning
              appropriate Owner or Staff permissions within their agency.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              2. Human review of AI-assisted drafts
            </h2>
            <p>
              SmartLead AI generates reply drafts strictly from facts approved in
              your workspace Knowledge Base. You are solely responsible for
              reviewing outgoing messages, confirming property pricing, plot
              availability, and legal status, and deciding whether any optional
              automation setting is enabled.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              3. Acceptable messaging and consent compliance
            </h2>
            <p>
              You agree to upload or contact only prospects from whom you hold
              lawful permission to respond, to honor all unsubscribe requests,
              and not to use the platform for unsolicited bulk messaging.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              4. Service quotas and pilot billing
            </h2>
            <p>
              Monthly usage is governed by your active plan limits for leads, AI
              analyses, emails, and team seats. Pilot upgrades arranged via
              bank transfer or mobile wallet take effect once confirmed by the
              platform administrator and may be downgraded or cancelled anytime.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              5. Service availability and data ownership
            </h2>
            <p>
              You retain ownership of all lead records and knowledge items added
              to your workspace. While we apply industry-standard protections and
              backups, the pilot service is provided on an as-available basis.
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-5 border-t border-[#1C1C1A]/12 pt-5 text-sm">
          <Link
            href="/privacy"
            className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
          >
            Read Privacy Policy
          </Link>
          <Link
            href="/contact"
            className="font-medium text-[#4A4945] underline underline-offset-4 hover:text-[#1C1C1A]"
          >
            Contact support
          </Link>
        </div>
      </article>
    </div>
  );
}
