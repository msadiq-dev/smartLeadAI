import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getMissingPublicEnvVars, isProductionRuntime, isPublicEnvConfigured } from '@/lib/env';
import { logServerEvent } from '@/lib/observability/logger';
import { getAuthenticatedUser } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ProtectedAppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  if (!isPublicEnvConfigured()) {
    if (isProductionRuntime()) {
      logServerEvent('error', 'env.setup.missing_in_production', {
        scope: 'app_layout',
        missingVars: getMissingPublicEnvVars(),
      });
    }
    redirect('/login');
  }

  const { user } = await getAuthenticatedUser();
  if (!user) {
    redirect('/login');
  }

  return <>{children}</>;
}
