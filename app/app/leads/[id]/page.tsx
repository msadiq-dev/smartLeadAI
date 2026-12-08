import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import clsx from 'clsx';
import { ArrowLeft } from 'lucide-react';
import { LeadDetailControls } from '@/components/app/leads/LeadDetailControls';
import { LeadNoteForm } from '@/components/app/leads/LeadNoteForm';
import { LeadResponseWorkspace } from '@/components/app/leads/LeadResponseWorkspace';
import { LeadTimeline } from '@/components/app/leads/LeadTimeline';
import {
  formatInTenantTimezone,
  getLanguageLabel,
  getSourceLabel,
  getStatusBadgeClass,
  getStatusLabel,
} from '@/lib/leads/constants';
import { getActiveTenantMembers } from '@/lib/leads/queries';
import { extractMissingInformationFromEvents } from '@/lib/leads/whatsapp';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import { uuidSchema } from '@/lib/validation/leads';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const metadata: Metadata = {
  title: 'Lead Detail',
};

interface LeadDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function LeadDetailPage({ params }: LeadDetailPageProps) {
  const { id } = await params;
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) {
    notFound();
  }

  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  // RLS enforces tenant isolation; missing or cross-tenant leads return null -> 404.
  const { data: lead, error: leadError } = await supabase
    .from('leads')
    .select('*')
    .eq('id', parsedId.data)
    .eq('tenant_id', membership.tenant.id)
    .maybeSingle();

  if (leadError || !lead) {
    notFound();
  }

  const normalizedLeadEmail = lead.email?.trim().toLowerCase() ?? '';
  const escapedLeadEmail = normalizedLeadEmail.replace(/[%_\\]/g, (ch) => `\\${ch}`);

  const [members, eventsResponse, latestAnalysisResponse, suppressionResponse] =
    await Promise.all([
      getActiveTenantMembers(
        supabase,
        membership.tenant.id,
        membership.user.id,
        membership.user.email
      ),
      supabase
        .from('lead_events')
        .select('id, event_type, payload, actor_user_id, created_at')
        .eq('lead_id', lead.id)
        .eq('tenant_id', membership.tenant.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('lead_ai_analyses')
        .select(
          'id, summary, intent, priority, suggested_reply, confidence, requires_review, detected_language, reply_language, model, prompt_version, created_at'
        )
        .eq('lead_id', lead.id)
        .eq('tenant_id', membership.tenant.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      normalizedLeadEmail
        ? supabase
            .from('email_suppressions')
            .select('id')
            .eq('tenant_id', membership.tenant.id)
            .ilike('email', escapedLeadEmail)
            .limit(1)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const memberNames: Record<string, string> = {};
  for (const member of members) {
    memberNames[member.userId] = member.label;
  }

  const events = eventsResponse.data ?? [];
  const latestAnalysis = latestAnalysisResponse.data ?? null;
  const missingInformation = extractMissingInformationFromEvents(events);
  const isSuppressed = Boolean(suppressionResponse.data);
  const replyToAddress =
    membership.tenant.support_email?.trim() ||
    membership.user.email ||
    'Not configured';

  return (
    <section aria-labelledby="lead-detail-heading" className="space-y-6">
      <div>
        <Link
          href="/app/leads"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Leads</span>
        </Link>

        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1
            id="lead-detail-heading"
            className="text-2xl font-semibold tracking-tight text-slate-900"
          >
            {lead.name}
          </h1>
          <span
            className={clsx(
              'inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium',
              getStatusBadgeClass(lead.status)
            )}
          >
            {getStatusLabel(lead.status)}
          </span>
          {lead.possible_duplicate_of && (
            <Link
              href={`/app/leads/${lead.possible_duplicate_of}`}
              className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
            >
              Possible duplicate
            </Link>
          )}
          {lead.archived_at && (
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
              Archived
            </span>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500 tabular-nums">
          Created{' '}
          {formatInTenantTimezone(lead.created_at, membership.tenant.timezone)}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Primary column: inquiry, AI qualification & email reply workspace, notes, timeline */}
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Inquiry</h2>
            <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
              {lead.inquiry?.trim() || 'No inquiry message provided.'}
            </p>
          </div>

          <LeadResponseWorkspace
            leadId={lead.id}
            leadPhone={lead.phone}
            leadEmail={lead.email}
            leadStatus={lead.status}
            isSuppressed={isSuppressed}
            businessName={membership.tenant.name}
            replyToAddress={replyToAddress}
            timezone={membership.tenant.timezone}
            analysis={latestAnalysis}
            missingInformation={missingInformation}
          />

          <LeadNoteForm leadId={lead.id} />

          <LeadTimeline
            events={events}
            timezone={membership.tenant.timezone}
            memberNames={memberNames}
          />
        </div>

        {/* Secondary column: management controls & contact/consent metadata */}
        <div className="space-y-6">
          <LeadDetailControls
            leadId={lead.id}
            initialStatus={lead.status}
            initialPriority={lead.priority}
            initialAssignedTo={lead.assigned_to}
            initialArchivedAt={lead.archived_at}
            members={members}
          />

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Contact &amp; source details
            </h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-slate-500">Email</dt>
                <dd className="mt-0.5 break-all text-slate-900">
                  {lead.email || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Phone</dt>
                <dd className="mt-0.5 font-mono text-xs text-slate-900 tabular-nums">
                  {lead.phone || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Language</dt>
                <dd className="mt-0.5 text-slate-900">
                  {getLanguageLabel(lead.language)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">Source</dt>
                <dd className="mt-0.5 text-slate-900">
                  {getSourceLabel(lead.source)}
                  {lead.source_detail ? ` (${lead.source_detail})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-500">
                  Consent basis
                </dt>
                <dd className="mt-0.5 text-slate-900">
                  {lead.consent_basis || 'Not recorded'}
                </dd>
                {lead.consent_at && (
                  <dd className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    Recorded{' '}
                    {formatInTenantTimezone(
                      lead.consent_at,
                      membership.tenant.timezone
                    )}
                  </dd>
                )}
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
