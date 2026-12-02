import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/app/app-shell';
import { OverLimitBanner } from '@/components/billing/over-limit-banner';
import { LeadDetailControls } from '@/components/leads/lead-detail-controls';
import { LeadEngagementPanel } from '@/components/leads/lead-engagement-panel';
import { LeadReminderCard } from '@/components/leads/lead-reminder-card';
import { getCurrentWorkspaceContext } from '@/lib/workspace/queries';
import { getLeadDetail } from '@/lib/leads/queries';
import { deriveLeadAiStatus, getAiUsageSummary, getLeadAiAnalyses } from '@/lib/ai/queries';
import { getLeadReminderContext } from '@/lib/reminders/queries';
import {
  isLeadDailyCapExceeded,
  isLeadOverQuota,
  isLeadPossibleDuplicate,
} from '@/lib/plans/limits';
import {
  LEAD_PRIORITY_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_LABELS,
} from '@/lib/leads/lifecycle';

export const dynamic = 'force-dynamic';

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const context = await getCurrentWorkspaceContext();
  if (!context) redirect('/login');
  if (!context.workspace) {
    redirect(context.suspendedWorkspace ? '/suspended' : '/onboarding');
  }

  const { leadId } = await params;
  const [detail, aiUsage] = await Promise.all([
    getLeadDetail(context.workspace.tenantId, leadId),
    getAiUsageSummary(context.workspace.tenantId),
  ]);
  if (!detail) {
    notFound();
  }

  const { lead, timeline, members } = detail;
  const [analyses, reminderContext] = await Promise.all([
    getLeadAiAnalyses(context.workspace.tenantId, leadId, lead.inquiry),
    getLeadReminderContext(context.workspace.tenantId, leadId, lead.email),
  ]);

  const possibleDuplicate = isLeadPossibleDuplicate(lead);
  const dailyCapExceeded = isLeadDailyCapExceeded(lead);
  const isErased = lead.email.startsWith('erased+') && lead.inquiry === '[erased]';
  const leadAiStatus = deriveLeadAiStatus({
    analyses,
    aiEnabled: aiUsage.aiEnabled,
    metadata: lead.metadata,
  });

  return (
    <AppShell workspace={context.workspace} userEmail={context.email}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <Link
            href="/leads"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to leads</span>
          </Link>
        </div>

        {possibleDuplicate && (
          <div className="wrap-anywhere rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Possible duplicate: another lead in this workspace shares the same normalized email or
            phone number. Records are kept separate for review.
          </div>
        )}

        {isLeadOverQuota(lead) && (
          <OverLimitBanner
            tenantSlug={context.workspace.slug}
            overQuotaCount={1}
            singleLead
          />
        )}

        {dailyCapExceeded && (
          <div className="wrap-anywhere rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            Above daily form threshold: this inquiry was saved without automatic AI qualification
            after the workspace exceeded 200 hosted-form submissions for the day. Review details
            and run AI manually below if monthly quota allows.
          </div>
        )}

        {lead.archived_at && (
          <div className="wrap-anywhere rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm text-slate-800">
            This lead is archived. You can restore it from the controls panel.
          </div>
        )}

        {isErased && (
          <div className="wrap-anywhere rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            Personal data for this lead was permanently erased. Non-personal audit history remains
            for compliance.
          </div>
        )}

        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start">
          {/* Left: Lead Summary, AI + Reply Composer, & Timeline (mobile reordered via flex order) */}
          <div className="contents lg:block lg:col-span-7 lg:space-y-6">
            <section className="order-1 min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="wrap-anywhere text-xl font-bold tracking-tight text-slate-900">
                    {lead.name}
                  </h1>
                  <p className="mt-1 wrap-anywhere text-xs text-slate-500">
                    {LEAD_STATUS_LABELS[lead.status]} · {LEAD_SOURCE_LABELS[lead.source]}
                    {lead.priority ? ` · ${LEAD_PRIORITY_LABELS[lead.priority]} priority` : ''}
                  </p>
                </div>
                <time
                  dateTime={lead.created_at}
                  className="font-mono text-xs tabular-nums text-slate-500"
                >
                  {new Date(lead.created_at).toLocaleString('en-PK', {
                    timeZone: context.workspace.timezone,
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </div>

              <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm md:grid-cols-2">
                <div className="min-w-0">
                  <dt className="text-xs text-slate-500">Phone</dt>
                  <dd className="mt-1 wrap-anywhere font-mono text-slate-900">
                    {lead.phone ?? 'Not provided'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-slate-500">Email</dt>
                  <dd className="mt-1 wrap-anywhere text-slate-900">{lead.email}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-slate-500">Consent</dt>
                  <dd className="mt-1 wrap-anywhere text-slate-900">
                    {lead.consent_at
                      ? new Date(lead.consent_at).toLocaleString('en-PK', {
                          timeZone: context.workspace.timezone,
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })
                      : 'Recorded'}
                    {lead.consent_text ? ` · ${lead.consent_text}` : ''}
                  </dd>
                </div>
                {lead.last_contacted_at && (
                  <div className="min-w-0">
                    <dt className="text-xs text-slate-500">Last contact</dt>
                    <dd className="mt-1 font-mono text-xs text-slate-900">
                      {new Date(lead.last_contacted_at).toLocaleString('en-PK', {
                        timeZone: context.workspace.timezone,
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <h2 className="text-xs font-medium text-slate-500">Original inquiry</h2>
                <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed text-slate-800">
                  {lead.inquiry}
                </p>
              </div>
            </section>

            {/* AI Qualification & Reply Composer */}
            <LeadEngagementPanel
              leadId={lead.id}
              leadStatus={lead.status}
              leadEmail={lead.email}
              leadPhone={lead.phone}
              isEmailSuppressed={reminderContext.isEmailSuppressed}
              leadAiStatus={leadAiStatus}
              dailyCapExceeded={dailyCapExceeded}
              analyses={analyses}
              aiEnabled={aiUsage.aiEnabled}
              aiCallsUsed={aiUsage.aiCallsUsed}
              aiCallsLimit={aiUsage.aiCallsLimit}
              workspaceName={context.workspace.name}
              workspaceTimezone={context.workspace.timezone}
            />

            {/* Timeline */}
            <section className="order-5 min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
              <h2 className="text-base font-semibold text-slate-900">Timeline</h2>
              {timeline.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No events recorded yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {timeline.map((ev) => (
                    <li key={ev.id} className="py-3.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-500">
                        <span className="wrap-anywhere font-medium text-slate-700 capitalize">
                          {ev.action.replace(/[._]/g, ' ')} · {ev.actor_display_name ?? 'System'}
                        </span>
                        <time
                          dateTime={ev.created_at}
                          className="shrink-0 font-mono tabular-nums"
                        >
                          {new Date(ev.created_at).toLocaleString('en-PK', {
                            timeZone: context.workspace!.timezone,
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </time>
                      </div>
                      {ev.body && (
                        <p className="mt-1.5 whitespace-pre-wrap wrap-anywhere text-sm text-slate-800">
                          {ev.body}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Right: Reminders & Lead Controls */}
          <div className="order-4 min-w-0 space-y-6 lg:order-none lg:col-span-5">
            <LeadReminderCard
              leadId={lead.id}
              leadStatus={lead.status}
              isArchived={Boolean(lead.archived_at)}
              isEmailSuppressed={reminderContext.isEmailSuppressed}
              pendingReminder={reminderContext.pendingReminder}
              workspaceTimezone={context.workspace.timezone}
            />

            <LeadDetailControls
              leadId={lead.id}
              currentStatus={lead.status}
              currentAssignedTo={lead.assigned_to}
              isArchived={Boolean(lead.archived_at)}
              isErased={isErased}
              userRole={context.workspace.role}
              members={members}
            />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
