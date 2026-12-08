import type { Metadata } from 'next';
import { UnsubscribeForm } from '@/components/email/UnsubscribeForm';
import { getMessages, isRtlLocale, normalizeLocale } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const params = await searchParams;
  const locale = normalizeLocale(params.lang);
  const { meta } = getMessages(locale).unsubscribe;

  return {
    title: meta.title,
    description: meta.description,
    robots: {
      index: false,
      follow: false,
    },
  };
}

interface UnsubscribePageProps {
  searchParams: Promise<{ t?: string; lang?: string }>;
}

export default async function UnsubscribePage({
  searchParams,
}: UnsubscribePageProps) {
  const params = await searchParams;
  const token = typeof params.t === 'string' ? params.t.trim() : '';
  const locale = normalizeLocale(params.lang);
  const rtl = isRtlLocale(locale);
  const { heading } = getMessages(locale).unsubscribe;

  return (
    <main
      dir={rtl ? 'rtl' : 'ltr'}
      lang={locale}
      className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 text-start text-slate-900"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          {heading}
        </h1>
        <div className="mt-4">
          <UnsubscribeForm token={token} locale={locale} />
        </div>
      </div>
    </main>
  );
}
