'use server';

import Papa from 'papaparse';
import { requireCurrentTenant } from '@/lib/tenant';
import {
  CSV_MAX_BYTES,
  CSV_MAX_ROWS,
  guessCsvColumnMapping,
  type CsvColumnMapping,
} from '@/lib/validation/import';

export interface ParseCsvUploadResult {
  ok: boolean;
  message?: string;
  fileName?: string;
  headers?: string[];
  rows?: Record<string, string>[];
  suggestedMapping?: CsvColumnMapping;
}

const ALLOWED_CSV_MIME_TYPES = new Set([
  '',
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
]);

function hasUtf16Bom(bytes: Uint8Array): boolean {
  if (bytes.length < 2) return false;
  return (
    (bytes[0] === 0xff && bytes[1] === 0xfe) ||
    (bytes[0] === 0xfe && bytes[1] === 0xff)
  );
}

export async function parseCsvUploadAction(
  formData: FormData
): Promise<ParseCsvUploadResult> {
  await requireCurrentTenant();

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return { ok: false, message: 'Please select a CSV file to upload.' };
  }

  const fileName = file.name.trim().slice(0, 255);
  if (!fileName.toLowerCase().endsWith('.csv')) {
    return {
      ok: false,
      message: 'Only .csv files are supported.',
    };
  }

  const normalizedMime = file.type.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!ALLOWED_CSV_MIME_TYPES.has(normalizedMime)) {
    return {
      ok: false,
      message: 'Unsupported file type. Please upload a UTF-8 CSV file.',
    };
  }

  if (file.size === 0) {
    return { ok: false, message: 'The uploaded CSV file is empty.' };
  }

  if (file.size > CSV_MAX_BYTES) {
    return {
      ok: false,
      message: 'CSV file must be 2 MB or smaller.',
    };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (hasUtf16Bom(bytes)) {
    return {
      ok: false,
      message: 'File must be UTF-8 encoded (UTF-16 files are not supported).',
    };
  }

  let csvText: string;
  try {
    csvText = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return {
      ok: false,
      message: 'File is not valid UTF-8 text. Please export your CSV as UTF-8.',
    };
  }

  if (csvText.includes('\u0000')) {
    return {
      ok: false,
      message: 'File contains invalid binary bytes and cannot be parsed as CSV.',
    };
  }

  // Strip optional UTF-8 BOM before parsing headers.
  if (csvText.charCodeAt(0) === 0xfeff) {
    csvText = csvText.slice(1);
  }

  const parsed = Papa.parse<Record<string, unknown>>(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (header) => header.trim(),
  });

  const headers = Array.from(
    new Set((parsed.meta.fields ?? []).map((h) => h.trim()).filter(Boolean))
  );

  if (headers.length === 0) {
    return {
      ok: false,
      message: 'Could not find any column headers in the CSV file.',
    };
  }

  if (parsed.data.length === 0) {
    return {
      ok: false,
      message: 'The CSV file contains headers but no data rows.',
    };
  }

  if (parsed.data.length > CSV_MAX_ROWS) {
    return {
      ok: false,
      message: `CSV files are limited to ${CSV_MAX_ROWS} rows per import (this file has ${parsed.data.length}).`,
    };
  }

  const normalizedRows: Record<string, string>[] = parsed.data.map((rawRow) => {
    const cleanRow: Record<string, string> = {};
    for (const header of headers) {
      const val = rawRow[header];
      cleanRow[header] =
        val === null || val === undefined ? '' : String(val).trim();
    }
    return cleanRow;
  });

  return {
    ok: true,
    fileName,
    headers,
    rows: normalizedRows,
    suggestedMapping: guessCsvColumnMapping(headers),
  };
}
