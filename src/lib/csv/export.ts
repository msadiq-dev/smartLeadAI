import { neutralizeCsvExportCell } from '@/lib/csv/formula';
import type { LeadMetadata } from '@/types/database';

export const LEAD_EXPORT_DB_COLUMNS = [
  'id',
  'created_at',
  'name',
  'email',
  'phone',
  'status',
  'source',
  'priority',
  'consent_at',
  'replied_at',
  'last_contacted_at',
  'closed_at',
  'archived_at',
  'followup_count',
  'metadata',
  'inquiry',
] as const;

export const LEAD_EXPORT_HEADERS = [
  'id',
  'created_at',
  'name',
  'email',
  'phone',
  'status',
  'source',
  'priority',
  'possible_duplicate',
  'over_quota',
  'consent_at',
  'replied_at',
  'last_contacted_at',
  'closed_at',
  'archived_at',
  'followup_count',
  'inquiry',
] as const;

export interface LeadExportRow {
  id: string;
  created_at: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  source: string;
  priority: string | null;
  consent_at: string | null;
  replied_at: string | null;
  last_contacted_at: string | null;
  closed_at: string | null;
  archived_at: string | null;
  followup_count: number;
  metadata?: LeadMetadata | null;
  inquiry: string;
}

export function getLeadExportHeaderLine(): string {
  return `${LEAD_EXPORT_HEADERS.map((h) => neutralizeCsvExportCell(h)).join(',')}\r\n`;
}

export function serializeLeadExportRow(row: LeadExportRow): string {
  const meta = row.metadata ?? {};
  const possibleDuplicate = meta.possible_duplicate === true;
  const overQuota = meta.over_quota === true;

  const cells = [
    row.id,
    row.created_at,
    row.name,
    row.email,
    row.phone ?? '',
    row.status,
    row.source,
    row.priority ?? '',
    possibleDuplicate ? 'true' : 'false',
    overQuota ? 'true' : 'false',
    row.consent_at ?? '',
    row.replied_at ?? '',
    row.last_contacted_at ?? '',
    row.closed_at ?? '',
    row.archived_at ?? '',
    String(row.followup_count ?? 0),
    row.inquiry,
  ];
  return `${cells.map((cell) => neutralizeCsvExportCell(cell)).join(',')}\r\n`;
}

export function buildLeadExportFilename(slug: string, now = new Date()): string {
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'workspace';
  const datePart = now.toISOString().slice(0, 10);
  return `smartlead-leads-${safeSlug}-${datePart}.csv`;
}
