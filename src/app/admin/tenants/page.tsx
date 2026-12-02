import { requirePlatformAdminOrNotFound } from '@/lib/admin/auth';
import { listAdminTenants } from '@/lib/admin/queries';
import { TenantsManager } from '@/components/admin/tenants-manager';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminTenantsPage() {
  await requirePlatformAdminOrNotFound();
  const tenants = await listAdminTenants();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Workspaces</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review registered workspaces and suspend or reactivate tenant status with full audit logging.
        </p>
      </div>

      <TenantsManager tenants={tenants} />
    </div>
  );
}
