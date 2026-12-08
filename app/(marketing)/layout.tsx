import type { ReactNode } from 'react';
import { EnHtmlDocument } from '@/components/RootHtmlEn';
import { SiteFooter } from '@/components/marketing/SiteFooter';
import { SiteHeader } from '@/components/marketing/SiteHeader';
import { baseRootMetadata, baseRootViewport } from '@/lib/seo/root-metadata';

export const metadata = baseRootMetadata;
export const viewport = baseRootViewport;

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <EnHtmlDocument>
      <div className="flex min-h-screen flex-col bg-[#FAF7F2] text-[#1C1C1A]">
        <SiteHeader locale="en" />
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <SiteFooter locale="en" />
      </div>
    </EnHtmlDocument>
  );
}
