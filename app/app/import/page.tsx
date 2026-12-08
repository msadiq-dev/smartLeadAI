import type { Metadata } from 'next';
import {
  CsvImportWizard,
  type RecentImportJob,
} from '@/components/app/import/CsvImportWizard';
import type { Json } from '@/lib/database.types';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import type { CsvRowError } from '@/lib/validation/import';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Import Leads',
};

function parseErrorReport(raw: Json | null): CsvRowError[] {
  if (!Array.isArray(raw)) return [];
  const parsed: CsvRowError[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.row === 'number' && typeof obj.reason === 'string') {
      parsed.push({
        row: obj.row,
        name: typeof obj.name === 'string' ? obj.name : '',
        email: typeof obj.email === 'string' ? obj.email : '',
        phone: typeof obj.phone === 'string' ? obj.phone : '',
        reason: obj.reason,
      });
    }
  }
  return parsed;
}

export default async function ImportLeadsPage() {
  const membership = await requireCurrentTenant();
  const supabase = await createClient();

  const { data: jobs } = await supabase
    .from('import_jobs')
    .select(
      'id, file_name, total_rows, imported, skipped, error_report, status, created_at'
    )
    .eq('tenant_id', membership.tenant.id)
    .order('created_at', { ascending: false })
    .limit(10);

  const recentJobs: RecentImportJob[] = (jobs ?? []).map((job) => ({
    id: job.id,
    file_name: job.file_name,
    total_rows: job.total_rows,
    imported: job.imported,
    skipped: job.skipped,
    status: job.status,
    created_at: job.created_at,
    errors: parseErrorReport(job.error_report),
  }));

  return (
    <section aria-labelledby="import-leads-heading" className="space-y-5">
      <div>
        <h1
          id="import-leads-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Import leads from CSV
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload a UTF-8 CSV file, map columns, preview validation, and import
          leads into {membership.tenant.name}.
        </p>
      </div>

      <CsvImportWizard
        recentJobs={recentJobs}
        timezone={membership.tenant.timezone}
      />
    </section>
  );
}
