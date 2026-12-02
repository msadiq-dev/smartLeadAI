/**
 * CSV Formula Injection Neutralization
 *
 * WHERE & WHY NEUTRALIZATION HAPPENS:
 * 1. Never neutralize raw contact fields BEFORE parsing: Pakistani and international
 *    phone numbers start with `+` (e.g. `+923001234567`). Neutralizing `+` too early
 *    would break E.164 phone parsing and dedupe key generation. Instead, `email` and
 *    `phone` are parsed and strictly validated first (`normalizeLeadContacts`).
 * 2. Free-text fields (`name`, `inquiry`, `company`, `metadata`) are neutralized AFTER
 *    parsing/trimming and BEFORE saving to Postgres. Any value whose trimmed text
 *    or raw text starts with a spreadsheet formula trigger (`=`, `+`, `-`, `@`, `\t`, `\r`)
 *    is prefixed with a single quote (`'`) so downstream spreadsheet exports remain safe.
 * 3. Every cell in exported CSV files is passed through `neutralizeCsvExportCell` +
 *    RFC-4180 quoting.
 */

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;
const LEADING_WS_FORMULA_REGEX = /^[\s\u00A0]*[=+\-@\t\r]/;

export function neutralizeFormulaText(value: string, maxLength?: number): string {
  const trimmed = value.trim();
  if (!trimmed) return '';

  const needsPrefix =
    FORMULA_TRIGGER_REGEX.test(value) ||
    FORMULA_TRIGGER_REGEX.test(trimmed) ||
    LEADING_WS_FORMULA_REGEX.test(value);

  const safe = needsPrefix ? `'${trimmed}` : trimmed;
  if (maxLength && safe.length > maxLength) {
    return safe.slice(0, maxLength);
  }
  return safe;
}

export function sanitizeCsvFileName(rawName: string | null | undefined): string {
  const base = (rawName ?? 'import.csv')
    .split(/[/\\]/)
    .pop()
    ?.replace(/[\x00-\x1F\x7F]/g, '')
    .trim();

  if (!base) return 'import.csv';
  return neutralizeFormulaText(base, 120);
}

export function neutralizeCsvExportCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  const safe =
    FORMULA_TRIGGER_REGEX.test(str) || LEADING_WS_FORMULA_REGEX.test(str)
      ? `'${str}`
      : str;

  if (/[",\r\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializeErrorReportCsv(
  errors: ReadonlyArray<{ rowNumber: number; errorCode: string }>
): string {
  const lines = ['row_number,error_code'];
  for (const entry of errors) {
    lines.push(
      `${neutralizeCsvExportCell(entry.rowNumber)},${neutralizeCsvExportCell(entry.errorCode)}`
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}
