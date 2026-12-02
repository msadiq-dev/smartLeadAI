import Link from 'next/link';
import { ArrowRight, CheckCircle2, Globe2, Lock, MessageSquareText } from 'lucide-react';
import { MarketingHeader } from '@/components/marketing/marketing-header';
import { enCopy } from '@/lib/i18n/en';

export const dynamic = 'force-dynamic';

export default function LandingPage() {
  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <MarketingHeader active="home" />

      <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 focus:outline-none">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16 lg:py-24">
          <div className="grid gap-8 sm:gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="min-w-0 lg:col-span-7">
              <p className="text-sm font-medium text-teal-800">
                Built for Pakistan real estate agencies and small service teams
              </p>
              <h1 className="mt-3 text-[clamp(1.75rem,4.5vw,3rem)] font-bold tracking-tight text-slate-900 text-balance leading-[1.14]">
                Reply to every property inquiry in minutes, in your buyer&apos;s language.
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
                SmartLead AI collects leads from hosted forms, manual calls, and CSV imports into
                one isolated workspace—qualifying each inquiry against your approved facts and
                drafting editable replies in English, Urdu, and Roman Urdu.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
                <Link
                  href="/signup"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  Create workspace
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  Sign in to existing agency
                </Link>
              </div>
            </div>

            {/* Grounded Product Preview Panel */}
            <div className="min-w-0 lg:col-span-5">
              <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                <p className="text-xs font-medium text-slate-500">
                  Example Draft Preview · Roman Urdu · DHA Phase 6 Inquiry
                </p>
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <p className="text-base sm:text-sm font-medium text-slate-900 wrap-anywhere">
                    Incoming inquiry: &ldquo;1 kanal plot rate kya hai aur possession mil gaya hai?&rdquo;
                  </p>
                  <p className="mt-3 text-base sm:text-sm leading-relaxed text-slate-600 wrap-anywhere">
                    Assalam-o-Alaikum, aap ke rabtay ka shukriya. Hamari team DHA Phase 6 ke
                    available 1 Kanal options aur updated price details aap se confirm kar ke
                    share karegi. Kya aap call ya WhatsApp par baat karna pasand karenge?
                  </p>
                </div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
                  <span>Human review required before sending</span>
                  <span className="font-mono text-slate-700">wa.me click-to-chat</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="features" className="border-t border-slate-200 bg-white py-12 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-[clamp(1.375rem,3vw,1.875rem)] font-bold tracking-tight text-slate-900">
              Focused on the first two minutes after a lead arrives
            </h2>
            <p className="mt-3 max-w-2xl text-base text-slate-600">
              Instead of a heavy CRM, SmartLead AI gives small agency owners and staff one clear
              workspace built around human-reviewed local replies.
            </p>

            <div className="mt-8 sm:mt-10 grid gap-6 sm:gap-8 md:grid-cols-3">
              <div className="border-t border-slate-200 pt-5 sm:pt-6">
                <MessageSquareText className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  01. WhatsApp-assisted replies
                </h3>
                <p className="mt-2 text-base sm:text-sm leading-relaxed text-slate-600">
                  Review and edit the suggested response, then open WhatsApp click-to-chat with the
                  message pre-filled—keeping your staff in full control.
                </p>
              </div>

              <div className="border-t border-slate-200 pt-5 sm:pt-6">
                <Globe2 className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  02. English, Urdu, and Roman Urdu
                </h3>
                <p className="mt-2 text-base sm:text-sm leading-relaxed text-slate-600">
                  Matches the buyer&apos;s inquiry language automatically and lets agents switch
                  draft language with one click before sending.
                </p>
              </div>

              <div className="border-t border-slate-200 pt-5 sm:pt-6">
                <CheckCircle2 className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  03. Grounded in approved facts only
                </h3>
                <p className="mt-2 text-base sm:text-sm leading-relaxed text-slate-600">
                  Never fabricates property availability, pricing, or legal status. Missing details
                  are flagged for your team to confirm.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow & Security */}
        <section id="workflow" className="border-t border-slate-200 bg-slate-50 py-12 sm:py-16">
          <div className="mx-auto grid max-w-6xl gap-8 sm:gap-12 px-4 sm:px-6 lg:grid-cols-2">
            <div className="min-w-0">
              <h2 className="text-[clamp(1.375rem,3vw,1.625rem)] font-bold tracking-tight text-slate-900">
                How MVP-Lite works
              </h2>
              <ol className="mt-5 space-y-4 text-base sm:text-sm text-slate-700 leading-relaxed">
                <li>
                  <span className="font-semibold text-slate-900">1. Create your workspace</span> —
                  configure business defaults, timezone (`Asia/Karachi`), and default reply language.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">2. Capture every inquiry</span> —
                  hosted public form, manual call logs, and validated CSV imports route into one
                  workspace.
                </li>
                <li>
                  <span className="font-semibold text-slate-900">3. Review and send</span> —
                  edit the AI draft, send via WhatsApp click-to-chat or email client, and track
                  in-app follow-up reminders.
                </li>
              </ol>
            </div>

            <div id="security" className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex items-center gap-2 text-slate-900">
                <Lock className="h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
                <h2 className="text-lg font-semibold">Tenant-isolated from day one</h2>
              </div>
              <p className="mt-3 text-base sm:text-sm leading-relaxed text-slate-600">
                Every agency workspace is enforced by PostgreSQL Row Level Security (RLS),
                server-side authorization via Next.js, and strict secret separation. Tenant A
                can never read, modify, or delete Tenant B records.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white safe-bottom-pad">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>{enCopy.brandName} · Multi-tenant lead response SaaS</p>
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
            <Link href="/signup" className="inline-flex min-h-11 items-center px-2 hover:text-slate-900">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
