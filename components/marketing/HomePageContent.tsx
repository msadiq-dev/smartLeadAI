import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { FaqAccordion } from '@/components/marketing/FaqAccordion';
import { HeroChatDemo } from '@/components/marketing/HeroChatDemo';
import { RevealOnScroll } from '@/components/marketing/RevealOnScroll';
import { getMessages, type Locale } from '@/lib/i18n';
import { MARKETING_FAQ_ITEMS } from '@/lib/marketing/faq';
import type { NormalizedPlan } from '@/lib/plans/normalize';
import { formatPlanPrice } from '@/lib/plans/normalize';
import {
  JsonLd,
  organizationJsonLd,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from '@/lib/seo/jsonld';

interface HomePageContentProps {
  locale?: Locale;
  plans?: NormalizedPlan[];
}

function getPricingDisplay(plan: NormalizedPlan): {
  priceLabel: string;
  cadenceLabel: string | null;
  isPilotContact: boolean;
} {
  if (plan.priceMinor > 0) {
    return {
      priceLabel: formatPlanPrice(plan.priceMinor, plan.currency),
      cadenceLabel: '/ month',
      isPilotContact: false,
    };
  }
  const code = plan.code.toLowerCase().trim();
  const name = plan.name.toLowerCase().trim();
  if (code === 'free' || code === 'trial' || name.includes('free')) {
    return {
      priceLabel: 'Free',
      cadenceLabel: '/ month',
      isPilotContact: false,
    };
  }
  return {
    priceLabel: 'Contact us for pilot pricing',
    cadenceLabel: null,
    isPilotContact: true,
  };
}

export function HomePageContent({
  locale = 'en',
  plans = [],
}: HomePageContentProps) {
  const { home } = getMessages(locale);

  const pricedPlansForSchema = plans
    .filter((plan) => plan.priceMinor > 0)
    .map((plan) => ({
      name: plan.name,
      code: plan.code,
      priceMinor: plan.priceMinor,
      currency: plan.currency,
    }));

  const fallbackPlans = [
    {
      id: 'starter-fallback',
      name: 'Free Starter',
      priceLabel: 'Free',
      cadenceLabel: '/ month',
      isPilotContact: false,
      leads: 'Starter monthly quota',
      aiCalls: 'Included',
      emails: 'Included',
      seats: '1 seat',
      href: '/signup',
      ctaLabel: 'Start Free',
    },
    {
      id: 'pilot-fallback',
      name: 'Agency Pilot',
      priceLabel: 'Contact us for pilot pricing',
      cadenceLabel: null,
      isPilotContact: true,
      leads: 'Custom monthly quota',
      aiCalls: 'Tailored volume',
      emails: 'Custom SMTP sending',
      seats: 'Multi-agent team',
      href: '/contact',
      ctaLabel: 'Contact us',
    },
  ];

  return (
    <div dir="ltr" className="text-start">
      <JsonLd
        data={[
          organizationJsonLd(),
          websiteJsonLd({
            path: '/',
            description: home.meta.description,
            inLanguage: 'en-PK',
          }),
          softwareApplicationJsonLd(pricedPlansForSchema, {
            path: '/',
            description: home.meta.description,
            inLanguage: 'en-PK',
          }),
        ]}
      />

      {/* 1. HERO: Centered Large Serif Headline + Two Buttons + Wide Product Demo */}
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-24 sm:pt-20 lg:px-8">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
            For Pakistani Real Estate Agencies
          </p>

          <h1 className="mt-4 font-display text-4xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-5xl lg:text-[3.75rem] lg:leading-[1.08]">
            Reply to property inquiries in minutes
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#4A4945] sm:text-lg">
            Capture leads from forms and portals, qualify buyer intent, and
            prepare grounded replies in Urdu, Roman Urdu, and English. Every
            draft waits for human approval before anything goes out.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/signup"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-[#C4552D] px-7 py-3 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2]"
            >
              <span>Start Free</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>

            <Link
              href="#how-it-works"
              className="inline-flex min-h-[48px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-transparent px-7 py-3 text-sm font-semibold text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#1C1C1A] hover:text-[#FAF7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2]"
            >
              See How It Works
            </Link>
          </div>

          <p className="mt-5 text-xs text-[#575651]">
            {home.hero.footnote}
          </p>
        </div>

        {/* Wide Product Preview Labeled as a Demo */}
        <div className="mt-14">
          <HeroChatDemo />
        </div>
      </section>

      {/* 2. HOW IT WORKS: 3 Large Numbered Rows */}
      <section
        id="how-it-works"
        className="scroll-mt-20 border-t border-[#1C1C1A]/12 bg-[#FAF7F2] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                How it works
              </p>
              <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
                Three calm steps from inquiry to verified follow-up
              </h2>
            </div>

            <ol className="mt-12 divide-y divide-[#1C1C1A]/15 border-y border-[#1C1C1A]/15">
              <li className="grid grid-cols-1 items-baseline gap-4 py-10 md:grid-cols-12 md:gap-8 sm:py-12">
                <div className="md:col-span-2">
                  <span
                    dir="ltr"
                    className="font-display text-4xl font-normal text-[#C4552D] tabular-nums sm:text-5xl"
                  >
                    01
                  </span>
                </div>
                <div className="md:col-span-4">
                  <h3 className="font-display text-xl font-semibold text-[#1C1C1A] sm:text-2xl">
                    Capture every inquiry in one place
                  </h3>
                </div>
                <div className="md:col-span-6">
                  <p className="text-base leading-relaxed text-[#4A4945]">
                    Share your hosted SmartLead AI form link on portals and
                    social profiles, embed the form on your agency website, or
                    import portal CSV exports with automatic Pakistani phone
                    normalization to +92 E.164 format.
                  </p>
                </div>
              </li>

              <li className="grid grid-cols-1 items-baseline gap-4 py-10 md:grid-cols-12 md:gap-8 sm:py-12">
                <div className="md:col-span-2">
                  <span
                    dir="ltr"
                    className="font-display text-4xl font-normal text-[#C4552D] tabular-nums sm:text-5xl"
                  >
                    02
                  </span>
                </div>
                <div className="md:col-span-4">
                  <h3 className="font-display text-xl font-semibold text-[#1C1C1A] sm:text-2xl">
                    Qualify and draft in the buyer&rsquo;s language
                  </h3>
                </div>
                <div className="md:col-span-6">
                  <p className="text-base leading-relaxed text-[#4A4945]">
                    Gemini AI reads each inquiry inside isolated boundaries,
                    detects English, Urdu script, or Roman Urdu, scores buyer
                    urgency, and drafts a response using only facts approved in
                    your Knowledge Base.
                  </p>
                </div>
              </li>

              <li className="grid grid-cols-1 items-baseline gap-4 py-10 md:grid-cols-12 md:gap-8 sm:py-12">
                <div className="md:col-span-2">
                  <span
                    dir="ltr"
                    className="font-display text-4xl font-normal text-[#C4552D] tabular-nums sm:text-5xl"
                  >
                    03
                  </span>
                </div>
                <div className="md:col-span-4">
                  <h3 className="font-display text-xl font-semibold text-[#1C1C1A] sm:text-2xl">
                    Approve and reply via WhatsApp or Email
                  </h3>
                </div>
                <div className="md:col-span-6">
                  <p className="text-base leading-relaxed text-[#4A4945]">
                    Advisors inspect missing-fact alerts right beside the draft,
                    adjust wording if needed, and click once to open WhatsApp
                    (<span className="font-mono text-sm">wa.me</span>) or send
                    via SMTP—queuing a 24-hour reminder automatically.
                  </p>
                </div>
              </li>
            </ol>
          </RevealOnScroll>
        </div>
      </section>

      {/* 3. FEATURES: Alternating Image and Text Editorial Sections (No Card Grid) */}
      <section className="border-t border-[#1C1C1A]/12 bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-6xl space-y-20 px-4 sm:space-y-28 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                Platform capabilities
              </p>
              <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
                Designed around how Pakistani brokerages actually work
              </h2>
            </div>
          </RevealOnScroll>

          {/* Alternating Row 1: Image Left, Text Right */}
          <RevealOnScroll>
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-16">
              <div className="lg:col-span-6">
                <div className="overflow-hidden rounded-lg border border-[#1C1C1A]/15 bg-[#FAF7F2]">
                  <Image
                    src="/images/blog-whatsapp-leads.jpg"
                    alt="Real estate advisor desk with property inquiry notes and mobile WhatsApp conversation"
                    width={1376}
                    height={768}
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="h-auto w-full object-cover"
                  />
                </div>
              </div>

              <div className="space-y-5 lg:col-span-6">
                <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                  01 · Multilingual Replies
                </p>
                <h3 className="font-display text-2xl font-semibold tracking-tight text-[#1C1C1A] sm:text-3xl">
                  Fluent drafts in Urdu, Roman Urdu, and English
                </h3>
                <p className="text-base leading-relaxed text-[#4A4945]">
                  Prospects write the way they speak—whether messaging in Roman
                  Urdu from Lahore, writing in right-to-left Urdu script, or
                  inquiring in English from overseas. SmartLead AI detects the
                  incoming language and prepares an editable draft in matching
                  tone, with one-click switching between languages.
                </p>
                <div className="pt-1">
                  <Link
                    href="/features#urdu-replies"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#C4552D] underline-offset-4 hover:text-[#A64320] hover:underline"
                  >
                    <span>Explore multilingual reply workflow</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </RevealOnScroll>

          {/* Alternating Row 2: Text Left, Image Right */}
          <RevealOnScroll>
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-16">
              <div className="lg:order-2 lg:col-span-6">
                <div className="overflow-hidden rounded-lg border border-[#1C1C1A]/15 bg-[#FAF7F2]">
                  <Image
                    src="/images/hero-pakistan-real-estate.jpg"
                    alt="Pakistani real estate advisors reviewing client floor plans and inquiries together in an office"
                    width={1376}
                    height={768}
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="h-auto w-full object-cover"
                  />
                </div>
              </div>

              <div className="space-y-5 lg:order-1 lg:col-span-6">
                <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                  02 · Shared Inbox &amp; Reminders
                </p>
                <h3 className="font-display text-2xl font-semibold tracking-tight text-[#1C1C1A] sm:text-3xl">
                  Hosted forms, portal CSV imports, and 24-hour follow-ups
                </h3>
                <p className="text-base leading-relaxed text-[#4A4945]">
                  Bring Turnstile-protected website embeds, dedicated inquiry
                  links, and spreadsheet imports into one shared brokerage
                  workspace. Whenever an advisor logs a first WhatsApp or email
                  reply, SmartLead AI queues a 24-hour reminder so active buyers
                  never go quiet between weekend site visits.
                </p>
                <div className="flex flex-wrap gap-6 pt-1">
                  <Link
                    href="/features#lead-capture"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#C4552D] underline-offset-4 hover:text-[#A64320] hover:underline"
                  >
                    <span>Lead capture details</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/features#reminders"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#5C6B4E] underline-offset-4 hover:text-[#1C1C1A] hover:underline"
                  >
                    <span>Follow-up reminders</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </RevealOnScroll>

          {/* Alternating Row 3: Image Left, Text Right */}
          <RevealOnScroll>
            <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-16">
              <div className="lg:col-span-6">
                <div className="overflow-hidden rounded-lg border border-[#1C1C1A]/15 bg-[#FAF7F2]">
                  <Image
                    src="/images/blog-followup-checklist.jpg"
                    alt="Contemporary brick and concrete residence in a tree-lined Pakistani neighborhood at golden hour"
                    width={1376}
                    height={768}
                    sizes="(min-width: 1024px) 50vw, 100vw"
                    className="h-auto w-full object-cover"
                  />
                </div>
              </div>

              <div className="space-y-5 lg:col-span-6">
                <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                  03 · Accuracy &amp; WhatsApp Safety
                </p>
                <h3 className="font-display text-2xl font-semibold tracking-tight text-[#1C1C1A] sm:text-3xl">
                  AI never invents prices; a human approves every word
                </h3>
                <p className="text-base leading-relaxed text-[#4A4945]">
                  Auto-send stays off by default. The AI relies solely on facts
                  approved in your Knowledge Base—flagging missing plot prices,
                  discounts, or possession dates for advisor review. Replies open
                  in your own WhatsApp via official{' '}
                  <span className="font-mono text-sm">wa.me</span> links or send
                  from your verified SMTP address with Row Level Security across
                  every workspace.
                </p>
                <div className="pt-1">
                  <Link
                    href="/features#security"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[#C4552D] underline-offset-4 hover:text-[#A64320] hover:underline"
                  >
                    <span>Read security &amp; approval controls</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* 4. PRICING: Clean Side-by-Side Table */}
      <section className="border-t border-[#1C1C1A]/12 bg-[#FAF7F2] py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                Pricing &amp; Quotas
              </p>
              <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
                Transparent monthly limits for every stage
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#4A4945]">
                Begin with a free workspace, test with real inquiries, and
                activate pilot upgrades via local bank transfer or JazzCash /
                Easypaisa.
              </p>
            </div>

            <div className="mt-12 overflow-x-auto rounded-lg border border-[#1C1C1A]/15 bg-white">
              {plans.length === 0 ? (
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#1C1C1A]/15 bg-[#F4EFE6]">
                      <th className="px-6 py-4 font-display text-sm font-semibold text-[#1C1C1A]">
                        Monthly Quota
                      </th>
                      {fallbackPlans.map((plan) => (
                        <th
                          key={plan.id}
                          className="px-6 py-4 font-display text-base font-semibold text-[#1C1C1A]"
                        >
                          {plan.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C1C1A]/10">
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Monthly price
                      </th>
                      {fallbackPlans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-display text-lg font-semibold text-[#1C1C1A]"
                        >
                          {plan.priceLabel}{' '}
                          {plan.cadenceLabel && (
                            <span className="font-sans text-xs font-normal text-[#575651]">
                              {plan.cadenceLabel}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Leads per month
                      </th>
                      {fallbackPlans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono text-[#1C1C1A] tabular-nums"
                        >
                          {plan.leads}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        AI analyses per month
                      </th>
                      {fallbackPlans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono text-[#1C1C1A] tabular-nums"
                        >
                          {plan.aiCalls}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Emails per month
                      </th>
                      {fallbackPlans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono text-[#1C1C1A] tabular-nums"
                        >
                          {plan.emails}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Team seats
                      </th>
                      {fallbackPlans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono text-[#1C1C1A] tabular-nums"
                        >
                          {plan.seats}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-[#FAF7F2]/60">
                      <th
                        scope="row"
                        className="px-6 py-5 font-medium text-[#4A4945]"
                      >
                        Get started
                      </th>
                      {fallbackPlans.map((plan) => (
                        <td key={plan.id} className="px-6 py-5">
                          <Link
                            href={plan.href}
                            className={`inline-flex min-h-[40px] items-center justify-center rounded-md px-5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                              plan.isPilotContact
                                ? 'border border-[#1C1C1A]/25 bg-white text-[#1C1C1A] hover:bg-[#1C1C1A] hover:text-[#FAF7F2]'
                                : 'bg-[#C4552D] text-white hover:bg-[#A64320] hover:text-white'
                            }`}
                          >
                            {plan.ctaLabel}
                          </Link>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#1C1C1A]/15 bg-[#F4EFE6]">
                      <th className="px-6 py-4 font-display text-sm font-semibold text-[#1C1C1A]">
                        Plan Comparison
                      </th>
                      {plans.map((plan) => (
                        <th key={plan.id} className="px-6 py-4">
                          <span className="block font-display text-base font-semibold text-[#1C1C1A]">
                            {plan.name}
                          </span>
                          <span className="mt-0.5 block font-mono text-xs font-normal text-[#575651]">
                            {plan.code}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C1C1A]/10">
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Monthly price
                      </th>
                      {plans.map((plan) => {
                        const display = getPricingDisplay(plan);
                        return (
                          <td key={plan.id} className="px-6 py-4">
                            {display.isPilotContact ? (
                              <span className="font-medium text-[#C4552D]">
                                {display.priceLabel}
                              </span>
                            ) : (
                              <span className="font-display text-lg font-semibold text-[#1C1C1A] tabular-nums">
                                {display.priceLabel}{' '}
                                {display.cadenceLabel && (
                                  <span className="font-sans text-xs font-normal text-[#575651]">
                                    {display.cadenceLabel}
                                  </span>
                                )}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Leads per month
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono font-medium text-[#1C1C1A] tabular-nums"
                        >
                          {plan.limits.leads_per_month.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        AI analyses per month
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono font-medium text-[#1C1C1A] tabular-nums"
                        >
                          {plan.limits.ai_calls_per_month.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Emails per month
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono font-medium text-[#1C1C1A] tabular-nums"
                        >
                          {plan.limits.emails_per_month.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <th
                        scope="row"
                        className="px-6 py-4 font-medium text-[#4A4945]"
                      >
                        Team seats
                      </th>
                      {plans.map((plan) => (
                        <td
                          key={plan.id}
                          className="px-6 py-4 font-mono font-medium text-[#1C1C1A] tabular-nums"
                        >
                          {plan.limits.staff_seats.toLocaleString()}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-[#FAF7F2]/60">
                      <th
                        scope="row"
                        className="px-6 py-5 font-medium text-[#4A4945]"
                      >
                        Get started
                      </th>
                      {plans.map((plan) => {
                        const display = getPricingDisplay(plan);
                        return (
                          <td key={plan.id} className="px-6 py-5">
                            <Link
                              href={
                                display.isPilotContact ? '/contact' : '/signup'
                              }
                              className={`inline-flex min-h-[40px] items-center justify-center rounded-md px-5 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                                display.isPilotContact
                                  ? 'border border-[#1C1C1A]/25 bg-white text-[#1C1C1A] hover:bg-[#1C1C1A] hover:text-[#FAF7F2]'
                                  : 'bg-[#C4552D] text-white hover:bg-[#A64320] hover:text-white'
                              }`}
                            >
                              {display.isPilotContact
                                ? 'Contact us'
                                : 'Start Free'}
                            </Link>
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              )}
            </div>

            <p className="mt-6 text-sm text-[#4A4945]">
              Want details on billing or custom quotas?{' '}
              <Link
                href="/pricing"
                className="font-semibold text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
              >
                View full pricing page
              </Link>
              .
            </p>
          </RevealOnScroll>
        </div>
      </section>

      {/* 5. FAQ: Simple Editorial Accordion */}
      <section className="border-t border-[#1C1C1A]/12 bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                  {home.faq.eyebrow}
                </p>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] sm:text-4xl">
                  {home.faq.title}
                </h2>
              </div>
              <Link
                href="/faq"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#C4552D] underline-offset-4 hover:text-[#A64320] hover:underline whitespace-nowrap"
              >
                <span>{home.faq.readAll}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-10">
              <FaqAccordion items={MARKETING_FAQ_ITEMS.slice(0, 6)} />
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* 6. TERRACOTTA CALL TO ACTION */}
      <section className="bg-[#C4552D] py-16 text-[#FAF7F2] sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <RevealOnScroll>
            <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl space-y-3">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-[#FAF7F2] text-balance sm:text-4xl">
                  {home.finalCta.title}
                </h2>
                <p className="text-base leading-relaxed text-[#FAF7F2]/90">
                  {home.finalCta.subtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <Link
                  href="/signup"
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-[#FAF7F2] px-7 py-3 text-sm font-semibold text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-white hover:text-[#1C1C1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAF7F2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#C4552D]"
                >
                  <span>Start Free</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex min-h-[48px] items-center justify-center rounded-md border border-[#FAF7F2]/60 bg-transparent px-7 py-3 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#FAF7F2] hover:text-[#1C1C1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAF7F2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#C4552D]"
                >
                  {home.finalCta.secondaryButton}
                </Link>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>
    </div>
  );
}
