import type { Metadata } from 'next';
import Link from 'next/link';
import { requireSuperAdmin } from '@/lib/admin/auth';
import { formatInTenantTimezone } from '@/lib/leads/constants';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Audit Log',
};

export default async function AdminAuditPage() {
  await requireSuperAdmin();
  const admin = createAdminClient();

  const { data: logsData } = await admin
    .from('audit_logs')
    .select('id, tenant_id, actor_user_id, action, details, created_at')
    .order('created_at', { ascending: false })
    .limit(100);

  const logs = logsData ?? [];

  const tenantIds = Array.from(
    new Set(
      logs
        .map((l) => l.tenant_id)
        .filter((id): id is string => typeof id === 'string')
    )
  );
  const actorIds = Array.from(
    new Set(
      logs
        .map((l) => l.actor_user_id)
        .filter((id): id is string => typeof id === 'string')
    )
  );

  const [tenantsRes, profilesRes] = await Promise.all([
    tenantIds.length > 0
      ? admin.from('tenants').select('id, name').in('id', tenantIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    actorIds.length > 0
      ? admin
          .from('profiles')
          .select('id, display_name')
          .in('id', actorIds)
      : Promise.resolve({
          data: [] as Array<{ id: string; display_name: string | null }>,
        }),
  ]);

  const tenantNameMap = new Map(
    (tenantsRes.data ?? []).map((t) => [t.id, t.name] as const)
  );
  const actorNameMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p.display_name || p.id] as const)
  );

  return (
    <section aria-labelledby="admin-audit-heading" className="space-y-6">
      <div>
        <h1
          id="admin-audit-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Audit Log
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Latest 100 recorded administrative and billing actions across the
          platform.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        {logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No audit log entries recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Workspace</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((entry) => {
                  const tenantName = entry.tenant_id
                    ? tenantNameMap.get(entry.tenant_id) ?? entry.tenant_id
                    : null;
                  const actorLabel = entry.actor_user_id
                    ? actorNameMap.get(entry.actor_user_id) ??
                      entry.actor_user_id
                    : 'System';

                  return (
                    <tr key={entry.id} className="align-top hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatInTenantTimezone(entry.created_at, 'Asia/Karachi')}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {entry.tenant_id ? (
                          <Link
                            href={`/admin/tenants/${entry.tenant_id}`}
                            className="text-xs font-medium text-emerald-700 hover:underline"
                          >
                            {tenantName}
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">Platform</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {actorLabel}
                      </td>
                      <td className="max-w-md px-4 py-3 font-mono text-xs text-slate-600 break-all">
                        {entry.details ? JSON.stringify(entry.details) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
