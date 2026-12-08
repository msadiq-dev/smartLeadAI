import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { EnHtmlDocument } from '@/components/RootHtmlEn';
import { requireSuperAdmin } from '@/lib/admin/auth';
import { baseRootMetadata, baseRootViewport } from '@/lib/seo/root-metadata';

export const dynamic = 'force-dynamic';
export const viewport = baseRootViewport;

export const metadata: Metadata = {
  ...baseRootMetadata,
  title: {
    template: '%s | Super Admin',
    default: 'Super Admin',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Returns 404 immediately for unauthenticated users or non-super-admins.
  const adminIdentity = await requireSuperAdmin();
  const displayName =
    adminIdentity.displayName?.trim() || adminIdentity.email || 'Super Admin';

  return (
    <EnHtmlDocument>
      <AdminShell adminDisplayName={displayName}>{children}</AdminShell>
    </EnHtmlDocument>
  );
}
