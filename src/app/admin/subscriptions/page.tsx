import { requirePlatformAdminOrNotFound } from '@/lib/admin/auth';
import { listAdminSubscriptions } from '@/lib/admin/queries';
import { SubscriptionsManager } from '@/components/admin/subscriptions-manager';

export const dynamic = 'force-dynamic';

export default async function PlatformAdminSubscriptionsPage() {
  await requirePlatformAdminOrNotFound();
  const data = await listAdminSubscriptions();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Subscriptions</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manually activate or update workspace subscriptions with billing period dates and payment reference tracking.
        </p>
      </div>

      <SubscriptionsManager
        subscriptions={data.subscriptions}
        tenants={data.tenants}
        plans={data.plans.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          active: p.active,
        }))}
        pendingManualRequests={data.pendingManualRequests}
      />
    </div>
  );
}
