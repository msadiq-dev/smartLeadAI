import Link from 'next/link';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export const metadata = buildMetadata({
  title: 'Features for Real Estate Teams | SmartLead AI',
  description:
    'Explore lead capture, grounded AI qualification, Urdu and Roman Urdu reply drafts, follow-up reminders, team workspace, and RLS security.',
  path: '/features',
});

const FEATURE_SECTIONS = [
  {
    id: 'lead-capture',
    number: '01.',
    heading: 'Lead capture across hosted forms, website embeds, and CSVs',
    summary:
      'Replace scattered spreadsheets and unlabelled chats with one structured lead intake pipeline built for Pakistani phone formats.',
    details: [
      'Share your dedicated /f/form link on property portals, Instagram bios, and Google Business profiles.',
      'Embed the responsive inquiry form on your own website with strict origin allowlists and Cloudflare Turnstile spam protection.',
      'Upload property portal spreadsheets with a column-mapping CSV wizard that normalizes numbers to +92 E.164 and prevents duplicates.',
    ],
  },
  {
    id: 'ai-qualification',
    number: '02.',
    heading: 'AI qualification grounded in your approved business facts',
    summary:
      'Every new inquiry is summarized clearly so your coordinator understands buyer intent and missing facts before picking up the phone.',
    details: [
      'Generates a concise summary, buyer intent classification, priority badge (low, medium, high), and confidence meter.',
      'Flags missing information explicitly whenever plot prices, availability, possession timelines, or discounts are not in your approved Knowledge Base.',
      'Automatically activates a Needs Human Review alert whenever AI confidence falls below threshold or sensitive details require verification.',
    ],
  },
  {
    id: 'urdu-replies',
    number: '03.',
    heading: 'Urdu, Roman Urdu, and English reply drafts',
    summary:
      'Speak naturally to every prospect—whether they message from DHA Lahore in Roman Urdu, write in Urdu script, or inquire in English from abroad.',
    details: [
      'Automatically detects incoming message language across English, Urdu script, and Roman Urdu.',
      'Displays Urdu script drafts in a right-to-left (RTL) editor with Urdu-friendly typography.',
      'Switch any draft between English, Urdu, and Roman Urdu in one click and edit freely before opening WhatsApp or sending email.',
    ],
  },
  {
    id: 'reminders',
    number: '04.',
    heading: 'Follow-up reminders and scheduled draft preparation',
    summary:
      'Keep active prospects moving toward site visits without relying on memory or sticky notes.',
    details: [
      'Logging a lead’s first WhatsApp click or email reply automatically queues a 24-hour reminder if the inquiry remains open.',
      'Moves overdue leads to Follow-up Due and adds clear reminder events onto the shared lead timeline.',
      'Optional delayed follow-up jobs prepare polite check-in drafts while respecting closed, converted, and unsubscribed statuses.',
    ],
  },
  {
    id: 'team-workspace',
    number: '05.',
    heading: 'Team workspace with clear Owner and Staff permissions',
    summary:
      'Run your brokerage inbox together while keeping sensitive business rules under owner control.',
    details: [
      'Assign leads to coordinators or agents and filter the inbox by status, priority, source, or review flag.',
      'Track every call note, status change, WhatsApp click, and email delivery inside one chronological activity timeline.',
      'Owners manage approved Knowledge Base facts, AI automation rules, and SMTP email settings while staff work leads safely.',
    ],
  },
  {
    id: 'security',
    number: '06.',
    heading: 'Security, tenant isolation, and human approval safeguards',
    summary:
      'Built from the database up so agency inquiries remain private and no unverified promise leaves your workspace.',
    details: [
      'PostgreSQL Row Level Security (RLS) isolates every workspace’s leads, knowledge items, logs, and usage counters.',
      'Untrusted inquiry text is contained between strict prompt boundaries so incoming messages cannot override AI rules.',
      'Auto-send defaults off, and outbound emails include HMAC-signed one-click unsubscribe links paired with a suppression list.',
    ],
  },
] as const;

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="max-w-3xl space-y-4">
        <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
          Platform features
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
          Everything your brokerage needs to capture, qualify, and reply with
          confidence
        </h1>
        <p className="text-base leading-relaxed text-[#4A4945]">
          SmartLead AI combines structured lead intake, grounded Gemini AI
          analysis, multilingual drafts, and human-approved WhatsApp and email
          workflows in one workspace.
        </p>

        <nav
          aria-label="Feature sections"
          className="flex flex-wrap gap-x-5 gap-y-2 pt-3 text-sm font-medium text-[#4A4945]"
        >
          {FEATURE_SECTIONS.map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className="underline-offset-4 hover:text-[#C4552D] hover:underline"
            >
              {sec.number} {sec.id.replace('-', ' ')}
            </a>
          ))}
        </nav>
      </div>

      <div className="mt-12 space-y-8">
        {FEATURE_SECTIONS.map((sec) => (
          <section
            key={sec.id}
            id={sec.id}
            className="scroll-mt-8 rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-8 lg:p-10"
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-3 lg:col-span-5">
                <p className="font-mono text-sm font-semibold text-[#5C6B4E] tabular-nums">
                  {sec.number}
                </p>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1C1C1A]">
                  {sec.heading}
                </h2>
                <p className="text-sm leading-relaxed text-[#4A4945]">
                  {sec.summary}
                </p>
              </div>

              <div className="lg:col-span-7">
                <ul className="space-y-3 border-t border-[#1C1C1A]/10 pt-4 text-sm leading-relaxed text-[#4A4945] lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                  {sec.details.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C4552D]"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ))}
      </div>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1C1C1A]/15 bg-[#F4EFE6] p-6 sm:p-8">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold text-[#1C1C1A]">
            See plans and monthly quotas
          </h2>
          <p className="text-sm text-[#4A4945]">
            Compare starter and pilot tiers configured for Pakistani agencies.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/pricing"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white"
          >
            View pricing
          </Link>
          <Link
            href="/signup"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-5 py-2.5 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#FAF7F2]"
          >
            Create workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
