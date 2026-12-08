import Papa from 'papaparse';
import { z } from 'zod';
import { normalizePhoneToE164PK } from './intake';

export const CSV_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const CSV_MAX_ROWS = 1000;
export const CSV_BATCH_SIZE = 100;

export const CSV_TARGET_FIELDS = [
  'name',
  'email',
  'phone',
  'inquiry',
  'source_detail',
] as const;

export type CsvTargetField = (typeof CSV_TARGET_FIELDS)[number];
export type CsvColumnMapping = Record<CsvTargetField, string>;

export interface CsvRowError {
  row: number;
  name: string;
  email: string;
  phone: string;
  reason: string;
}

export interface NormalizedCsvLead {
  row: number;
  name: string;
  email: string | null;
  phone: string | null;
  inquiry: string | null;
  source_detail: string | null;
}

export const csvColumnMappingSchema = z.object({
  name: z.string().max(128).default(''),
  email: z.string().max(128).default(''),
  phone: z.string().max(128).default(''),
  inquiry: z.string().max(128).default(''),
  source_detail: z.string().max(128).default(''),
});

export const executeCsvImportSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  hasConsent: z.boolean(),
  mapping: csvColumnMappingSchema,
  rows: z
    .array(z.record(z.string(), z.string()))
    .min(1, 'No CSV rows to import.')
    .max(CSV_MAX_ROWS, `CSV imports are limited to ${CSV_MAX_ROWS} rows.`),
});

// Prefix spreadsheet formula triggers (=, +, -, @, leading tab/CR, or whitespace before formula chars) with a single quote to prevent CSV/Excel injection.
export function guardFormulaInjection(value: string): string {
  if (!value) return value;
  return /^[\t\r]|^\s*[=+\-@]/.test(value) ? `'${value}` : value;
}

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
}

const HEADER_CANDIDATES: Record<CsvTargetField, readonly string[]> = {
  name: ['name', 'fullname', 'clientname', 'leadname', 'contactname', 'customername', 'customer'],
  email: ['email', 'emailaddress', 'mail'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'whatsapp', 'whatsappnumber', 'contactnumber', 'tel', 'cell'],
  inquiry: ['inquiry', 'enquiry', 'message', 'notes', 'note', 'details', 'requirement', 'query', 'comments'],
  source_detail: ['sourcedetail', 'source', 'campaign', 'channel', 'portal', 'adname'],
};

export function guessCsvColumnMapping(headers: string[]): CsvColumnMapping {
  const mapping: CsvColumnMapping = {
    name: '',
    email: '',
    phone: '',
    inquiry: '',
    source_detail: '',
  };

  const usedHeaders = new Set<string>();
  const normalizedHeaders = headers.map((header) => ({
    raw: header,
    norm: normalizeHeaderKey(header),
  }));

  for (const field of CSV_TARGET_FIELDS) {
    const candidates = HEADER_CANDIDATES[field];
    const exact = normalizedHeaders.find(
      (item) => !usedHeaders.has(item.raw) && candidates.includes(item.norm)
    );
    if (exact) {
      mapping[field] = exact.raw;
      usedHeaders.add(exact.raw);
      continue;
    }

    const partial = normalizedHeaders.find(
      (item) =>
        !usedHeaders.has(item.raw) &&
        candidates.some((cand) => item.norm.includes(cand))
    );
    if (partial) {
      mapping[field] = partial.raw;
      usedHeaders.add(partial.raw);
    }
  }

  return mapping;
}

const emailCheckSchema = z.string().email();

export type CsvRowValidationResult =
  | { ok: true; lead: NormalizedCsvLead }
  | { ok: false; error: CsvRowError };

export function validateAndNormalizeCsvRow(
  row: Record<string, string>,
  rowNumber: number,
  mapping: CsvColumnMapping
): CsvRowValidationResult {
  const rawName = (mapping.name ? row[mapping.name] ?? '' : '').trim();
  const rawEmail = (mapping.email ? row[mapping.email] ?? '' : '').trim();
  const rawPhone = (mapping.phone ? row[mapping.phone] ?? '' : '').trim();
  const rawInquiry = (mapping.inquiry ? row[mapping.inquiry] ?? '' : '').trim();
  const rawSourceDetail = (
    mapping.source_detail ? row[mapping.source_detail] ?? '' : ''
  ).trim();

  const reasons: string[] = [];

  if (!rawName) {
    reasons.push('Name is required.');
  } else if (rawName.length > 200) {
    reasons.push('Name exceeds 200 characters.');
  }

  if (!rawEmail && !rawPhone) {
    reasons.push('Email or phone is required.');
  }

  if (rawEmail) {
    if (rawEmail.length > 254 || !emailCheckSchema.safeParse(rawEmail).success) {
      reasons.push('Invalid email address.');
    }
  }

  let normalizedPhone: string | null = null;
  if (rawPhone) {
    if (rawPhone.length > 40) {
      reasons.push('Phone number is too long.');
    } else {
      const phoneResult = normalizePhoneToE164PK(rawPhone);
      if (!phoneResult.ok) {
        reasons.push('Invalid phone number.');
      } else {
        normalizedPhone = phoneResult.phone;
      }
    }
  }

  if (rawInquiry.length > 5000) {
    reasons.push('Inquiry exceeds 5,000 characters.');
  }

  if (rawSourceDetail.length > 200) {
    reasons.push('Source detail exceeds 200 characters.');
  }

  if (reasons.length > 0) {
    return {
      ok: false,
      error: {
        row: rowNumber,
        name: rawName,
        email: rawEmail,
        phone: rawPhone,
        reason: reasons.join(' '),
      },
    };
  }

  return {
    ok: true,
    lead: {
      row: rowNumber,
      name: guardFormulaInjection(rawName),
      email: rawEmail ? guardFormulaInjection(rawEmail) : null,
      // Validated E.164 numbers start with '+' and must not be prefixed with a quote.
      phone: normalizedPhone,
      inquiry: rawInquiry ? guardFormulaInjection(rawInquiry) : null,
      source_detail: rawSourceDetail
        ? guardFormulaInjection(rawSourceDetail)
        : null,
    },
  };
}

export function buildSkippedErrorsCsv(errors: CsvRowError[]): string {
  const safeRows = errors.map((item) => ({
    row: item.row,
    name: guardFormulaInjection(item.name),
    email: guardFormulaInjection(item.email),
    phone: guardFormulaInjection(item.phone),
    reason: guardFormulaInjection(item.reason),
  }));

  return Papa.unparse(safeRows, {
    columns: ['row', 'name', 'email', 'phone', 'reason'],
  });
}
