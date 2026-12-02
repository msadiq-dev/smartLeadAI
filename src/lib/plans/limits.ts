/**
 * Canonical plan limit keys matching `plans.limits_json` and `consume_quota` / `can_add_seat`
 * in 002_tables.sql & 003_functions_triggers.sql.
 * Note: `-1` represents unlimited in SQL.
 */
export const CANONICAL_PLAN_LIMIT_KEYS = [
  'leads_per_month',
  'ai_calls_per_month',
  'emails_per_month',
  'seats',
] as const;

export type CanonicalPlanLimitKey = (typeof CANONICAL_PLAN_LIMIT_KEYS)[number];

export class MissingPlanLimitError extends Error {
  readonly code: 'UNKNOWN_PLAN_LIMIT_KEY' | 'MISSING_PLAN_LIMIT_KEY' | 'INVALID_PLAN_LIMIT_VALUE';
  readonly key: string;

  constructor(
    code: 'UNKNOWN_PLAN_LIMIT_KEY' | 'MISSING_PLAN_LIMIT_KEY' | 'INVALID_PLAN_LIMIT_VALUE',
    key: string,
    message: string
  ) {
    super(message);
    this.name = 'MissingPlanLimitError';
    this.code = code;
    this.key = key;
  }
}

export function isCanonicalPlanLimitKey(key: string): key is CanonicalPlanLimitKey {
  return (CANONICAL_PLAN_LIMIT_KEYS as readonly string[]).includes(key);
}

/**
 * Strictly reads ONE canonical plan limit key from `plans.limits_json`.
 * Throws `MissingPlanLimitError` if the key is unknown, missing, or invalid (< -1 / non-integer).
 * Returns `-1` when unlimited.
 */
export function readCanonicalPlanLimit(limitsJson: unknown, key: string): number {
  if (!isCanonicalPlanLimitKey(key)) {
    throw new MissingPlanLimitError(
      'UNKNOWN_PLAN_LIMIT_KEY',
      key,
      `Unknown plan limit key "${key}". Allowed canonical keys: ${CANONICAL_PLAN_LIMIT_KEYS.join(', ')}.`
    );
  }

  if (!limitsJson || typeof limitsJson !== 'object' || Array.isArray(limitsJson)) {
    throw new MissingPlanLimitError(
      'MISSING_PLAN_LIMIT_KEY',
      key,
      `Plan quota configuration is incomplete (missing ${key}).`
    );
  }

  const record = limitsJson as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, key) || record[key] == null) {
    throw new MissingPlanLimitError(
      'MISSING_PLAN_LIMIT_KEY',
      key,
      `Plan quota configuration is incomplete (missing ${key}).`
    );
  }

  const rawValue = record[key];
  const parsed =
    typeof rawValue === 'number'
      ? rawValue
      : typeof rawValue === 'string' && /^-?\d+$/.test(rawValue.trim())
        ? Number.parseInt(rawValue.trim(), 10)
        : Number.NaN;

  if (!Number.isInteger(parsed) || parsed < -1) {
    throw new MissingPlanLimitError(
      'INVALID_PLAN_LIMIT_VALUE',
      key,
      `Plan quota configuration has invalid ${key} value.`
    );
  }

  return parsed;
}

/**
 * Non-throwing variant for read-only UI summaries (workspace usage & AI panel).
 * Fails closed (returns null) if missing/invalid, and throws on unknown keys.
 */
export function tryReadCanonicalPlanLimit(limitsJson: unknown, key: string): number | null {
  if (!isCanonicalPlanLimitKey(key)) {
    throw new MissingPlanLimitError(
      'UNKNOWN_PLAN_LIMIT_KEY',
      key,
      `Unknown plan limit key "${key}". Allowed canonical keys: ${CANONICAL_PLAN_LIMIT_KEYS.join(', ')}.`
    );
  }
  try {
    return readCanonicalPlanLimit(limitsJson, key);
  } catch {
    return null;
  }
}

/**
 * Reads seat quota from canonical `seats` key in `plans.limits_json` (`-1` = unlimited).
 */
export function readSeatLimit(limitsJson: unknown): number | null {
  return tryReadCanonicalPlanLimit(limitsJson, 'seats');
}

export function isLeadOverQuota(lead: { metadata?: unknown } | null | undefined): boolean {
  if (
    !lead ||
    !lead.metadata ||
    typeof lead.metadata !== 'object' ||
    Array.isArray(lead.metadata)
  ) {
    return false;
  }
  return (lead.metadata as Record<string, unknown>).over_quota === true;
}

export function isLeadPossibleDuplicate(lead: { metadata?: unknown } | null | undefined): boolean {
  if (
    !lead ||
    !lead.metadata ||
    typeof lead.metadata !== 'object' ||
    Array.isArray(lead.metadata)
  ) {
    return false;
  }
  return (lead.metadata as Record<string, unknown>).possible_duplicate === true;
}

export function isLeadDailyCapExceeded(lead: { metadata?: unknown } | null | undefined): boolean {
  if (
    !lead ||
    !lead.metadata ||
    typeof lead.metadata !== 'object' ||
    Array.isArray(lead.metadata)
  ) {
    return false;
  }
  return (lead.metadata as Record<string, unknown>).daily_cap_exceeded === true;
}

/**
 * Checks whether a plan explicitly enables CSV export (`features_json.csv_export === true`).
 * Fails closed (`false`) if unset or non-boolean.
 */
export function readCsvExportEnabled(featuresJson: unknown): boolean {
  if (!featuresJson || typeof featuresJson !== 'object' || Array.isArray(featuresJson)) {
    return false;
  }
  return (featuresJson as Record<string, unknown>).csv_export === true;
}

export interface PlanFeatureItem {
  key: 'csv_export' | 'ai_qualification' | 'auto_send' | 'followups' | 'digest';
  label: string;
  enabled: boolean;
}

const PLAN_FEATURE_DEFS: Array<{
  key: PlanFeatureItem['key'];
  label: string;
  alwaysInclude?: boolean;
}> = [
  { key: 'csv_export', label: 'CSV export', alwaysInclude: true },
  { key: 'ai_qualification', label: 'AI qualification' },
  { key: 'auto_send', label: 'Auto-send replies' },
  { key: 'followups', label: 'Follow-up reminders' },
  { key: 'digest', label: 'Daily digest' },
];

/**
 * Reads canonical feature flags from `plans.features_json`.
 * Always includes `csv_export` (fails closed to `false`), and includes any
 * optional boolean flags present on the plan row.
 */
export function readPlanFeatures(featuresJson: unknown): PlanFeatureItem[] {
  const record =
    featuresJson && typeof featuresJson === 'object' && !Array.isArray(featuresJson)
      ? (featuresJson as Record<string, unknown>)
      : {};

  const items: PlanFeatureItem[] = [];
  for (const def of PLAN_FEATURE_DEFS) {
    const raw = record[def.key];
    if (def.alwaysInclude || typeof raw === 'boolean') {
      items.push({
        key: def.key,
        label: def.label,
        enabled: raw === true,
      });
    }
  }
  return items;
}

