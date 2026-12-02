import { requirePlatformAdminOrNotFound } from '@/lib/admin/auth';
import { listAdminPlans } from '@/lib/admin/queries';
import { PlansManager } from '@/components/admin/plans-manager';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminPlansPage() {
  await requirePlatformAdminOrNotFound();
  const plans = await listAdminPlans();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Plans &amp; quotas</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create or edit subscription plans, currency pricing, monthly quota limits, active flags, and display sort order.
        </p>
      </div>

      <PlansManager plans={plans} />
    </div>
  );
}
