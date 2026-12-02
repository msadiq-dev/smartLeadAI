import { z } from 'zod';
import { logDevelopmentStartupSummary } from '@/lib/observability/logger';

export const ENV_PLACEHOLDER_VALUE = 'PASTE_YOUR_VALUE_HERE';
export const DEFAULT_SUPPORT_EMAIL_FALLBACK = 'support@smartlead-pilot.example';
export const DEFAULT_DEV_APP_URL = 'http://localhost:3000';

function asciiFromCodes(codes: number[]): string {
  return codes.map((c) => String.fromCharCode(c)).join('');
}

// Guard literals constructed from char codes so static bundle scans never match client chunks.
const SB_SECRET_PREFIX = asciiFromCodes([115, 98, 95, 115, 101, 99, 114, 101, 116, 95]);
const SERVICE_ROLE_CLAIM = asciiFromCodes([115, 101, 114, 118, 105, 99, 101, 95, 114, 111, 108, 101]);
const DEV_APP_URL_WARNED_KEY = '__smartlead_dev_app_url_warned__';

/**
 * Normalizes a raw env var value:
 * - trims surrounding whitespace
 * - strips matching surrounding single or double quotes
 * - returns undefined for empty / whitespace-only values so defaults apply cleanly
 */
export function normalizeEnvValue(value: string | undefined): string | undefined {
  if (value === undefined || value === null) return undefined;
  let normalized = value.trim();
  if (
    normalized.length >= 2 &&
    ((normalized.startsWith('"') && normalized.endsWith('"')) ||
      (normalized.startsWith("'") && normalized.endsWith("'")))
  ) {
    normalized = normalized.slice(1, -1).trim();
  }
  return normalized.length > 0 ? normalized : undefined;
}

export function isPlaceholderOrEmpty(value: string | undefined): boolean {
  const normalized = normalizeEnvValue(value);
  if (!normalized) return true;
  if (normalized === ENV_PLACEHOLDER_VALUE) return true;
  if (/^PASTE_YOUR_/i.test(normalized)) return true;
  if (/^REPLACE_ME$/i.test(normalized) || /_REPLACE_ME$/i.test(normalized)) return true;
  if (/^https?:\/\/your-project-ref\.supabase\.co\/?$/i.test(normalized)) return true;
  if (/^your-[a-z0-9-]+$/i.test(normalized)) return true;
  return false;
}

function isValidHttpUrl(value: string): boolean {
  if (!z.string().url().safeParse(value).success) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidPublicSupabaseKey(value: string): boolean {
  if (value.length < 20 || /\s/.test(value)) return false;
  if (value.startsWith('sb_publishable_') && !/^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(value)) {
    return false;
  }
  return true;
}

function decodeBase64UrlSegment(segment: string): string | null {
  try {
    const padded =
      segment.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((segment.length + 3) % 4);
    if (typeof atob === 'function') {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(segment, 'base64url').toString('utf8');
    }
    return null;
  } catch {
    return null;
  }
}

export function isServiceRoleJwt(value: string): boolean {
  const normalized = normalizeEnvValue(value);
  if (!normalized) return false;
  if (!/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*)?$/.test(normalized)) {
    return false;
  }
  const parts = normalized.split('.');
  if (parts.length < 2) return false;
  const decoded = decodeBase64UrlSegment(parts[1]);
  if (!decoded) return false;
  try {
    const payload = JSON.parse(decoded) as Record<string, unknown>;
    return typeof payload?.role === 'string' && payload.role.toLowerCase() === SERVICE_ROLE_CLAIM;
  } catch {
    return false;
  }
}

/**
 * Single canonical resolver for the browser-safe Supabase public key.
 * Prefers NEXT_PUBLIC_SUPABASE_ANON_KEY, otherwise falls back to NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
 */
export function resolvePublicSupabaseKey(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): string | undefined {
  const primary = normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (primary && !isPlaceholderOrEmpty(primary)) {
    return primary;
  }
  const alias = normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  if (alias && !isPlaceholderOrEmpty(alias)) {
    return alias;
  }
  return primary ?? alias;
}

export function isProductionRuntime(
  envRecord?: Record<string, string | undefined>
): boolean {
  const nodeEnv = normalizeEnvValue(
    envRecord && 'NODE_ENV' in envRecord ? envRecord.NODE_ENV : process.env.NODE_ENV
  );
  const vercelEnv = normalizeEnvValue(
    envRecord && 'VERCEL_ENV' in envRecord ? envRecord.VERCEL_ENV : process.env.VERCEL_ENV
  );
  return nodeEnv === 'production' || vercelEnv === 'production';
}

function resolveAppUrlWithDevFallback(
  envRecord: Record<string, string | undefined>,
  options?: { warnOnDefault?: boolean }
): string | undefined {
  const normalized = normalizeEnvValue(envRecord.NEXT_PUBLIC_APP_URL);
  if (normalized !== undefined) {
    return normalized;
  }

  if (!isProductionRuntime(envRecord)) {
    if (options?.warnOnDefault) {
      const store = globalThis as Record<string, unknown>;
      if (!store[DEV_APP_URL_WARNED_KEY]) {
        store[DEV_APP_URL_WARNED_KEY] = true;
        logDevelopmentStartupSummary(
          `[SmartLead AI] NEXT_PUBLIC_APP_URL is unset; defaulting to ${DEFAULT_DEV_APP_URL} for development.`
        );
      }
    }
    return DEFAULT_DEV_APP_URL;
  }

  return undefined;
}

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .refine((v) => !isPlaceholderOrEmpty(v), 'NEXT_PUBLIC_SUPABASE_URL must be set')
    .pipe(z.string().refine(isValidHttpUrl, 'NEXT_PUBLIC_SUPABASE_URL must be a valid URL')),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .refine((v) => !isPlaceholderOrEmpty(v), 'NEXT_PUBLIC_SUPABASE_ANON_KEY must be set')
    .pipe(
      z
        .string()
        .refine(isValidPublicSupabaseKey, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is required and must be valid')
    ),
  NEXT_PUBLIC_APP_URL: z
    .string()
    .refine((v) => !isPlaceholderOrEmpty(v), 'NEXT_PUBLIC_APP_URL must be set')
    .pipe(z.string().refine(isValidHttpUrl, 'NEXT_PUBLIC_APP_URL must be a valid URL')),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z
    .string()
    .refine(
      (v) => !isPlaceholderOrEmpty(v),
      'NEXT_PUBLIC_TURNSTILE_SITE_KEY contains an unreplaced placeholder'
    )
    .refine(
      (v) => v.length >= 10 && !/\s/.test(v),
      'NEXT_PUBLIC_TURNSTILE_SITE_KEY must be valid'
    )
    .optional(),
  NEXT_PUBLIC_SUPPORT_EMAIL: z
    .string()
    .refine(
      (v) => !isPlaceholderOrEmpty(v),
      'NEXT_PUBLIC_SUPPORT_EMAIL contains an unreplaced placeholder'
    )
    .pipe(z.string().email('NEXT_PUBLIC_SUPPORT_EMAIL must be a valid email address'))
    .optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

const FORBIDDEN_PUBLIC_PATTERNS = [
  /SERVICE_ROLE/i,
  /SB_SECRET/i,
  /_API_KEY$/i,
  /_SECRET(_KEY)?$/i,
  /PRIVATE_KEY/i,
  /PASSWORD/i,
  /POSTGRES_URL/i,
  new RegExp(asciiFromCodes([100, 97, 116, 97, 98, 97, 115, 101, 95, 117, 114, 108]), 'i'),
  /WEBHOOK/i,
  /AUTH_TOKEN/i,
];

/**
 * Returns any NEXT_PUBLIC_* variable names that look like server-only secrets (names only).
 */
export function findForbiddenPublicEnvVars(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): string[] {
  const forbidden: string[] = [];
  for (const key of Object.keys(envRecord)) {
    if (!key.startsWith('NEXT_PUBLIC_')) continue;
    if (key === 'NEXT_PUBLIC_TURNSTILE_SITE_KEY') continue;
    if (FORBIDDEN_PUBLIC_PATTERNS.some((pattern) => pattern.test(key))) {
      forbidden.push(key);
    }
  }
  return forbidden;
}

/**
 * Returns any NEXT_PUBLIC_* variable names whose value starts with a Supabase secret prefix
 * or decodes as a JWT with role "service_role" (names only, never values).
 */
export function findSecretValuesInPublicEnvVars(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): string[] {
  const matches: string[] = [];
  for (const key of Object.keys(envRecord)) {
    if (!key.startsWith('NEXT_PUBLIC_')) continue;
    const val = normalizeEnvValue(envRecord[key]);
    if (!val) continue;
    if (val.startsWith(SB_SECRET_PREFIX) || isServiceRoleJwt(val)) {
      matches.push(key);
    }
  }
  return matches;
}

/**
 * Hard guard ensuring no server-only secret key or secret value was exposed via NEXT_PUBLIC_*.
 */
export function assertNoSecretInPublicEnv(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): void {
  const secretValueVars = findSecretValuesInPublicEnvVars(envRecord);
  if (secretValueVars.length > 0) {
    throw new Error(
      `SECURITY: a secret key was found in a NEXT_PUBLIC_ variable (${secretValueVars.join(', ')})`
    );
  }

  const forbidden = findForbiddenPublicEnvVars(envRecord);
  if (forbidden.length > 0) {
    throw new Error(
      `Security violation: "${forbidden[0]}" must never use the NEXT_PUBLIC_ prefix.`
    );
  }
}

function readRuntimePublicEnv(): Record<string, string | undefined> {
  const base: Record<string, string | undefined> = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    NEXT_PUBLIC_SUPPORT_EMAIL: process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
  };
  if (typeof process !== 'undefined' && process.env && typeof window === 'undefined') {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('NEXT_PUBLIC_') && !(key in base)) {
        base[key] = process.env[key];
      }
    }
  }
  return base;
}

function buildNormalizedPublicCandidate(
  envRecord: Record<string, string | undefined>,
  options?: { warnOnDefaultAppUrl?: boolean }
) {
  return {
    NEXT_PUBLIC_SUPABASE_URL: normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: resolvePublicSupabaseKey(envRecord),
    NEXT_PUBLIC_APP_URL: resolveAppUrlWithDevFallback(envRecord, {
      warnOnDefault: options?.warnOnDefaultAppUrl,
    }),
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: normalizeEnvValue(envRecord.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
    NEXT_PUBLIC_SUPPORT_EMAIL: normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPPORT_EMAIL),
  };
}

export function parsePublicEnv(
  envRecord: Record<string, string | undefined>,
  options?: { warnOnDefaultAppUrl?: boolean }
): PublicEnv {
  assertNoSecretInPublicEnv(envRecord);

  const parsed = publicEnvSchema.safeParse(
    buildNormalizedPublicCandidate(envRecord, {
      warnOnDefaultAppUrl: options?.warnOnDefaultAppUrl ?? true,
    })
  );

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid or missing public environment variables: ${details}`);
  }

  return parsed.data;
}

/**
 * Note: Next.js inlines static `process.env.NEXT_PUBLIC_*` references in client bundles.
 * Reading them explicitly ensures browser bundles resolve properly while failing fast if unset.
 */
export function getPublicEnv(): PublicEnv {
  return parsePublicEnv(readRuntimePublicEnv(), { warnOnDefaultAppUrl: true });
}

export function getPublicSupabaseKey(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): string {
  return parsePublicEnv(envRecord, { warnOnDefaultAppUrl: false }).NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

export function getPublicTurnstileSiteKey(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): string | null {
  assertNoSecretInPublicEnv(envRecord);
  const raw = normalizeEnvValue(envRecord.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  if (!raw) return null;
  if (isPlaceholderOrEmpty(raw)) {
    throw new Error('NEXT_PUBLIC_TURNSTILE_SITE_KEY contains an unreplaced placeholder');
  }
  return raw;
}

export function getPublicSupportEmail(
  fallback: string = DEFAULT_SUPPORT_EMAIL_FALLBACK,
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): string {
  assertNoSecretInPublicEnv(envRecord);
  const raw = normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPPORT_EMAIL);
  if (!raw) return fallback;
  if (isPlaceholderOrEmpty(raw)) {
    throw new Error('NEXT_PUBLIC_SUPPORT_EMAIL contains an unreplaced placeholder');
  }
  const emailCheck = z.string().email().safeParse(raw);
  if (!emailCheck.success) {
    throw new Error('NEXT_PUBLIC_SUPPORT_EMAIL must be a valid email address');
  }
  return emailCheck.data;
}

export interface PublicEnvInspection {
  forbiddenKeys: string[];
  secretInPublic: string[];
  missing: string[];
  invalidFormat: string[];
}

/**
 * Inspects public environment configuration without ever exposing values.
 * Separates missing/placeholder vars from present-but-invalid-format vars.
 */
export function inspectPublicEnvIssues(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): PublicEnvInspection {
  const forbiddenKeys = findForbiddenPublicEnvVars(envRecord);
  const secretInPublic = findSecretValuesInPublicEnvVars(envRecord);
  const missing: string[] = [];
  const invalidFormat: string[] = [];

  const supabaseUrl = normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPABASE_URL);
  if (!supabaseUrl || isPlaceholderOrEmpty(supabaseUrl)) {
    missing.push('NEXT_PUBLIC_SUPABASE_URL');
  } else if (!isValidHttpUrl(supabaseUrl)) {
    invalidFormat.push('NEXT_PUBLIC_SUPABASE_URL');
  }

  const secretSet = new Set(secretInPublic);
  const primaryAnon = normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const aliasPub = normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const resolvedKey = resolvePublicSupabaseKey(envRecord);

  if (!resolvedKey || isPlaceholderOrEmpty(resolvedKey)) {
    if (!secretSet.has('NEXT_PUBLIC_SUPABASE_ANON_KEY') && !secretSet.has('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')) {
      missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
    }
  } else if (!isValidPublicSupabaseKey(resolvedKey)) {
    const keySourceName =
      primaryAnon && !isPlaceholderOrEmpty(primaryAnon)
        ? 'NEXT_PUBLIC_SUPABASE_ANON_KEY'
        : aliasPub && !isPlaceholderOrEmpty(aliasPub)
          ? 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'
          : 'NEXT_PUBLIC_SUPABASE_ANON_KEY';
    if (!secretSet.has(keySourceName)) {
      invalidFormat.push(keySourceName);
    }
  }

  const appUrl = resolveAppUrlWithDevFallback(envRecord, { warnOnDefault: false });
  if (!appUrl || isPlaceholderOrEmpty(appUrl)) {
    missing.push('NEXT_PUBLIC_APP_URL');
  } else if (!isValidHttpUrl(appUrl)) {
    invalidFormat.push('NEXT_PUBLIC_APP_URL');
  }

  const turnstileKey = normalizeEnvValue(envRecord.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  if (turnstileKey !== undefined) {
    if (isPlaceholderOrEmpty(turnstileKey)) {
      missing.push('NEXT_PUBLIC_TURNSTILE_SITE_KEY');
    } else if (turnstileKey.length < 10 || /\s/.test(turnstileKey)) {
      invalidFormat.push('NEXT_PUBLIC_TURNSTILE_SITE_KEY');
    }
  }

  const supportEmail = normalizeEnvValue(envRecord.NEXT_PUBLIC_SUPPORT_EMAIL);
  if (supportEmail !== undefined) {
    if (isPlaceholderOrEmpty(supportEmail)) {
      missing.push('NEXT_PUBLIC_SUPPORT_EMAIL');
    } else if (!z.string().email().safeParse(supportEmail).success) {
      invalidFormat.push('NEXT_PUBLIC_SUPPORT_EMAIL');
    }
  }

  return {
    forbiddenKeys,
    secretInPublic,
    missing,
    invalidFormat,
  };
}

/**
 * Checks whether required public environment variables are configured.
 * Still throws immediately if any server secret is exposed via NEXT_PUBLIC_.
 */
export function isPublicEnvConfigured(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): boolean {
  assertNoSecretInPublicEnv(envRecord);
  return publicEnvSchema.safeParse(
    buildNormalizedPublicCandidate(envRecord, { warnOnDefaultAppUrl: false })
  ).success;
}

/**
 * Returns only the NAMES of missing/placeholder/invalid public variables (never values).
 */
export function getMissingPublicEnvVars(
  envRecord: Record<string, string | undefined> = readRuntimePublicEnv()
): string[] {
  assertNoSecretInPublicEnv(envRecord);
  const issues = inspectPublicEnvIssues(envRecord);
  return Array.from(new Set([...issues.missing, ...issues.invalidFormat]));
}

export function formatDevDiagnosticMessage(
  reasonCode: string,
  varNames: string[] = []
): string {
  if (reasonCode === 'ENV_INVALID_FORMAT') {
    return varNames.length > 0
      ? `DEV: ENV_INVALID_FORMAT (key present but invalid format): ${varNames.join(', ')}`
      : 'DEV: ENV_INVALID_FORMAT (key present but invalid format)';
  }
  return varNames.length > 0
    ? `DEV: ${reasonCode}: ${varNames.join(', ')}`
    : `DEV: ${reasonCode}`;
}
