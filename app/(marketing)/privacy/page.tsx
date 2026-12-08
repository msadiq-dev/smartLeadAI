import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export const metadata = buildMetadata({
  title: 'Privacy Policy | SmartLead AI',
  description:
    'How SmartLead AI and participating businesses handle inquiry contact details, consent, and opt-out requests.',
  path: '/privacy',
});

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <article className="rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-10">
        <header className="border-b border-[#1C1C1A]/12 pb-6">
          <p className="text-xs font-medium text-[#C4552D]">
            Legal notice: This template policy must be reviewed and finalized by
            a qualified lawyer before commercial launch.
          </p>
          <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#1C1C1A]">
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm text-[#4A4945]">
            How inquiry data is collected, used, and protected across SmartLead
            AI workspaces and hosted inquiry forms.
          </p>
        </header>

        <div className="mt-6 space-y-6 text-sm leading-relaxed text-[#4A4945]">
          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              1. Information submitted on inquiry forms
            </h2>
            <p>
              When you submit a hosted inquiry form or contact request, we
              collect the contact details and inquiry message you provide (name,
              email address, optional phone number, preferred language, and
              message) together with your consent timestamp so the business you
              contacted can respond.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              2. Tenant isolation and workspace access
            </h2>
            <p>
              Each participating business maintains an isolated workspace backed
              by database Row Level Security. Inquiry details are accessible only
              to authorized team members of the business you contacted and are
              never shared with unrelated tenants on the platform.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              3. AI drafting and human oversight
            </h2>
            <p>
              Businesses may use AI-assisted analysis to summarize inquiries and
              prepare reply drafts grounded in their approved knowledge base.
              Human team members remain responsible for reviewing and approving
              outgoing communications and verifying property prices or terms.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              4. Communications and one-click opt-out
            </h2>
            <p>
              Your contact details are used solely to reply to your inquiry and
              manage requested follow-ups. Every email reply includes an
              HMAC-verified one-click unsubscribe link so you can opt out of
              further email follow-ups at any time.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
              5. Spam and abuse protection
            </h2>
            <p>
              Public forms use Cloudflare Turnstile verification and server-side
              rate limiting to protect participating businesses from automated
              spam and abuse.
            </p>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-5 border-t border-[#1C1C1A]/12 pt-5 text-sm">
          <Link
            href="/terms"
            className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
          >
            Read Terms of Service
          </Link>
          <Link
            href="/contact"
            className="font-medium text-[#4A4945] underline underline-offset-4 hover:text-[#1C1C1A]"
          >
            Contact us with privacy questions
          </Link>
        </div>
      </article>
    </div>
  );
}
