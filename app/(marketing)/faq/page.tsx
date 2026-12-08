import Link from 'next/link';
import { MARKETING_FAQ_ITEMS } from '@/lib/marketing/faq';
import { faqJsonLd, JsonLd } from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export const metadata = buildMetadata({
  title: 'Frequently Asked Questions | SmartLead AI',
  description:
    'Answers on data safety, Urdu and Roman Urdu support, WhatsApp click-to-chat, SMTP email sending, setup time, and cancellations.',
  path: '/faq',
});

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <JsonLd data={faqJsonLd(MARKETING_FAQ_ITEMS)} />

      <div className="space-y-3">
        <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
          FAQ
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
          Frequently asked questions
        </h1>
        <p className="text-base leading-relaxed text-[#4A4945]">
          Everything agencies ask about lead privacy, Urdu &amp; Roman Urdu
          drafts, WhatsApp safety, email compliance, and getting started.
        </p>
      </div>

      <dl className="mt-10 divide-y divide-[#1C1C1A]/12 border-y border-[#1C1C1A]/12 bg-white px-6 sm:px-8 rounded-xl border">
        {MARKETING_FAQ_ITEMS.map((item, idx) => (
          <div key={item.question} className="py-6">
            <dt className="font-display text-base font-semibold text-[#1C1C1A]">
              <span className="mr-2.5 font-mono text-xs text-[#5C6B4E] tabular-nums">
                {String(idx + 1).padStart(2, '0')}.
              </span>
              {item.question}
            </dt>
            <dd className="mt-2.5 text-sm leading-relaxed text-[#4A4945]">
              {item.answer}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1C1C1A]/15 bg-[#F4EFE6] p-6 sm:p-8">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
            Still have a question for your team?
          </h2>
          <p className="mt-1 text-sm text-[#4A4945]">
            Reach out directly or start testing with a free workspace.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/contact"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#FAF7F2]"
          >
            Contact us
          </Link>
          <Link
            href="/signup"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white"
          >
            Create workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
