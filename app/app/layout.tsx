import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/AppShell';
import { EnHtmlDocument } from '@/components/RootHtmlEn';
import { baseRootMetadata, baseRootViewport } from '@/lib/seo/root-metadata';
import { createClient } from '@/lib/supabase/server';
import { getCurrentTenant } from '@/lib/tenant';

export const dynamic = 'force-dynamic';
export const viewport = baseRootViewport;

// Enforce noindex, nofollow across the entire /app segment.
export const metadata: Metadata = {
  ...baseRootMetadata,
  title: {
    template: '%s | SmartLead AI',
    default: 'Workspace',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const membership = await getCurrentTenant();

  // Onboarding and pre-workspace routes render without the workspace sidebar shell.
  if (!membership) {
    return <EnHtmlDocument>{children}</EnHtmlDocument>;
  }

  return (
    <EnHtmlDocument>
      <AppShell membership={membership}>{children}</AppShell>
    </EnHtmlDocument>
  );
}
