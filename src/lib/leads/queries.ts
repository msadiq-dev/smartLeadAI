import { createClient } from '@/lib/supabase/server';
import { LEAD_STATUSES, type LeadPriority, type LeadSource, type LeadStatus } from '@/lib/leads/lifecycle';
import type {
  LeadRecord,
  PublicFormSettings,
  TenantMemberOption,
  TenantRole,
  TimelineEntry,
} from '@/types/database';

export interface DashboardStats {
  totalLeads: number;
  newLeads: number;
  newLeads7d: number;
  dailyCapLeadsCount: number;
  overQuotaLeadsCount: number;
  statusCounts: Record<LeadStatus, number>;
  recentEvents: Array<{
    id: string;
    leadId: string;
    leadName: string;
    type: string;
    body: string | null;
    createdAt: string;
  }>;
}

export function parseTenantDashboardStatsPayload(raw: unknown): {
  totalLeads: number;
  newLeads7d: number;
  statusCounts: Record<LeadStatus, number>;
} {
  const statusCounts = Object.fromEntries(
    LEAD_STATUSES.map((s) => [s, 0])
  ) as Record<LeadStatus, number>;

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { totalLeads: 0, newLeads7d: 0, statusCounts };
  }

  const obj = raw as Record<string, unknown>;
  const totalLeads =
    typeof obj.total === 'number' && Number.isFinite(obj.total) && obj.total >= 0
      ? Math.trunc(obj.total)
      : 0;
  const newLeads7d =
    typeof obj.new_7d === 'number' && Number.isFinite(obj.new_7d) && obj.new_7d >= 0
      ? Math.trunc(obj.new_7d)
      : 0;

  if (obj.by_status && typeof obj.by_status === 'object' && !Array.isArray(obj.by_status)) {
    const byStatus = obj.by_status as Record<string, unknown>;
    for (const status of LEAD_STATUSES) {
      const val = byStatus[status];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        statusCounts[status] = Math.trunc(val);
      }
    }
  }

  return { totalLeads, newLeads7d, statusCounts };
}

export async function getDashboardStats(tenantId: string): Promise<DashboardStats> {
  const supabase = await createClient();

  const [
    { data: rpcStats, error: statsErr },
    { count: dailyCapCount },
    { count: overQuotaCount },
    { data: logRows },
    { data: noteRows },
  ] = await Promise.all([
    supabase.rpc('tenant_dashboard_stats', { p_tenant_id: tenantId }),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .is('archived_at', null)
      .filter('metadata->>daily_cap_exceeded', 'eq', 'true'),
    supabase
      .from('leads')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .is('archived_at', null)
      .filter('metadata->>over_quota', 'eq', 'true'),
    supabase
      .from('automation_logs')
      .select('id, lead_id, workflow, action, status, created_at, leads(name)')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('lead_notes')
      .select('id, lead_id, body, created_at, leads(name)')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  if (statsErr) {
    throw new Error('Unable to load dashboard stats.');
  }

  const parsedStats = parseTenantDashboardStatsPayload(rpcStats);

  const mappedLogs = (logRows ?? [])
    .filter((row) => typeof row.lead_id === 'string')
    .map((row) => {
      const joinedLead = Array.isArray(row.leads) ? row.leads[0] : row.leads;
      return {
        id: `log-${row.id as string}`,
        leadId: row.lead_id as string,
        leadName: (joinedLead as { name?: string } | null)?.name ?? 'Lead',
        type: String(row.action ?? 'automation'),
        body: `${String(row.workflow)} (${String(row.status)})`,
        createdAt: row.created_at as string,
      };
    });

  const mappedNotes = (noteRows ?? []).map((row) => {
    const joinedLead = Array.isArray(row.leads) ? row.leads[0] : row.leads;
    return {
      id: `note-${row.id as string}`,
      leadId: row.lead_id as string,
      leadName: (joinedLead as { name?: string } | null)?.name ?? 'Lead',
      type: 'note',
      body: (row.body as string | null) ?? null,
      createdAt: row.created_at as string,
    };
  });

  const recentEvents = [...mappedNotes, ...mappedLogs]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 10);

  return {
    totalLeads: parsedStats.totalLeads,
    newLeads: parsedStats.statusCounts.new,
    newLeads7d: parsedStats.newLeads7d,
    dailyCapLeadsCount: dailyCapCount ?? 0,
    overQuotaLeadsCount: overQuotaCount ?? 0,
    statusCounts: parsedStats.statusCounts,
    recentEvents,
  };
}

export async function getOverQuotaLeadsCount(tenantId: string): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .is('archived_at', null)
    .filter('metadata->>over_quota', 'eq', 'true');

  return count ?? 0;
}

export interface ListLeadsParams {
  tenantId: string;
  page?: number;
  pageSize?: number;
  q?: string;
  status?: LeadStatus | 'all';
  priority?: LeadPriority | 'all';
  source?: LeadSource | 'all';
  assignedTo?: string; // 'all' | 'unassigned' | uuid
  archived?: 'active' | 'archived' | 'all';
}

export interface ListLeadsResult {
  leads: LeadRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,()*%\\"':;]/g, ' ').trim().slice(0, 80);
}

export async function listLeads(params: ListLeadsParams): Promise<ListLeadsResult> {
  const supabase = await createClient();
  const pageSize = Math.min(Math.max(params.pageSize ?? 25, 1), 50);
  const page = Math.max(params.page ?? 1, 1);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  // C1 fix: search with parameterized `.ilike()` per column instead of `.or()` string interpolation
  let matchedSearchIds: string[] | null = null;
  if (params.q) {
    const clean = sanitizeSearchTerm(params.q);
    if (clean.length > 0) {
      const pattern = `%${clean}%`;
      const [byName, byEmail, byPhone] = await Promise.all([
        supabase
          .from('leads')
          .select('id')
          .eq('tenant_id', params.tenantId)
          .ilike('name', pattern)
          .limit(300),
        supabase
          .from('leads')
          .select('id')
          .eq('tenant_id', params.tenantId)
          .ilike('email', pattern)
          .limit(300),
        supabase
          .from('leads')
          .select('id')
          .eq('tenant_id', params.tenantId)
          .ilike('phone', pattern)
          .limit(300),
      ]);

      if (byName.error || byEmail.error || byPhone.error) {
        throw new Error('Unable to search leads right now.');
      }

      const idSet = new Set<string>();
      for (const row of [...(byName.data ?? []), ...(byEmail.data ?? []), ...(byPhone.data ?? [])]) {
        if (typeof row.id === 'string') idSet.add(row.id);
      }
      matchedSearchIds = Array.from(idSet);

      if (matchedSearchIds.length === 0) {
        return {
          leads: [],
          totalCount: 0,
          page,
          pageSize,
          totalPages: 1,
        };
      }
    }
  }

  let query = supabase
    .from('leads')
    .select('*', { count: 'exact' })
    .eq('tenant_id', params.tenantId)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (params.archived === 'archived') {
    query = query.not('archived_at', 'is', null);
  } else if (params.archived !== 'all') {
    query = query.is('archived_at', null);
  }

  if (params.status && params.status !== 'all') {
    query = query.eq('status', params.status);
  }

  if (params.priority && params.priority !== 'all') {
    query = query.eq('priority', params.priority);
  }

  if (params.source && params.source !== 'all') {
    query = query.eq('source', params.source);
  }

  if (params.assignedTo === 'unassigned') {
    query = query.is('assigned_to', null);
  } else if (params.assignedTo && params.assignedTo !== 'all') {
    query = query.eq('assigned_to', params.assignedTo);
  }

  if (matchedSearchIds !== null) {
    query = query.in('id', matchedSearchIds);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new Error('Unable to load leads.');
  }

  const totalCount = count ?? 0;
  const totalPages = Math.max(Math.ceil(totalCount / pageSize), 1);

  return {
    leads: (data ?? []) as LeadRecord[],
    totalCount,
    page,
    pageSize,
    totalPages,
  };
}

export async function getTenantMembers(tenantId: string): Promise<TenantMemberOption[]> {
  const supabase = await createClient();
  const { data: members } = await supabase
    .from('tenant_members')
    .select('user_id, role')
    .eq('tenant_id', tenantId)
    .eq('status', 'active')
    .order('created_at', { ascending: true });

  if (!members || members.length === 0) return [];

  const userIds = members.map((m) => m.user_id as string);
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name')
    .in('id', userIds);

  const profileMap = new Map(
    (profiles ?? []).map((p) => [p.id as string, (p.display_name as string) || 'Team member'])
  );

  return members.map((m) => ({
    userId: m.user_id as string,
    displayName: profileMap.get(m.user_id as string) ?? 'Team member',
    role: m.role as TenantRole,
  }));
}

export async function getLeadDetail(
  tenantId: string,
  leadId: string
): Promise<{
  lead: LeadRecord;
  timeline: TimelineEntry[];
  members: TenantMemberOption[];
} | null> {
  const supabase = await createClient();

  const [{ data: lead }, { data: notes }, { data: logs }, { data: emails }, members] =
    await Promise.all([
      supabase
        .from('leads')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('id', leadId)
        .maybeSingle<LeadRecord>(),
      supabase
        .from('lead_notes')
        .select('id, lead_id, author_id, body, created_at')
        .eq('tenant_id', tenantId)
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false }),
      supabase
        .from('automation_logs')
        .select('id, lead_id, workflow, action, status, safe_metadata, created_at')
        .eq('tenant_id', tenantId)
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false }),
      supabase
        .from('email_messages')
        .select('id, lead_id, kind, subject, status, sent_by, sent_by_user, created_at')
        .eq('tenant_id', tenantId)
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false }),
      getTenantMembers(tenantId),
    ]);

  if (!lead) return null;

  const memberNameMap = new Map(members.map((m) => [m.userId, m.displayName]));

  const noteEntries: TimelineEntry[] = (notes ?? []).map((note) => {
    const authorId = (note.author_id as string | null) ?? null;
    return {
      id: `note-${note.id as string}`,
      lead_id: note.lead_id as string,
      source: 'note',
      action: 'note',
      body: note.body as string,
      metadata: {},
      actor_user_id: authorId,
      actor_display_name: authorId
        ? memberNameMap.get(authorId) ?? 'Team member'
        : 'Team member',
      created_at: note.created_at as string,
    };
  });

  const logEntries: TimelineEntry[] = (logs ?? []).map((log) => ({
    id: `log-${log.id as string}`,
    lead_id: (log.lead_id as string | null) ?? leadId,
    source: 'log',
    action: String(log.action ?? 'automation'),
    body: `${String(log.workflow)} — ${String(log.action)} (${String(log.status)})`,
    status: String(log.status),
    metadata: ((log.safe_metadata as Record<string, unknown> | null) ?? {}),
    actor_user_id: null,
    actor_display_name: 'Automation',
    created_at: log.created_at as string,
  }));

  const emailEntries: TimelineEntry[] = (emails ?? []).map((msg) => {
    const sentByUser = (msg.sent_by_user as string | null) ?? null;
    return {
      id: `email-${msg.id as string}`,
      lead_id: (msg.lead_id as string | null) ?? leadId,
      source: 'email',
      action: `email.${String(msg.kind)}`,
      body: `${String(msg.subject)} (${String(msg.status)})`,
      status: String(msg.status),
      metadata: { sent_by: msg.sent_by, kind: msg.kind },
      actor_user_id: sentByUser,
      actor_display_name: sentByUser
        ? memberNameMap.get(sentByUser) ?? 'Team member'
        : 'Automation',
      created_at: msg.created_at as string,
    };
  });

  const timeline = [...noteEntries, ...logEntries, ...emailEntries].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
  );

  return {
    lead,
    timeline,
    members,
  };
}

export async function getTenantPublicForm(
  tenantId: string
): Promise<PublicFormSettings | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('lead_forms')
    .select('id, public_key, name, active, allowed_origins, success_message, created_at')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.id as string,
    publicKey: data.public_key as string,
    name: data.name as string,
    active: Boolean(data.active),
    allowedOrigins: (data.allowed_origins as string[] | null) ?? [],
    successMessage: (data.success_message as string | null) ?? null,
    createdAt: data.created_at as string,
  };
}
