import Link from 'next/link';
import {
  formatPublicPlanPrice,
  getPublicActivePlans,
} from '@/lib/plans/public';
import {
  JsonLd,
  softwareApplicationJsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';

export const revalidate = 3600;

export const metadata = buildMetadata({
  title: 'Pricing & Pilot Plans | SmartLead AI',
  description:
    'Transparent monthly lead, AI analysis, email, and team seat limits for Pakistani real estate and service businesses.',
  path: '/pricing',
});

export default async function PricingPage() {
  const plans = await getPublicActivePlans();
  const pricedPlansForSchema = plans
    .filter((plan) => plan.priceMinor > 0)
    .map((plan) => ({
      name: plan.name,
      code: plan.code,
      priceMinor: plan.priceMinor,
      currency: plan.currency,
    }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <JsonLd data={softwareApplicationJsonLd(pricedPlansForSchema)} />

      <div className="max-w-2xl space-y-3">
        <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
          Pricing &amp; Quotas
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
          Simple monthly quotas built for growing agencies
        </h1>
        <p className="text-base leading-relaxed text-[#4A4945]">
          Start with a free workspace, test with real leads, and upgrade via
          local bank transfer or JazzCash / Easypaisa whenever your team needs
          more capacity.
        </p>
      </div>

      {plans.length === 0 ? (
        <div className="mt-10 rounded-xl border border-[#1C1C1A]/15 bg-white p-8">
          <h2 className="font-display text-xl font-semibold text-[#1C1C1A]">
            Pilot pricing available on request
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#4A4945]">
            Live plan tiers are being updated. Create a free workspace or reach
            out to our team to set up a pilot quota tailored to your agency.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white"
            >
              Create free workspace
            </Link>
            <Link
              href="/contact"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-5 py-2.5 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
            >
              Contact us for pilot pricing
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => {
            const pricingDisplay = formatPublicPlanPrice(plan);

            return (
              <section
                key={plan.id}
                className="flex flex-col justify-between rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-8"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-display text-xl font-semibold text-[#1C1C1A]">
                      {plan.name}
                    </h2>
                    <span className="font-mono text-xs text-[#575651]">
                      {plan.code}
                    </span>
                  </div>

                  <div className="mt-4 border-b border-[#1C1C1A]/10 pb-5">
                    {pricingDisplay.isPilotContact ? (
                      <p className="text-base font-semibold text-[#5C6B4E]">
                        {pricingDisplay.priceLabel}
                      </p>
                    ) : (
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-display text-3xl font-semibold text-[#1C1C1A] tabular-nums">
                          {pricingDisplay.priceLabel}
                        </span>
                        {pricingDisplay.cadenceLabel ? (
                          <span className="text-xs text-[#575651]">
                            {pricingDisplay.cadenceLabel}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>

                  <dl className="mt-5 space-y-3 text-sm">
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-[#4A4945]">Leads per month</dt>
                      <dd className="font-mono font-medium text-[#1C1C1A] tabular-nums">
                        {plan.limits.leads_per_month.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-[#4A4945]">AI analyses per month</dt>
                      <dd className="font-mono font-medium text-[#1C1C1A] tabular-nums">
                        {plan.limits.ai_calls_per_month.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-[#4A4945]">Emails per month</dt>
                      <dd className="font-mono font-medium text-[#1C1C1A] tabular-nums">
                        {plan.limits.emails_per_month.toLocaleString()}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-[#4A4945]">Team seats</dt>
                      <dd className="font-mono font-medium text-[#1C1C1A] tabular-nums">
                        {plan.limits.staff_seats.toLocaleString()}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-8">
                  <Link
                    href={pricingDisplay.isPilotContact ? '/contact' : '/signup'}
                    className={
                      pricingDisplay.isPilotContact
                        ? 'inline-flex min-h-[44px] w-full items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]'
                        : 'inline-flex min-h-[44px] w-full items-center justify-center rounded-md bg-[#C4552D] px-4 py-2.5 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white'
                    }
                  >
                    {pricingDisplay.isPilotContact
                      ? 'Contact us for pilot pricing'
                      : 'Start with this plan'}
                  </Link>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="mt-12 rounded-xl border border-[#1C1C1A]/15 bg-[#F4EFE6] p-6 sm:p-8">
        <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
          Pilot billing in Pakistan
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#4A4945]">
          During the pilot phase, paid plan activations are handled via local
          bank transfer or JazzCash / Easypaisa mobile wallet. Have questions
          about custom quotas for multi-branch brokerages?{' '}
          <Link
            href="/contact"
            className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
          >
            Send us a message
          </Link>{' '}
          or review our{' '}
          <Link
            href="/faq"
            className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
          >
            frequently asked questions
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
