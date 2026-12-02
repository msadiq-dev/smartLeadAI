import type { Metadata } from 'next';
import { MarketingHeader } from '@/components/marketing/marketing-header';
import { getPublicSupportEmail } from '@/lib/env';
import { enCopy } from '@/lib/i18n/en';

export const metadata: Metadata = {
  title: `Privacy Policy (Draft) | ${enCopy.brandName}`,
  description:
    'Placeholder privacy policy with legal review markers describing how SmartLead AI processes lead inquiry data.',
};

export default function PrivacyPolicyPage() {
  const supportEmail = getPublicSupportEmail('privacy@smartlead-pilot.example');

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 safe-bottom-pad">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <MarketingHeader active="privacy" maxWidth="narrow" />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10 focus:outline-none"
      >
        <div
          role="note"
          className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950"
        >
          TODO (Legal Review Required): This Privacy Policy is a pilot placeholder and must be
          reviewed and finalized by qualified legal counsel before commercial launch.
        </div>

        <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
          <header className="border-b border-slate-200 pb-4">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Privacy Policy
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Pilot Release Placeholder · Applies to SmartLead AI workspaces and hosted inquiry forms
            </p>
          </header>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              1. Data controller &amp; workspace ownership
            </h2>
            <p>
              When you submit a hosted inquiry form, your details are collected on behalf of the
              specific business named on that form (&ldquo;Workspace Owner&rdquo;). SmartLead AI
              stores that inquiry inside the workspace&apos;s isolated database tenant.
            </p>
            <p className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              TODO [Legal Review]: Insert registered legal entity name, corporate registration
              number, physical address, and designated Data Protection Officer (DPO) contact details.
            </p>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">2. Data we collect</h2>
            <ul className="list-disc space-y-1.5 ps-5">
              <li>
                <span className="font-medium text-slate-900">Lead inquiry data:</span> full name,
                email address and/or phone/WhatsApp number, preferred reply language, inquiry
                message, and consent basis/timestamp.
              </li>
              <li>
                <span className="font-medium text-slate-900">Workspace account data:</span> business
                name, workspace support email, user display name, role, and authentication records
                managed via Supabase Auth.
              </li>
              <li>
                <span className="font-medium text-slate-900">Security &amp; abuse prevention:</span>{' '}
                Cloudflare Turnstile anti-bot checks on public forms, rate-limit counters, and
                audit log metadata.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              3. AI draft generation &amp; subprocessors
            </h2>
            <p>
              To assist workspace staff, SmartLead AI sends only approved business knowledge facts,
              first name/inquiry text, and preferred language from our server to the configured AI
              model to draft suggested replies for review. Lead email addresses and phone numbers
              are excluded from AI prompt payloads.
            </p>
            <p className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              TODO [Legal Review]: Verify complete subprocessor list, cross-border transfer
              safeguards (SCCs / regional residency), and DPA URLs for hosting, database/auth,
              transactional email, AI inference, and anti-bot providers.
            </p>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">4. Retention &amp; erasure</h2>
            <p>
              Workspace owners can export leads (on eligible plans), erase personal data on
              individual leads, or permanently delete their workspace.
            </p>
            <p className="rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              TODO [Legal Review]: Confirm exact statutory retention windows for active leads,
              erased-lead anonymized audit logs, and backup purge cycles for your operating
              jurisdiction.
            </p>
          </section>

          <section className="space-y-2 text-base sm:text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-semibold text-slate-900">
              5. Individual rights &amp; contact
            </h2>
            <p className="wrap-anywhere">
              Inquirers may contact the business named on the inquiry form to request access,
              correction, or erasure of their inquiry. Workspace owners can manage requests directly
              from lead controls or{' '}
              <span className="font-mono text-xs">Settings → Workspace</span>, or email{' '}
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
