import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicLeadForm } from '@/components/forms/PublicLeadForm';
import { lookupPublicFormBusinessName } from '@/lib/forms/public-form';
import { getMessages, isRtlLocale, normalizeLocale } from '@/lib/i18n';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const locale = normalizeLocale(sp.lang);
  const { meta } = getMessages(locale).leadForm;

  return {
    title: meta.title,
    description: meta.description,
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function PublicLeadFormPage({
  params,
  searchParams,
}: {
  params: Promise<{ formId: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const [{ formId }, sp] = await Promise.all([params, searchParams]);
  const locale = normalizeLocale(sp.lang);
  const rtl = isRtlLocale(locale);
  const formMessages = getMessages(locale).leadForm;
  const formInfo = await lookupPublicFormBusinessName(formId);

  const toggleHref =
    locale === 'ur'
      ? `/f/${encodeURIComponent(formId)}`
      : `/f/${encodeURIComponent(formId)}?lang=ur`;

  return (
    <main
      dir={rtl ? 'rtl' : 'ltr'}
      lang={locale}
      className="min-h-screen bg-slate-50 px-4 py-8 text-start text-slate-900 sm:px-6 sm:py-14"
    >
      <div className="mx-auto max-w-xl">
        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="mb-4 flex items-center justify-end">
            <Link
              href={toggleHref}
              lang={locale === 'ur' ? 'en' : 'ur'}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              {formMessages.header.switchToOtherLanguage}
            </Link>
          </div>

          {!formInfo ? (
            <div className="space-y-3 py-6 text-center">
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                {formMessages.unavailable.title}
              </h1>
              <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600">
                {formMessages.unavailable.description}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <header className="space-y-1.5 border-b border-slate-200 pb-5 text-start">
                <p className="text-xs font-medium text-slate-500">
                  {formMessages.header.eyebrow}
                </p>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
                  {formInfo.businessName}
                </h1>
                <p className="text-sm leading-relaxed text-slate-600">
                  {formMessages.header.subtitle}
                </p>
              </header>

              <PublicLeadForm
                formId={formId}
                businessName={formInfo.businessName}
                locale={locale}
              />
            </div>
          )}
        </div>

        <footer className="mt-5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
          <span>
            {formMessages.footer.poweredByPrefix}{' '}
            <span dir="ltr" className="inline-block font-medium text-slate-700">
              {formMessages.footer.brandName}
            </span>
          </span>
          <Link
            href="/privacy"
            className="underline underline-offset-2 hover:text-slate-700"
          >
            {formMessages.fields.privacyLinkLabel}
          </Link>
        </footer>
      </div>
    </main>
  );
}
