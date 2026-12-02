import 'server-only';
import { createClient, getAuthenticatedUser } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  readCsvExportEnabled,
  readSeatLimit,
  tryReadCanonicalPlanLimit,
} from '@/lib/plans/limits';
import { getTenantMembers } from '@/lib/leads/queries';
import type {
  AutomationJobRecord,
  LeadStatus,
  PilotMetricsSnapshot,
  PlanCode,
  SubscriptionStatus,
  TenantRole,
  TimelineEntry,
} from '@/types/database';

export interface DashboardReminderItem {
  leadId: string;
  leadName: string;
  leadStatus: LeadStatus;
  runAfter: string;
  overdue: boolean;
  jobId: string | null;
}

export async function getDashboardDueReminders(tenantId: string): Promise<{
  overdue: DashboardReminderItem[];
  upcoming: DashboardReminderItem[];
  dueCount: number;
}> {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return { overdue: [], upcoming: [], dueCount: 0 };
  }

  const { data: membership } = await supabase
    .from('tenant_members')
    .select('role')
    .eq('tenant_id', tenantId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!membership) {
    return { overdue: [], upcoming: [], dueCount: 0 };
  }

  const isStaff = membership.role === 'staff';
  const admin = createAdminClient();
  const nowMs = Date.now();

  const [{ data: pendingJobs }, { data: dueLeads }] = await Promise.all([
    admin
      .from('automation_jobs')
      .select('id, lead_id, run_after, leads(id, name, status, archived_at, assigned_to)')
      .eq('tenant_id', tenantId)
      .eq('event_type', 'followup')
      .eq('status', 'pending')
      .order('run_after', { ascending: true })
      .limit(20),
    supabase
      .from('leads')
      .select('id, name, status, last_contacted_at, updated_at')
      .eq('tenant_id', tenantId)
      .eq('status', 'follow_up_due')
      .is('archived_at', null)
      .order('updated_at', { ascending: false })
      .limit(20),
  ]);

  const overdue: DashboardReminderItem[] = [];
  const upcoming: DashboardReminderItem[] = [];
  const seenLeadIds = new Set<string>();

  for (const job of pendingJobs ?? []) {
    const joined = Array.isArray(job.leads) ? job.leads[0] : job.leads;
    const leadInfo = joined as {
      id: string;
      name: string;
      status: LeadStatus;
      archived_at: string | null;
      assigned_to: string | null;
    } | null;

    if (!leadInfo || leadInfo.archived_at) continue;
    if (isStaff && leadInfo.assigned_to !== null && leadInfo.assigned_to !== user.id) {
      continue;
    }
    if (
      leadInfo.status === 'converted' ||
      leadInfo.status === 'closed_lost' ||
      leadInfo.status === 'unsubscribed'
    ) {
      continue;
    }

    seenLeadIds.add(leadInfo.id);
    const runAfterMs = new Date(job.run_after as string).getTime();
    const isOverdue = runAfterMs <= nowMs || leadInfo.status === 'follow_up_due';

    const item: DashboardReminderItem = {
      leadId: leadInfo.id,
      leadName: leadInfo.name,
      leadStatus: leadInfo.status,
      runAfter: job.run_after as string,
      overdue: isOverdue,
      jobId: job.id as string,
    };

    if (isOverdue) {
      overdue.push(item);
    } else {
      upcoming.push(item);
    }
  }

  for (const lead of dueLeads ?? []) {
    const leadId = lead.id as string;
    if (seenLeadIds.has(leadId)) continue;
    overdue.push({
      leadId,
      leadName: lead.name as string,
      leadStatus: lead.status as LeadStatus,
      runAfter: (lead.last_contacted_at as string | null) ?? (lead.updated_at as string),
      overdue: true,
      jobId: null,
    });
  }

  return {
    overdue,
    upcoming,
    dueCount: overdue.length,
  };
}

export async function getLeadReminderContext(
  tenantId: string,
  leadId: string,
  leadEmail: string | null
): Promise<{
  pendingReminder: AutomationJobRecord | null;
  isEmailSuppressed: boolean;
}> {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return { pendingReminder: null, isEmailSuppressed: false };
  }

  // Verify the caller actually has RLS access to this lead before reading admin-only tables
  const { data: visibleLead } = await supabase
    .from('leads')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('id', leadId)
    .maybeSingle();

  if (!visibleLead) {
    return { pendingReminder: null, isEmailSuppressed: false };
  }

  const admin = createAdminClient();
  const normalizedEmail = leadEmail?.trim().toLowerCase() || null;

  const [{ data: pendingReminder }, suppressionRes] = await Promise.all([
    admin
      .from('automation_jobs')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('lead_id', leadId)
      .eq('event_type', 'followup')
      .eq('status', 'pending')
      .order('run_after', { ascending: true })
      .limit(1)
      .maybeSingle<AutomationJobRecord>(),
    normalizedEmail
      ? admin
          .from('suppression_list')
          .select('id')
          .eq('tenant_id', tenantId)
          .eq('email', normalizedEmail)
          .limit(1)
      : Promise.resolve({ data: [] }),
  ]);

  return {
    pendingReminder: pendingReminder ?? null,
    isEmailSuppressed: Boolean(suppressionRes.data && suppressionRes.data.length > 0),
  };
}

export async function getPilotMetrics(tenantId: string): Promise<PilotMetricsSnapshot> {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return {
      medianFirstContactMinutes: null,
      uncontactedAfter24hCount: 0,
      openedRepliesTotal: 0,
      openedRepliesEdited: 0,
      openedRepliesAsDrafted: 0,
    };
  }

  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [{ data: leads }, { data: emails }] = await Promise.all([
    supabase
      .from('leads')
      .select('id, status, created_at, last_contacted_at')
      .eq('tenant_id', tenantId)
      .is('archived_at', null)
      .limit(1000),
    supabase
      .from('email_messages')
      .select('id, analysis_id, lead_ai_analyses(edited_at)')
      .eq('tenant_id', tenantId)
      .eq('kind', 'reply')
      .limit(1000),
  ]);

  const contactMinutes: number[] = [];
  let uncontactedAfter24hCount = 0;

  for (const lead of leads ?? []) {
    const createdAt = lead.created_at as string;
    const lastContactedAt = lead.last_contacted_at as string | null;
    const status = lead.status as LeadStatus;

    if (lastContactedAt) {
      const diffMins = Math.max(
        0,
        Math.round((new Date(lastContactedAt).getTime() - new Date(createdAt).getTime()) / 60000)
      );
      if (Number.isFinite(diffMins)) {
        contactMinutes.push(diffMins);
      }
    } else if ((status === 'new' || status === 'ai_qualified') && createdAt <= cutoffIso) {
      uncontactedAfter24hCount += 1;
    }
  }

  contactMinutes.sort((a, b) => a - b);
  let medianFirstContactMinutes: number | null = null;
  if (contactMinutes.length > 0) {
    const mid = Math.floor(contactMinutes.length / 2);
    medianFirstContactMinutes =
      contactMinutes.length % 2 === 1
        ? contactMinutes[mid]!
        : Math.round((contactMinutes[mid - 1]! + contactMinutes[mid]!) / 2);
  }

  let openedRepliesTotal = 0;
  let openedRepliesEdited = 0;
  let openedRepliesAsDrafted = 0;

  for (const msg of emails ?? []) {
    openedRepliesTotal += 1;
    const joinedAnalysis = Array.isArray(msg.lead_ai_analyses)
      ? msg.lead_ai_analyses[0]
      : msg.lead_ai_analyses;
    const editedAt = (joinedAnalysis as { edited_at?: string | null } | null)?.edited_at;
    if (editedAt) {
      openedRepliesEdited += 1;
    } else {
      openedRepliesAsDrafted += 1;
    }
  }

  return {
    medianFirstContactMinutes,
    uncontactedAfter24hCount,
    openedRepliesTotal,
    openedRepliesEdited,
    openedRepliesAsDrafted,
  };
}

export interface ActivityFeedEntry extends TimelineEntry {
  lead_name: string;
}

export async function listTenantActivityFeed(params: {
  tenantId: string;
  page?: number;
  pageSize?: number;
  type?: 'all' | 'note' | 'log' | 'email' | string;
  fromDate?: string;
  toDate?: string;
}): Promise<{
  items: ActivityFeedEntry[];
  totalCount: number;
  page: number;
  totalPages: number;
}> {
  const { supabase, user } = await getAuthenticatedUser();
  if (!user) {
    return { items: [], totalCount: 0, page: 1, totalPages: 1 };
  }

  const pageSize = Math.min(Math.max(params.pageSize ?? 25, 1), 50);
  const page = Math.max(params.page ?? 1, 1);

  const { data: membership } = await supabase
    .from('tenant_members')
    .select('role')
    .eq('tenant_id', params.tenantId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!membership) {
    return { items: [], totalCount: 0, page: 1, totalPages: 1 };
  }

  const isStaff = membership.role === 'staff';
  const admin = createAdminClient();
  const fromIso =
    params.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(params.fromDate)
      ? `${params.fromDate}T00:00:00.000Z`
      : null;
  const toIso =
    params.toDate && /^\d{4}-\d{2}-\d{2}$/.test(params.toDate)
      ? `${params.toDate}T23:59:59.999Z`
      : null;

  let notesQuery = supabase
    .from('lead_notes')
    .select('id, lead_id, author_id, body, created_at, leads(name)')
    .eq('tenant_id', params.tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  let logsQuery = admin
    .from('automation_logs')
    .select(
      'id, lead_id, workflow, action, status, safe_metadata, created_at, leads(name, assigned_to)'
    )
    .eq('tenant_id', params.tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  let emailsQuery = supabase
    .from('email_messages')
    .select('id, lead_id, kind, subject, status, sent_by_user, created_at, leads(name)')
    .eq('tenant_id', params.tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (fromIso) {
    notesQuery = notesQuery.gte('created_at', fromIso);
    logsQuery = logsQuery.gte('created_at', fromIso);
    emailsQuery = emailsQuery.gte('created_at', fromIso);
  }
  if (toIso) {
    notesQuery = notesQuery.lte('created_at', toIso);
    logsQuery = logsQuery.lte('created_at', toIso);
    emailsQuery = emailsQuery.lte('created_at', toIso);
  }

  const [notesRes, logsRes, emailsRes, members] = await Promise.all([
    notesQuery,
    logsQuery,
    emailsQuery,
    getTenantMembers(params.tenantId),
  ]);

  const memberNameMap = new Map(members.map((m) => [m.userId, m.displayName]));
  const combined: ActivityFeedEntry[] = [];

  for (const row of notesRes.data ?? []) {
    const joinedLead = Array.isArray(row.leads) ? row.leads[0] : row.leads;
    const leadName = (joinedLead as { name?: string } | null)?.name ?? 'Lead';
    const actorId = (row.author_id as string | null) ?? null;
    combined.push({
      id: `note:${row.id as string}`,
      lead_id: row.lead_id as string,
      source: 'note',
      action: 'note_added',
      body: row.body as string,
      status: null,
      metadata: {},
      actor_user_id: actorId,
      actor_display_name: actorId ? memberNameMap.get(actorId) ?? 'Team member' : 'Team member',
      lead_name: leadName,
      created_at: row.created_at as string,
    });
  }

  for (const row of logsRes.data ?? []) {
    const joinedLead = Array.isArray(row.leads) ? row.leads[0] : row.leads;
    const leadObj = joinedLead as { name?: string; assigned_to?: string | null } | null;
    if (isStaff && row.lead_id && leadObj && leadObj.assigned_to !== null && leadObj.assigned_to !== user.id) {
      continue;
    }
    const meta = (row.safe_metadata as Record<string, unknown> | null) ?? {};
    const actorId =
      typeof meta.actor_user_id === 'string' ? meta.actor_user_id : null;

    combined.push({
      id: `log:${row.id as string}`,
      lead_id: (row.lead_id as string | null) ?? '',
      source: 'log',
      action: row.action as string,
      body: `${row.workflow as string}: ${row.action as string} (${row.status as string})`,
      status: row.status as string,
      metadata: meta,
      actor_user_id: actorId,
      actor_display_name: actorId
        ? memberNameMap.get(actorId) ?? 'Team member'
        : 'Automation / System',
      lead_name: leadObj?.name ?? 'Workspace',
      created_at: row.created_at as string,
    });
  }

  for (const row of emailsRes.data ?? []) {
    const joinedLead = Array.isArray(row.leads) ? row.leads[0] : row.leads;
    const leadName = (joinedLead as { name?: string } | null)?.name ?? 'Lead';
    const actorId = (row.sent_by_user as string | null) ?? null;
    combined.push({
      id: `email:${row.id as string}`,
      lead_id: (row.lead_id as string | null) ?? '',
      source: 'email',
      action: `email_${row.kind as string}`,
      body: `${row.subject as string} (${row.status as string})`,
      status: row.status as string,
      metadata: { kind: row.kind },
      actor_user_id: actorId,
      actor_display_name: actorId
        ? memberNameMap.get(actorId) ?? 'Team member'
        : 'Automation',
      lead_name: leadName,
      created_at: row.created_at as string,
    });
  }

  const filterType = params.type && params.type !== 'all' ? params.type : null;
  const filtered = filterType
    ? combined.filter((item) => item.source === filterType || item.action === filterType)
    : combined;

  filtered.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));

  const totalCount = filtered.length;
  const totalPages = Math.max(Math.ceil(totalCount / pageSize), 1);
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return {
    items,
    totalCount,
    page,
    totalPages,
  };
}

export interface WorkspaceUsageTeamDetails {
  planName: string;
  planCode: PlanCode;
  subscriptionStatus: SubscriptionStatus;
  leadsUsed: number;
  leadsLimit: number | null;
  aiCallsUsed: number;
  aiCallsLimit: number | null;
  emailsUsed: number;
  emailsLimit: number | null;
  seatsLimit: number | null;
  csvExportAllowed: boolean;
  teamMembers: Array<{
    userId: string;
    displayName: string;
    role: TenantRole;
    status: string;
    joinedAt: string;
  }>;
}

export async function getWorkspaceUsageAndTeam(
  tenantId: string
): Promise<WorkspaceUsageTeamDetails> {
  const supabase = await createClient();
  const periodStart = `${new Date().toISOString().slice(0, 7)}-01`;
  const admin = createAdminClient();

  const [{ data: sub }, { data: usageRow }, { data: leadCountRes }, { data: members }] =
    await Promise.all([
      supabase
        .from('subscriptions')
        .select('status, plans(name, code, limits_json, features_json)')
        .eq('tenant_id', tenantId)
        .maybeSingle(),
      supabase
        .from('usage_monthly')
        .select('leads_count, ai_calls, emails_sent')
        .eq('tenant_id', tenantId)
        .eq('period_start', periodStart)
        .maybeSingle(),
      supabase
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .gte('created_at', `${periodStart}T00:00:00.000Z`),
      supabase
        .from('tenant_members')
        .select('user_id, role, status, created_at')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: true }),
    ]);

  // If caller is staff (subscriptions RLS allows admin/owner only) and active member exists,
  // load plan & subscription metadata safely scoped by tenantId.
  let effectiveSub = sub;
  if (!effectiveSub && (members?.length ?? 0) > 0) {
    const { data: adminSub } = await admin
      .from('subscriptions')
      .select('status, plans(name, code, limits_json, features_json)')
      .eq('tenant_id', tenantId)
      .maybeSingle();
    effectiveSub = adminSub;
  }

  const userIds = (members ?? []).map((m) => m.user_id as string);
  const { data: profiles } =
    userIds.length > 0
      ? await supabase.from('profiles').select('id, display_name').in('id', userIds)
      : { data: [] };

  const profileMap = new Map(
    (profiles ?? []).map((p) => [p.id as string, (p.display_name as string) || 'Team member'])
  );

  const joinedPlan = effectiveSub?.plans
    ? Array.isArray(effectiveSub.plans)
      ? effectiveSub.plans[0]
      : effectiveSub.plans
    : null;
  const planObj = joinedPlan as {
    name?: string;
    code?: PlanCode;
    limits_json?: unknown;
    features_json?: unknown;
  } | null;

  const leadsLimit = tryReadCanonicalPlanLimit(planObj?.limits_json, 'leads_per_month');
  const aiCallsLimit = tryReadCanonicalPlanLimit(planObj?.limits_json, 'ai_calls_per_month');
  const emailsLimit = tryReadCanonicalPlanLimit(planObj?.limits_json, 'emails_per_month');
  const seatsLimit = readSeatLimit(planObj?.limits_json);
  const csvExportAllowed = readCsvExportEnabled(planObj?.features_json);

  return {
    planName: planObj?.name ?? 'Free Pilot',
    planCode: planObj?.code ?? 'free',
    subscriptionStatus: (effectiveSub?.status as SubscriptionStatus | undefined) ?? 'active',
    leadsUsed:
      typeof usageRow?.leads_count === 'number'
        ? usageRow.leads_count
        : (leadCountRes as unknown as { count?: number } | null)?.count ?? 0,
    leadsLimit,
    aiCallsUsed: typeof usageRow?.ai_calls === 'number' ? usageRow.ai_calls : 0,
    aiCallsLimit,
    emailsUsed: typeof usageRow?.emails_sent === 'number' ? usageRow.emails_sent : 0,
    emailsLimit,
    seatsLimit,
    csvExportAllowed,
    teamMembers: (members ?? []).map((m) => ({
      userId: m.user_id as string,
      displayName: profileMap.get(m.user_id as string) ?? 'Team member',
      role: m.role as TenantRole,
      status: m.status as string,
      joinedAt: m.created_at as string,
    })),
  };
}
