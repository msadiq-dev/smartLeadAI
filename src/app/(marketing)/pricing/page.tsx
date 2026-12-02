import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { MarketingHeader } from '@/components/marketing/marketing-header';
import { listActivePublicPlans } from '@/lib/billing/queries';
import { formatLimitNumber, formatPlanPrice } from '@/lib/billing/format';
import {
  readPlanFeatures,
  readSeatLimit,
  tryReadCanonicalPlanLimit,
} from '@/lib/plans/limits';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

const PLAN_DESCRIPTIONS: Record<string, string> = {
  free: 'Test hosted inquiry forms and manual AI reply drafts with one seat.',
  starter: 'Built for solo brokers and small real estate desks starting fast follow-up.',
  pro: 'High-volume inquiry qualification, team seats, and multi-channel follow-ups.',
  business: 'Custom volume and multi-agent coverage for large agencies and developers.',
};

export default async function PricingPage() {
  const { configured, plans } = await listActivePublicPlans();

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <MarketingHeader active="pricing" />

      <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-teal-800">Simple monthly quotas</p>
            <h1 className="mt-2 text-[clamp(1.75rem,4vw,2.75rem)] font-bold tracking-tight text-slate-900 leading-[1.15]">
              Plans built for fast, human-reviewed lead response
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed">
              Start on the Free Pilot without a card. Valid buyer inquiries are never dropped if a
              busy month exceeds your plan limit—extra leads are saved cleanly for your team to
              review.
            </p>
          </div>

          {!configured || plans.length === 0 ? (
            <div className="mt-10 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 text-sm text-slate-600">
              <p className="font-semibold text-slate-900">Plans catalog unavailable</p>
              <p className="mt-1.5">
                Active subscription tiers are not available right now. You can still sign in or
                create an account to access your workspace.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  href="/signup"
                  className="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  Create workspace
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Sign in
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {plans.map((plan) => {
                const leadsLimit = tryReadCanonicalPlanLimit(plan.limitsJson, 'leads_per_month');
                const aiLimit = tryReadCanonicalPlanLimit(plan.limitsJson, 'ai_calls_per_month');
                const emailsLimit = tryReadCanonicalPlanLimit(plan.limitsJson, 'emails_per_month');
                const seatsLimit = readSeatLimit(plan.limitsJson);
                const planFeatures = readPlanFeatures(plan.featuresJson);
                const isFeatured = plan.code === 'pro';

                return (
                  <article
                    key={plan.id}
                    className={`rounded-xl border bg-white p-5 sm:p-6 flex flex-col justify-between gap-6 ${
                      isFeatured ? 'border-teal-600 ring-1 ring-teal-600/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-4">
                      <div>
                        <p className="text-xs font-medium text-teal-800 uppercase tracking-wide">
                          {plan.code}
                        </p>
                        <h2 className="mt-1 text-lg font-bold text-slate-900">{plan.name}</h2>
                        <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900">
                          {formatPlanPrice(
                            plan.price,
                            plan.currency,
                            plan.code,
                            plan.billingInterval
                          )}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-slate-600">
                          {PLAN_DESCRIPTIONS[plan.code] ?? 'Full multi-tenant lead workspace.'}
                        </p>
                      </div>

                      <dl className="space-y-2.5 border-t border-slate-100 pt-4 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="flex items-center gap-1.5 text-slate-600">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                            <span>Monthly leads</span>
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatLimitNumber(leadsLimit)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="flex items-center gap-1.5 text-slate-600">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                            <span>AI calls / mo</span>
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatLimitNumber(aiLimit)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="flex items-center gap-1.5 text-slate-600">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                            <span>Emails / mo</span>
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatLimitNumber(emailsLimit)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <dt className="flex items-center gap-1.5 text-slate-600">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                            <span>Team seats</span>
                          </dt>
                          <dd className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatLimitNumber(seatsLimit)}
                          </dd>
                        </div>
                        {planFeatures.map((feature) => (
                          <div key={feature.key} className="flex items-center justify-between gap-2">
                            <dt className="flex items-center gap-1.5 text-slate-600">
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  feature.enabled ? 'text-teal-700' : 'text-slate-300'
                                }`}
                                aria-hidden="true"
                              />
                              <span>{feature.label}</span>
                            </dt>
                            <dd
                              className={`font-semibold ${
                                feature.enabled ? 'text-slate-900' : 'text-slate-400'
                              }`}
                            >
                              {feature.enabled ? 'Included' : 'Not included'}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>

                    <Link
                      href={`/signup?plan=${encodeURIComponent(plan.code)}`}
                      className={`inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                        isFeatured
                          ? 'bg-teal-700 text-white hover:bg-teal-800'
                          : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span>{plan.code === 'free' ? 'Start free pilot' : `Choose ${plan.name}`}</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white safe-bottom-pad">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>{enCopy.brandName} · Transparent agency quotas</p>
          <div className="flex flex-wrap items-center gap-2 sm:gap-4">
            <Link href="/pricing" className="inline-flex min-h-11 items-center px-2 hover:text-slate-900">
              Pricing
            </Link>
            <Link href="/privacy" className="inline-flex min-h-11 items-center px-2 hover:text-slate-900">
              Privacy Policy
            </Link>
            <Link href="/terms" className="inline-flex min-h-11 items-center px-2 hover:text-slate-900">
              Terms
            </Link>
            <Link href="/login" className="inline-flex min-h-11 items-center px-2 hover:text-slate-900">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
