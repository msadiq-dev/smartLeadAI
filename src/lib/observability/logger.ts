export type LogLevel = 'info' | 'warn' | 'error';

/**
 * Keys that must NEVER appear in server logs (personal data, lead content, AI drafts, credentials).
 */
const FORBIDDEN_LOG_KEYS = new Set([
  'email',
  'replytoemail',
  'replyto',
  'notifyemail',
  'customeremail',
  'phone',
  'inquiry',
  'suggestedreply',
  'rawbody',
  'body',
  'question',
  'answer',
  'name',
  'displayname',
  'leadname',
  'aitonenotes',
  'summary',
  'password',
  'token',
  'turnstiletoken',
  'unsubscribetoken',
  'signedtoken',
  'authorization',
  'cookie',
  'secret',
  'apikey',
  'servicerole',
  'servicerolekey',
  'supabaseservicerolekey',
  'supabasesecretkey',
  'geminiapikey',
  'geminikey',
  'cronsecret',
  'turnstilesecretkey',
  'databaseurl',
  'webhooksecret',
  'paymentwebhooksecret',
  'unsubscribesecret',
  'unsubscribetokensecret',
  'privatekey',
]);

function normalizeLogKey(key: string): string {
  return key.toLowerCase().replace(/[-_]/g, '');
}

function scrubSecretSubstrings(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/sb_secret_[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/whsec_[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]')
    .replace(/sk-[A-Za-z0-9_-]{10,}/g, '[redacted]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]*)?/g, '[redacted]');
}

export function createRequestId(): string {
  return globalThis.crypto.randomUUID();
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const scrubbed = scrubSecretSubstrings(value);
    return scrubbed.length > 240 ? `${scrubbed.slice(0, 240)}...[truncated]` : scrubbed;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_LOG_KEYS.has(normalizeLogKey(k))) {
        out[k] = '[redacted]';
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Emits structured JSON logs containing ONLY operational metadata (requestId, IDs, counts, status, latency).
 * Automatically redacts any PII or credential keys.
 */
export function logServerEvent(
  level: LogLevel,
  event: string,
  meta: Record<string, unknown> = {}
): void {
  const safeMeta = sanitizeValue(meta) as Record<string, unknown>;
  const payload = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...safeMeta,
  });

  if (level === 'error') {
    console.error(payload);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

/**
 * Prints a development-only terminal summary listing ONLY missing variable NAMES
 * grouped by subsystem (never values). Must only be called in non-production environments.
 */
export function logDevelopmentStartupSummary(message: string): void {
  console.warn(message);
}
