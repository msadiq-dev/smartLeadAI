import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { DynamicLocaleHtmlDocument } from '@/components/RootHtmlFormDynamic';
import { normalizeLocale } from '@/lib/i18n';
import { baseRootMetadata, baseRootViewport } from '@/lib/seo/root-metadata';

export const metadata = baseRootMetadata;
export const viewport = baseRootViewport;

export default async function UnsubscribeLayout({
  children,
}: {
  children: ReactNode;
}) {
  const headerStore = await headers();
  const locale = normalizeLocale(headerStore.get('x-smartlead-lang'));

  return (
    <DynamicLocaleHtmlDocument locale={locale}>
      {children}
    </DynamicLocaleHtmlDocument>
  );
}
