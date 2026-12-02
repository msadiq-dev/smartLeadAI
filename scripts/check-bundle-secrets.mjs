import fs from 'node:fs';
import path from 'node:path';

const NEXT_STATIC_DIR = path.resolve(process.cwd(), '.next', 'static');

const SERVER_ONLY_ENV_NAMES = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'TURNSTILE_SECRET_KEY',
  'CRON_SECRET',
  'N8N_INTERNAL_API_SECRET',
  'N8N_WEBHOOK_BASE_URL',
  'N8N_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'RESEND_WEBHOOK_SECRET',
  'EMAIL_FROM_ADDRESS',
  'EMAIL_FROM_NAME',
  'PAYMENT_WEBHOOK_SECRET',
  'UNSUBSCRIBE_TOKEN_SECRET',
  'IP_HASH_SALT',
  'PLATFORM_ADMIN_ALERT_EMAIL',
  'PAYMENT_PROVIDER',
  'BILLING_PROVIDER',
  'BILLING_BANK_NAME',
  'BILLING_BANK_ACCOUNT_TITLE',
  'BILLING_BANK_ACCOUNT_NUMBER',
  'BILLING_BANK_IBAN',
  'BILLING_BANK_INSTRUCTIONS',
  'DATABASE_URL',
  'WEBHOOK_SECRET',
  'EMAIL_PROVIDER_API_KEY',
  'AI_INPUT_PRICE_PER_MTOK_MINOR',
  'AI_OUTPUT_PRICE_PER_MTOK_MINOR',
  'AI_TIMEOUT_MS',
  'AI_MAX_OUTPUT_TOKENS',
  'AI_MANUAL_RATE_LIMIT',
  'AI_MANUAL_RATE_WINDOW_SECONDS',
  'AI_MANUAL_DAILY_CAP',
  'AI_MANUAL_DAILY_WINDOW_SECONDS',
  'PUBLIC_INTAKE_MAX_BYTES',
  'PUBLIC_INTAKE_BURST_LIMIT',
  'PUBLIC_INTAKE_BURST_WINDOW_SECONDS',
  'PUBLIC_DAILY_IP_CAP',
  'PUBLIC_DAILY_TENANT_CAP',
  'PUBLIC_DAILY_CAP_WINDOW_SECONDS',
  'CSV_EXPORT_BATCH_SIZE',
  'CSV_EXPORT_RATE_LIMIT',
  'CSV_EXPORT_RATE_WINDOW_SECONDS',
  'WORKSPACE_DELETE_RATE_LIMIT',
  'WORKSPACE_DELETE_RATE_WINDOW_SECONDS',
  'DIGEST_LOCAL_HOUR',
  'E2E_MOCK_AI',
  'ALLOW_PREVIEW_FRAMING',
];

const FORBIDDEN_LITERALS = [
  ...SERVER_ONLY_ENV_NAMES,
  'service_role',
  'sb_secret_',
  'sb_secret',
];

const FORBIDDEN_SECRET_PATTERNS = [
  /sb_secret_[A-Za-z0-9_-]{4,}/,
  /AIza[0-9A-Za-z_-]{10,}/,
  /sk-[A-Za-z0-9_-]{10,}/,
  /re_[A-Za-z0-9_-]{10,}/,
];

const JWT_TOKEN_PATTERN = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]+)?/g;

function decodeJwtRole(token) {
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const parsed = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    return parsed && typeof parsed.role === 'string' ? parsed.role : null;
  } catch {
    return null;
  }
}

const PUBLIC_NON_SECRET_NAMES = new Set([
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
  'NEXT_PUBLIC_SUPPORT_EMAIL',
]);

const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.css', '.json', '.txt']);

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (TEXT_EXTENSIONS.has(ext) || entry.name.endsWith('.js.map')) {
        out.push(full);
      }
    }
  }
  return out;
}

function isPlaceholder(value) {
  const v = value?.trim() ?? '';
  return (
    !v ||
    v === 'PASTE_YOUR_VALUE_HERE' ||
    /^PASTE_YOUR_/i.test(v) ||
    /^REPLACE_ME$/i.test(v) ||
    /_REPLACE_ME$/i.test(v) ||
    /^your-[a-z0-9-]+$/i.test(v)
  );
}

function normalizeValue(raw) {
  if (typeof raw !== 'string') return '';
  let v = raw.trim();
  if (
    v.length >= 2 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  ) {
    v = v.slice(1, -1).trim();
  }
  return v;
}

function parseEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = normalizeValue(line.slice(eqIndex + 1));
    result[key] = val;
  }
  return result;
}

if (!fs.existsSync(NEXT_STATIC_DIR)) {
  console.error(
    'Bundle secret check failed: .next/static does not exist. Run "npm run build" first.'
  );
  process.exit(1);
}

const envSources = [
  process.env,
  parseEnvFile(path.resolve(process.cwd(), '.env')),
  parseEnvFile(path.resolve(process.cwd(), '.env.development')),
  parseEnvFile(path.resolve(process.cwd(), '.env.local')),
  parseEnvFile(path.resolve(process.cwd(), '.env.production')),
];

const candidateEnvNames = new Set(SERVER_ONLY_ENV_NAMES);
for (const source of envSources) {
  if (!source) continue;
  for (const key of Object.keys(source)) {
    if (PUBLIC_NON_SECRET_NAMES.has(key)) continue;
    if (/SECRET|KEY|TOKEN|PASSWORD|DATABASE_URL|WEBHOOK|SALT|PRIVATE/i.test(key)) {
      candidateEnvNames.add(key);
    }
  }
}

const seenSecretPairs = new Set();
const secretValuesToCheck = [];
for (const name of candidateEnvNames) {
  for (const source of envSources) {
    const val = normalizeValue(source?.[name]);
    if (val.length < 8 || isPlaceholder(val)) continue;
    const dedupe = `${name}:${val}`;
    if (seenSecretPairs.has(dedupe)) continue;
    seenSecretPairs.add(dedupe);
    secretValuesToCheck.push({ name, value: val });
  }
}

const files = walkFiles(NEXT_STATIC_DIR);
const findings = [];

for (const filePath of files) {
  const content = fs.readFileSync(filePath, 'utf8');
  // @supabase/supabase-js intentionally contains `.startsWith("sb_secret_")` in its browser
  // SDK guard to throw if a secret key is misused client-side; ignore only that exact check.
  const sanitizedForLiteralScan = content.replace(/\.startsWith\(["']sb_secret_["']\)/g, '');
  const relPath = path.relative(process.cwd(), filePath).split(path.sep).join('/');

  for (const literal of FORBIDDEN_LITERALS) {
    if (sanitizedForLiteralScan.includes(literal)) {
      findings.push({ file: relPath, reason: `forbidden identifier "${literal}"` });
    }
  }

  for (const pattern of FORBIDDEN_SECRET_PATTERNS) {
    if (pattern.test(content)) {
      findings.push({
        file: relPath,
        reason: `secret-like token pattern ${pattern} matched in client static asset`,
      });
    }
  }

  const jwtMatches = content.match(JWT_TOKEN_PATTERN) ?? [];
  for (const jwtToken of jwtMatches) {
    const role = decodeJwtRole(jwtToken);
    if (role !== 'anon') {
      findings.push({
        file: relPath,
        reason:
          role === 'service_role'
            ? 'Supabase service_role JWT leaked into client static asset'
            : 'JWT-like secret token matched in client static asset',
      });
    }
  }

  for (const secret of secretValuesToCheck) {
    if (content.includes(secret.value)) {
      findings.push({
        file: relPath,
        reason: `value of server-only variable ${secret.name} leaked into client static asset`,
      });
    }
  }
}

if (findings.length > 0) {
  console.error('SECURITY FAILURE: Server-only secrets or identifiers found in .next/static:');
  for (const finding of findings) {
    console.error(` - ${finding.file}: ${finding.reason}`);
  }
  process.exit(1);
}

console.info(
  `Secret bundle check passed: scanned ${files.length} files in .next/static with 0 leaks.`
);
