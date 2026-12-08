'use client';

import { useMemo, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { parseCsvUploadAction } from '@/app/app/import/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { formatInTenantTimezone } from '@/lib/leads/constants';
import {
  buildSkippedErrorsCsv,
  CSV_MAX_BYTES,
  CSV_TARGET_FIELDS,
  validateAndNormalizeCsvRow,
  type CsvColumnMapping,
  type CsvRowError,
  type CsvTargetField,
} from '@/lib/validation/import';

export interface RecentImportJob {
  id: string;
  file_name: string;
  total_rows: number;
  imported: number;
  skipped: number;
  status: string;
  created_at: string;
  errors: CsvRowError[];
}

interface CsvImportWizardProps {
  recentJobs: RecentImportJob[];
  timezone: string;
}

type WizardStage = 'upload' | 'map' | 'preview' | 'import' | 'done';

const TARGET_FIELD_META: Record<
  CsvTargetField,
  { label: string; required?: boolean; helper: string }
> = {
  name: {
    label: 'Full name',
    required: true,
    helper: 'Required for every row',
  },
  email: {
    label: 'Email address',
    helper: 'Email or phone is required',
  },
  phone: {
    label: 'Phone number',
    helper: 'Normalized to +92 format',
  },
  inquiry: {
    label: 'Inquiry message',
    helper: 'Optional prospect inquiry text',
  },
  source_detail: {
    label: 'Source detail',
    helper: 'Optional campaign or sheet label',
  },
};

interface ImportResultSummary {
  jobId: string | null;
  fileName: string;
  totalRows: number;
  imported: number;
  skipped: number;
  quotaExceeded?: boolean;
  errors: CsvRowError[];
}

function triggerErrorCsvDownload(fileName: string, errors: CsvRowError[]) {
  const csvContent = buildSkippedErrorsCsv(errors);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const baseName = fileName.replace(/\.csv$/i, '') || 'import';
  anchor.href = url;
  anchor.download = `${baseName}-errors.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function CsvImportWizard({
  recentJobs,
  timezone,
}: CsvImportWizardProps) {
  const router = useRouter();
  const { showToast } = useToast();

  const [stage, setStage] = useState<WizardStage>('upload');
  const [uploading, setUploading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    name: '',
    email: '',
    phone: '',
    inquiry: '',
    source_detail: '',
  });
  const [hasConsent, setHasConsent] = useState(false);
  const [resultSummary, setResultSummary] =
    useState<ImportResultSummary | null>(null);

  const validationPreview = useMemo(() => {
    if (rows.length === 0) {
      return {
        validCount: 0,
        errorCount: 0,
        previewRows: [] as Array<{
          rowNumber: number;
          name: string;
          email: string;
          phone: string;
          sourceDetail: string;
          error: string | null;
        }>,
      };
    }

    let validCount = 0;
    let errorCount = 0;
    const previewRows: Array<{
      rowNumber: number;
      name: string;
      email: string;
      phone: string;
      sourceDetail: string;
      error: string | null;
    }> = [];

    for (let i = 0; i < rows.length; i += 1) {
      const checked = validateAndNormalizeCsvRow(rows[i], i + 1, mapping);
      if (checked.ok) {
        validCount += 1;
        if (i < 20) {
          previewRows.push({
            rowNumber: i + 1,
            name: checked.lead.name,
            email: checked.lead.email ?? '—',
            phone: checked.lead.phone ?? '—',
            sourceDetail: checked.lead.source_detail ?? '—',
            error: null,
          });
        }
      } else {
        errorCount += 1;
        if (i < 20) {
          previewRows.push({
            rowNumber: i + 1,
            name: checked.error.name || '—',
            email: checked.error.email || '—',
            phone: checked.error.phone || '—',
            sourceDetail:
              (mapping.source_detail ? rows[i][mapping.source_detail] : '') ||
              '—',
            error: checked.error.reason,
          });
        }
      }
    }

    return { validCount, errorCount, previewRows };
  }, [rows, mapping]);

  function resetWizard() {
    setStage('upload');
    setFileName('');
    setHeaders([]);
    setRows([]);
    setMapping({
      name: '',
      email: '',
      phone: '',
      inquiry: '',
      source_detail: '',
    });
    setHasConsent(false);
    setResultSummary(null);
    setErrorMessage(null);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setErrorMessage(null);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setErrorMessage('Only .csv files are supported.');
      event.target.value = '';
      return;
    }

    if (file.size > CSV_MAX_BYTES) {
      setErrorMessage('CSV file must be 2 MB or smaller.');
      event.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const parsed = await parseCsvUploadAction(formData);

      if (!parsed.ok || !parsed.headers || !parsed.rows || !parsed.suggestedMapping) {
        setErrorMessage(parsed.message ?? 'Could not read CSV file.');
        event.target.value = '';
        return;
      }

      setFileName(parsed.fileName ?? file.name);
      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setMapping(parsed.suggestedMapping);
      setHasConsent(false);
      setResultSummary(null);
      setStage('map');
    } catch {
      setErrorMessage('Failed to parse CSV file. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  function handleContinueToPreview() {
    setErrorMessage(null);
    if (!mapping.name) {
      setErrorMessage('Please map a CSV column to Full name.');
      return;
    }
    if (!mapping.email && !mapping.phone) {
      setErrorMessage('Please map at least an Email or Phone column.');
      return;
    }
    setStage('preview');
  }

  async function handleRunImport() {
    if (importing) return;
    setErrorMessage(null);
    setImporting(true);

    try {
      const response = await fetch('/api/leads/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName,
          hasConsent,
          mapping,
          rows,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        summary?: ImportResultSummary;
      };

      if (!response.ok || !payload.ok || !payload.summary) {
        const msg = payload.error ?? 'Import failed. Please try again.';
        setErrorMessage(msg);
        showToast(msg, 'error');
        return;
      }

      setResultSummary(payload.summary);
      setStage('done');
      showToast(
        `Imported ${payload.summary.imported} of ${payload.summary.totalRows} rows.`,
        payload.summary.imported > 0 ? 'success' : 'error'
      );
      router.refresh();
    } catch {
      const msg = 'Network error while importing leads.';
      setErrorMessage(msg);
      showToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  }

  const activeStepNumber =
    stage === 'map' ? 1 : stage === 'preview' ? 2 : stage === 'import' || stage === 'done' ? 3 : 0;

  return (
    <div className="space-y-6">
      {/* Main import card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        {stage !== 'upload' && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {[
                { num: 1, label: '1. Map columns' },
                { num: 2, label: '2. Preview rows' },
                { num: 3, label: '3. Import' },
              ].map((step) => (
                <span
                  key={step.num}
                  className={clsx(
                    'whitespace-nowrap',
                    activeStepNumber === step.num
                      ? 'font-semibold text-emerald-700'
                      : activeStepNumber > step.num
                        ? 'font-medium text-slate-900'
                        : 'text-slate-400'
                  )}
                >
                  {step.label}
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={resetWizard}
              disabled={importing}
              className="text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900"
            >
              Choose different file
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {stage === 'upload' && (
          <div className="space-y-4">
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center">
              <FileSpreadsheet
                className="h-9 w-9 text-slate-400"
                aria-hidden="true"
              />
              <h2 className="mt-3 text-base font-semibold text-slate-900">
                Upload a UTF-8 CSV file
              </h2>
              <p className="mt-1 max-w-md text-sm text-slate-600">
                Maximum 2 MB and up to 1,000 rows per import. Duplicate email or
                phone numbers are flagged automatically after import.
              </p>

              <label className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-within:ring-2 focus-within:ring-emerald-600 focus-within:ring-offset-2">
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{uploading ? 'Parsing CSV...' : 'Select CSV file'}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  disabled={uploading}
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        )}

        {stage === 'map' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Map CSV columns
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                File: <span className="font-medium text-slate-900">{fileName}</span>{' '}
                · <span className="tabular-nums">{rows.length}</span> data rows detected
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {CSV_TARGET_FIELDS.map((field) => {
                const meta = TARGET_FIELD_META[field];
                return (
                  <div key={field}>
                    <div className="flex items-baseline justify-between gap-2">
                      <label
                        htmlFor={`map-${field}`}
                        className="block text-sm font-medium text-slate-800"
                      >
                        {meta.label}
                        {meta.required && (
                          <span className="text-red-600"> *</span>
                        )}
                      </label>
                      <span className="text-xs text-slate-500">
                        {meta.helper}
                      </span>
                    </div>
                    <select
                      id={`map-${field}`}
                      value={mapping[field]}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [field]: e.target.value,
                        }))
                      }
                      className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    >
                      <option value="">-- Skip this field --</option>
                      {headers.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={handleContinueToPreview}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                Preview first 20 rows
              </button>
            </div>
          </div>
        )}

        {stage === 'preview' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Preview and row validation
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Showing first 20 of{' '}
                  <span className="tabular-nums">{rows.length}</span> rows
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-sm tabular-nums">
                <span className="font-medium text-emerald-700">
                  {validationPreview.validCount} valid
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span
                  className={clsx(
                    'font-medium',
                    validationPreview.errorCount > 0
                      ? 'text-red-700'
                      : 'text-slate-600'
                  )}
                >
                  {validationPreview.errorCount} with errors
                </span>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <th className="px-3 py-2.5">Row</th>
                    <th className="px-3 py-2.5">Name</th>
                    <th className="px-3 py-2.5">Email</th>
                    <th className="px-3 py-2.5">Phone</th>
                    <th className="px-3 py-2.5">Source detail</th>
                    <th className="px-3 py-2.5">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {validationPreview.previewRows.map((row) => (
                    <tr
                      key={row.rowNumber}
                      className={row.error ? 'bg-red-50/40' : undefined}
                    >
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-500 tabular-nums">
                        {row.rowNumber}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">
                        {row.name}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{row.email}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                        {row.phone}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {row.sourceDetail}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {row.error ? (
                          <span className="font-medium text-red-700">
                            {row.error}
                          </span>
                        ) : (
                          <span className="font-medium text-emerald-700">
                            Ready
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setStage('map')}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Back to mapping
              </button>
              <button
                type="button"
                onClick={() => setStage('import')}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                Continue to import
              </button>
            </div>
          </div>
        )}

        {stage === 'import' && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Confirm and import leads
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                <span className="font-medium text-slate-900 tabular-nums">
                  {validationPreview.validCount}
                </span>{' '}
                valid rows will be imported (subject to your{' '}
                <Link
                  href="/app/usage"
                  className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
                >
                  monthly plan quota
                </Link>
                ) and{' '}
                <span className="font-medium text-slate-900 tabular-nums">
                  {validationPreview.errorCount}
                </span>{' '}
                invalid rows will be skipped and listed in the error report.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <label
                htmlFor="import-consent-checkbox"
                className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm text-slate-800"
              >
                <input
                  id="import-consent-checkbox"
                  type="checkbox"
                  checked={hasConsent}
                  onChange={(e) => setHasConsent(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span>
                  <span className="font-medium">
                    I have consent for these contacts
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    When checked, leads are saved with consent basis{' '}
                    <code>imported_with_consent</code>. Otherwise they are saved
                    as <code>imported_unverified</code>.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={importing}
                onClick={() => setStage('preview')}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Back to preview
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={handleRunImport}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {importing ? 'Importing leads...' : 'Import leads'}
              </button>
            </div>
          </div>
        )}

        {stage === 'done' && resultSummary && (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Import finished for {resultSummary.fileName}
                </h2>
                <p className="mt-1 text-sm text-slate-600 tabular-nums">
                  {resultSummary.imported} imported · {resultSummary.skipped}{' '}
                  skipped · {resultSummary.totalRows} total rows
                </p>
              </div>
            </div>

            {resultSummary.quotaExceeded && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                <span>
                  Some rows were skipped because your workspace reached its
                  monthly lead quota.
                </span>
                <Link
                  href="/app/usage"
                  className="text-xs font-semibold text-amber-950 underline underline-offset-2 whitespace-nowrap"
                >
                  View Usage &amp; Plan
                </Link>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/app/leads"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                View leads
              </Link>
              {resultSummary.errors.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    triggerErrorCsvDownload(
                      resultSummary.fileName,
                      resultSummary.errors
                    )
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download error CSV</span>
                </button>
              )}
              <button
                type="button"
                onClick={resetWizard}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Import another CSV
              </button>
            </div>

            {resultSummary.errors.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Skipped rows ({resultSummary.errors.length})
                </h3>
                <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Email</th>
                        <th className="px-3 py-2">Phone</th>
                        <th className="px-3 py-2">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {resultSummary.errors.map((err) => (
                        <tr key={`${err.row}-${err.reason}`}>
                          <td className="px-3 py-2 font-mono text-xs text-slate-500 tabular-nums">
                            {err.row}
                          </td>
                          <td className="px-3 py-2 text-slate-900">
                            {err.name || '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {err.email || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs text-slate-600 tabular-nums">
                            {err.phone || '—'}
                          </td>
                          <td className="px-3 py-2 text-xs font-medium text-red-700">
                            {err.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recent import history */}
      {recentJobs.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">
            Recent imports
          </h2>
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-3 py-2.5">File</th>
                  <th className="px-3 py-2.5 text-right">Total</th>
                  <th className="px-3 py-2.5 text-right">Imported</th>
                  <th className="px-3 py-2.5 text-right">Skipped</th>
                  <th className="px-3 py-2.5">When</th>
                  <th className="px-3 py-2.5 text-right">Error CSV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {recentJobs.map((job) => (
                  <tr key={job.id}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {job.file_name}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                      {job.total_rows}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-emerald-700">
                      {job.imported}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                      {job.skipped}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatInTenantTimezone(job.created_at, timezone)}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {job.errors.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            triggerErrorCsvDownload(job.file_name, job.errors)
                          }
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Download</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">None</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
