import Link from 'next/link';
import { ContactForm } from '@/components/marketing/ContactForm';
import { extractWhatsAppDigits } from '@/lib/leads/whatsapp';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export const metadata = buildMetadata({
  title: 'Contact Us | SmartLead AI',
  description:
    'Contact SmartLead AI for pilot pricing, agency onboarding, or technical questions in English, Urdu, or Roman Urdu.',
  path: '/contact',
});

function buildSupportWhatsAppHref(): string {
  const digits = extractWhatsAppDigits(
    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP?.trim()
  );
  const prefill = encodeURIComponent(
    'Assalam-o-Alaikum, I would like to learn more about SmartLead AI for our agency.'
  );
  if (digits) {
    return `https://wa.me/${digits}?text=${prefill}`;
  }
  return `https://wa.me/?text=${prefill}`;
}

export default function ContactPage() {
  const whatsappHref = buildSupportWhatsAppHref();

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
              Contact us
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
              Talk with the SmartLead AI team
            </h1>
            <p className="text-base leading-relaxed text-[#4A4945]">
              Ask about pilot pricing, agency onboarding, SMTP setup, or custom
              monthly quotas for multi-branch real estate teams.
            </p>
          </div>

          <div className="space-y-4 rounded-xl border border-[#1C1C1A]/15 bg-white p-6">
            <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
              Prefer WhatsApp?
            </h2>
            <p className="text-sm leading-relaxed text-[#4A4945]">
              Message us directly on WhatsApp in English, Urdu, or Roman Urdu
              for a quick walkthrough or pilot activation help.
            </p>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#5C6B4E]/45 bg-[#F4EFE6] px-5 py-2.5 text-sm font-semibold text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#5C6B4E] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5C6B4E] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            >
              Chat on WhatsApp
            </a>
          </div>

          <div className="space-y-2 text-sm text-[#4A4945]">
            <p>
              Looking for self-serve answers first? Browse our{' '}
              <Link
                href="/faq"
                className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
              >
                FAQ page
              </Link>{' '}
              or compare{' '}
              <Link
                href="/pricing"
                className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
              >
                monthly plans
              </Link>
              .
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-8 lg:col-span-7">
          <h2 className="font-display text-xl font-semibold text-[#1C1C1A]">
            Send an email inquiry
          </h2>
          <p className="mt-1 text-sm text-[#4A4945]">
            Complete the form below and our team will reply to your work email.
          </p>
          <div className="mt-6">
            <ContactForm />
          </div>
        </div>
      </div>
    </div>
  );
}
