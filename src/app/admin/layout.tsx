import type { Metadata } from 'next';
import { AdminShell } from '@/components/admin/admin-shell';
import { requirePlatformAdminOrNotFound } from '@/lib/admin/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Platform Admin · SmartLead AI',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PlatformAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await requirePlatformAdminOrNotFound();

  return <AdminShell userEmail={session.email}>{children}</AdminShell>;
}
