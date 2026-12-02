import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const EXAMPLE_FILES = ['.env.example', '.env.local.example'];

const ALLOWED_DUMMY_SUPABASE_HOSTS = new Set([
  'your-project-ref.supabase.co',
  'example.supabase.co',
  'demo.supabase.co',
]);

const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.aistudio', 'dist', 'coverage']);

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.md',
  '.sql',
  '.yml',
  '.yaml',
  '.toml',
  '.html',
  '.css',
  '.txt',
]);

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

function isPlaceholderToken(value) {
  const v = normalizeValue(value);
  if (!v) return true;
  if (/REPLACE_ME/i.test(v)) return true;
  if (/PASTE_YOUR_/i.test(v)) return true;
  if (/^your-[a-z0-9-]+$/i.test(v)) return true;
  if (/^https?:\/\/your-project-ref\.supabase\.co\/?$/i.test(v)) return true;
  if (/^https?:\/\/localhost:\d+\/?$/i.test(v)) return true;
  if (/^support@smartlead-pilot\.example$/i.test(v)) return true;
  return false;
}

function detectRealKeyReason(value) {
  const v = normalizeValue(value);
  if (!v || isPlaceholderToken(v)) return null;

  if (/^sb_secret_/i.test(v) || /sb_secret_[A-Za-z0-9_-]{4,}/.test(v)) {
    return 'contains Supabase secret key (sb_secret_*)';
  }
  if (/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(v)) {
    return 'contains real-length Supabase publishable key (sb_publishable_*)';
  }
  if (/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/.test(v)) {
    return 'contains JWT token (eyJ...)';
  }
  if (/^[0-9a-f]{32,}$/i.test(v) || /\b[0-9a-f]{32,}\b/i.test(v)) {
    return 'contains long hex secret string (32+ hex chars)';
  }
  if (/AIza[0-9A-Za-z_-]{10,}/.test(v)) {
    return 'contains Google/Gemini API key pattern (AIza...)';
  }
  if (/re_[A-Za-z0-9_-]{10,}/.test(v)) {
    return 'contains Resend API key pattern (re_...)';
  }
  if (/sk-[A-Za-z0-9_-]{10,}/.test(v)) {
    return 'contains secret API key pattern (sk-...)';
  }
  if (/sbp_[A-Za-z0-9_-]{10,}|ghp_[A-Za-z0-9_-]{10,}|xox[baprs]-[A-Za-z0-9_-]{10,}/.test(v)) {
    return 'contains provider access token';
  }

  const supabaseHosts = v.match(/[a-z0-9-]+\.supabase\.co/gi) ?? [];
  for (const host of supabaseHosts) {
    if (!ALLOWED_DUMMY_SUPABASE_HOSTS.has(host.toLowerCase())) {
      return `contains real Supabase project host (${host})`;
    }
  }

  return null;
}

function checkExampleFiles(rootDir) {
  const failures = [];

  for (const fileName of EXAMPLE_FILES) {
    const filePath = path.join(rootDir, fileName);
    if (!fs.existsSync(filePath)) {
      failures.push(`${fileName}: file is missing`);
      continue;
    }

    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    lines.forEach((rawLine, idx) => {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) return;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) return;

      const key = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim();

      if (fileName === '.env.example' && !key.startsWith('NEXT_PUBLIC_')) {
        failures.push(
          `${fileName}:${idx + 1} (${key}): .env.example must contain only NEXT_PUBLIC_ variables (server secrets belong in .env.local.example / .env.local)`
        );
      }
      if (fileName === '.env.local.example' && key.startsWith('NEXT_PUBLIC_')) {
        failures.push(
          `${fileName}:${idx + 1} (${key}): .env.local.example must contain only server-only secrets/config (public vars belong in .env.example)`
        );
      }

      // sb_secret_ must NEVER appear anywhere in .env.example or as any real-looking value in .env.local.example
      if (/sb_secret_/i.test(val)) {
        failures.push(
          `${fileName}:${idx + 1} (${key}): contains "sb_secret_" value — use a non-secret placeholder such as REPLACE_ME`
        );
        return;
      }

      const reason = detectRealKeyReason(val);
      if (reason) {
        failures.push(`${fileName}:${idx + 1} (${key}): ${reason}`);
      }
    });
  }

  return failures;
}

function listTrackedOrRepoFiles(rootDir) {
  try {
    const out = execFileSync('git', ['ls-files', '-z'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split('\0')
      .filter(Boolean)
      .map((rel) => rel.split(path.sep).join('/'));
  } catch {
    // Fallback when git metadata is unavailable in build sandboxes
    const collected = [];
    function walk(relDir) {
      const absDir = path.join(rootDir, relDir);
      if (!fs.existsSync(absDir)) return;
      for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name)) continue;
          walk(path.join(relDir, entry.name));
        } else if (entry.isFile()) {
          if (
            entry.name === '.env' ||
            entry.name === '.env.local' ||
            /^\.env\.(development|test|production)(\.local)?$/.test(entry.name)
          ) {
            continue;
          }
          collected.push(path.join(relDir, entry.name).split(path.sep).join('/'));
        }
      }
    }
    walk('');
    return collected;
  }
}

function isTextFileToWarnScan(relPath) {
  const base = path.basename(relPath);
  if (EXAMPLE_FILES.includes(relPath)) return false;
  if (relPath === 'scripts/check-env-files.mjs' || relPath === 'scripts/check-bundle-secrets.mjs') {
    return false;
  }
  if (relPath === 'tests/unit/env.test.ts') return false;
  const ext = path.extname(base).toLowerCase();
  return TEXT_EXTENSIONS.has(ext) || base.startsWith('.env');
}

function scanOtherTrackedFilesForWarnings(rootDir) {
  const warnings = [];
  const files = listTrackedOrRepoFiles(rootDir);

  const realKeyLinePatterns = [
    { label: 'sb_secret_ token', regex: /sb_secret_[A-Za-z0-9_-]{12,}/ },
    { label: 'sb_publishable_ token', regex: /sb_publishable_[A-Za-z0-9_-]{12,}/ },
    { label: 'JWT token', regex: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
    { label: 'long hex string', regex: /(?<![A-Za-z0-9_-])[0-9a-fA-F]{32,}(?![A-Za-z0-9_-])/ },
  ];

  for (const relPath of files) {
    if (!isTextFileToWarnScan(relPath)) continue;
    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) continue;

    const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/REPLACE_ME|PASTE_YOUR_|example_key_length_ok|sb_secret_\[/i.test(line)) return;
      for (const { label, regex } of realKeyLinePatterns) {
        if (regex.test(line)) {
          warnings.push(`${relPath}:${idx + 1}: potential ${label} detected`);
        }
      }
    });
  }

  return warnings;
}

const rootDir = process.cwd();
const failures = checkExampleFiles(rootDir);
const warnings = scanOtherTrackedFilesForWarnings(rootDir);

for (const warning of warnings) {
  console.warn(`WARNING (env check): ${warning}`);
}

if (failures.length > 0) {
  console.error('SECURITY FAILURE: Real key, secret, or misplaced variable in example env file:');
  for (const failure of failures) {
    console.error(` - ${failure}`);
  }
  process.exit(1);
}

console.info(
  `Env file check passed: ${EXAMPLE_FILES.join(' & ')} contain placeholders only (${warnings.length} warnings in other tracked files).`
);
