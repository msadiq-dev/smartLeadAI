import type { Metadata } from 'next';
import { PlansEditor } from '@/components/admin/PlansEditor';
import { requireSuperAdmin } from '@/lib/admin/auth';
import { normalizePlanRow } from '@/lib/plans/normalize';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Plans Editor',
};

export default async function AdminPlansPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { data: plansData } = await admin.from('plans').select('*');
  const plans = (plansData ?? [])
    .map((row) => normalizePlanRow(row as unknown as Record<string, unknown>))
    .sort((a, b) => a.priceMinor - b.priceMinor || a.name.localeCompare(b.name));

  return (
    <section aria-labelledby="admin-plans-heading" className="space-y-6">
      <div>
        <h1
          id="admin-plans-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Plans Editor
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Update plan names, prices (minor units), monthly limits, and
          availability directly from the <code>plans</code> table.
        </p>
      </div>

      <PlansEditor plans={plans} />
    </section>
  );
}
