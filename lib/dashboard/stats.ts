// Pure helpers for normalizing dashboard_stats RPC output, plan usage meters, and embed snippets.

export interface DashboardMetrics {
  totalLeads: number;
  newLast7Days: number;
  needsHumanReview: number;
  awaitingFirstReply: number;
  byStatus: Record<string, number>;
  bySource: Record<string, number>;
}

export interface PlanLimitsNormalized {
  leads: number;
  aiCalls: number;
  emails: number;
}

export interface UsageTone {
  percent: number;
  clampedPercent: number;
  tone: 'normal' | 'warning' | 'exceeded';
  statusText: string | null;
}

function toSafeCount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed);
    }
  }
  return null;
}

function parseBreakdownMap(
  raw: unknown,
  keyField: string
): Record<string, number> | null {
  if (!raw) return null;

  if (Array.isArray(raw)) {
    const map: Record<string, number> = {};
    for (const item of raw) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const key =
        typeof obj[keyField] === 'string'
          ? obj[keyField]
          : typeof obj.key === 'string'
            ? obj.key
            : typeof obj.name === 'string'
              ? obj.name
              : null;
      const count = toSafeCount(obj.count ?? obj.total ?? obj.value);
      if (key && count !== null) {
        map[key] = (map[key] ?? 0) + count;
      }
    }
    return map;
  }

  if (typeof raw === 'object') {
    const map: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const count = toSafeCount(v);
      if (count !== null) {
        map[k] = count;
      }
    }
    return map;
  }

  return null;
}

export function parseDashboardStatsRpc(
  rpcData: unknown,
  fallback: DashboardMetrics
): DashboardMetrics {
  if (!rpcData || typeof rpcData !== 'object' || Array.isArray(rpcData)) {
    return fallback;
  }

  const obj = rpcData as Record<string, unknown>;
  const byStatus =
    parseBreakdownMap(obj.by_status ?? obj.status_counts ?? obj.statuses, 'status') ??
    fallback.byStatus;
  const bySource =
    parseBreakdownMap(obj.by_source ?? obj.source_counts ?? obj.sources, 'source') ??
    fallback.bySource;

  const totalLeads =
    toSafeCount(obj.total_leads ?? obj.total) ?? fallback.totalLeads;
  const newLast7Days =
    toSafeCount(
      obj.new_last_7_days ?? obj.new_7d ?? obj.last_7_days ?? obj.recent_7d
    ) ?? fallback.newLast7Days;
  const needsHumanReview =
    toSafeCount(
      obj.needs_review ??
        obj.needs_human_review ??
        obj.needing_human_review ??
        obj.requires_review
    ) ?? fallback.needsHumanReview;

  const awaitingFromStatus =
    (byStatus.new ?? 0) + (byStatus.ai_qualified ?? 0);
  const awaitingFirstReply =
    toSafeCount(
      obj.awaiting_first_reply ?? obj.awaiting_reply ?? obj.unreplied
    ) ??
    (Object.keys(byStatus).length > 0
      ? awaitingFromStatus
      : fallback.awaitingFirstReply);

  return {
    totalLeads,
    newLast7Days,
    needsHumanReview,
    awaitingFirstReply,
    byStatus,
    bySource,
  };
}

export function parsePlanLimits(limitsJson: unknown): PlanLimitsNormalized {
  const defaults: PlanLimitsNormalized = {
    leads: 50,
    aiCalls: 50,
    emails: 50,
  };

  if (!limitsJson || typeof limitsJson !== 'object' || Array.isArray(limitsJson)) {
    return defaults;
  }

  const obj = limitsJson as Record<string, unknown>;
  const leads =
    toSafeCount(
      obj.leads_per_month ?? obj.leads ?? obj.monthly_leads ?? obj.max_leads
    ) ?? defaults.leads;
  const aiCalls =
    toSafeCount(
      obj.ai_calls_per_month ??
        obj.ai_calls ??
        obj.monthly_ai_calls ??
        obj.max_ai_calls
    ) ?? defaults.aiCalls;
  const emails =
    toSafeCount(
      obj.emails_per_month ?? obj.emails ?? obj.monthly_emails ?? obj.max_emails
    ) ?? defaults.emails;

  return { leads, aiCalls, emails };
}

// Turns orange at >= 80% and red at >= 100% per SaaS quota threshold rules.
export function getUsageBarTone(used: number, limit: number): UsageTone {
  if (limit <= 0) {
    return {
      percent: used > 0 ? 100 : 0,
      clampedPercent: used > 0 ? 100 : 0,
      tone: used > 0 ? 'exceeded' : 'normal',
      statusText: used > 0 ? 'Limit reached' : null,
    };
  }

  const rawPercent = Math.round((used / limit) * 100);
  const clampedPercent = Math.max(0, Math.min(100, rawPercent));

  if (rawPercent >= 100) {
    return {
      percent: rawPercent,
      clampedPercent,
      tone: 'exceeded',
      statusText: 'Limit reached',
    };
  }

  if (rawPercent >= 80) {
    return {
      percent: rawPercent,
      clampedPercent,
      tone: 'warning',
      statusText: 'Approaching limit',
    };
  }

  return {
    percent: rawPercent,
    clampedPercent,
    tone: 'normal',
    statusText: null,
  };
}

export function getCurrentUtcMonthStart(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}-01`;
}

export function buildPublicFormUrl(siteUrl: string, publicFormId: string): string {
  const base = siteUrl.replace(/\/+$/, '');
  return `${base}/f/${encodeURIComponent(publicFormId)}`;
}

function escapeAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildEmbedIframeSnippet(
  formUrl: string,
  businessName: string
): string {
  const safeTitle = escapeAttr(`${businessName} Inquiry Form`);
  const safeUrl = escapeAttr(formUrl);
  return `<iframe src="${safeUrl}" title="${safeTitle}" style="width:100%;min-height:640px;border:0;border-radius:12px;" loading="lazy"></iframe>`;
}
