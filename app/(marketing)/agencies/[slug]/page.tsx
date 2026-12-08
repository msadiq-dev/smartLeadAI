import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Globe, MapPin, Phone } from 'lucide-react';
import { getPublishedAgencyBySlug } from '@/lib/agencies/public-profile';
import {
  breadcrumbJsonLd,
  JsonLd,
  localBusinessJsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { formatTelHref } from '@/lib/validation/public-profile';

export const revalidate = 3600;

interface AgencyProfilePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: AgencyProfilePageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublishedAgencyBySlug(slug);

  if (!data || !data.profile.published) {
    return buildMetadata({
      title: 'Agency Not Found | SmartLead AI',
      description: 'Requested agency profile could not be found.',
      path: `/agencies/${encodeURIComponent(slug)}`,
      noindex: true,
    });
  }

  const { profile } = data;
  const title = profile.city
    ? `${profile.agencyName} - Real estate in ${profile.city}`
    : `${profile.agencyName} - Real estate`;
  const description =
    profile.headline ||
    (profile.description ? profile.description.slice(0, 155) : '') ||
    `${profile.agencyName} real estate advisory profile.`;

  return buildMetadata({
    title,
    description,
    path: `/agencies/${encodeURIComponent(profile.slug)}`,
    noindex: !profile.published,
  });
}

export default async function AgencyProfilePage({
  params,
}: AgencyProfilePageProps) {
  const { slug } = await params;
  const data = await getPublishedAgencyBySlug(slug);

  if (!data || !data.profile.published) {
    notFound();
  }

  const { profile, publicFormId } = data;
  const telHref = formatTelHref(profile.publicPhone);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <JsonLd
        data={[
          localBusinessJsonLd({
            name: profile.agencyName,
            slug: profile.slug,
            description: profile.description || profile.headline,
            city: profile.city,
            areasServed: profile.areasServed,
            phone: profile.publicPhone,
            websiteUrl: profile.websiteUrl,
          }),
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Agencies', path: '/agencies' },
            {
              name: profile.agencyName,
              path: `/agencies/${profile.slug}`,
            },
          ]),
        ]}
      />

      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-[#575651]">
        <Link href="/" className="hover:text-[#C4552D] hover:underline">
          Home
        </Link>{' '}
        <span aria-hidden="true">/</span>{' '}
        <Link
          href="/agencies"
          className="hover:text-[#C4552D] hover:underline"
        >
          Agencies
        </Link>{' '}
        <span aria-hidden="true">/</span>{' '}
        <span className="text-[#1C1C1A]">{profile.agencyName}</span>
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Agency Public Information (plain text only, no tenant_id or staff email) */}
        <article className="space-y-6 rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-8 lg:col-span-6">
          <header className="space-y-3 border-b border-[#1C1C1A]/12 pb-6">
            {profile.city && (
              <p className="flex items-center gap-1.5 text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                <span>{profile.city}</span>
              </p>
            )}

            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance">
              {profile.agencyName}
            </h1>

            {profile.headline && (
              <p className="text-base font-medium leading-relaxed text-[#4A4945]">
                {profile.headline}
              </p>
            )}
          </header>

          {profile.description && (
            <section className="space-y-2">
              <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
                About the agency
              </h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-[#4A4945]">
                {profile.description}
              </p>
            </section>
          )}

          {profile.areasServed.length > 0 && (
            <section className="space-y-2 border-t border-[#1C1C1A]/10 pt-5">
              <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
                Areas served
              </h2>
              <p className="text-sm leading-relaxed text-[#4A4945]">
                {profile.areasServed.join(' · ')}
              </p>
            </section>
          )}

          {(telHref || profile.websiteUrl) && (
            <section className="space-y-3 border-t border-[#1C1C1A]/10 pt-5">
              <h2 className="font-display text-base font-semibold text-[#1C1C1A]">
                Direct contact
              </h2>
              <div className="flex flex-wrap gap-3">
                {telHref && profile.publicPhone && (
                  <a
                    href={telHref}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
                  >
                    <Phone
                      className="h-4 w-4 text-[#C4552D]"
                      aria-hidden="true"
                    />
                    <span>{profile.publicPhone}</span>
                  </a>
                )}

                {profile.websiteUrl && (
                  <a
                    href={profile.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
                  >
                    <Globe
                      className="h-4 w-4 text-[#C4552D]"
                      aria-hidden="true"
                    />
                    <span>Visit agency website</span>
                  </a>
                )}
              </div>
            </section>
          )}
        </article>

        {/* Embedded Public Lead Form */}
        <section
          aria-labelledby="agency-inquiry-heading"
          className="space-y-4 rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-8 lg:col-span-6"
        >
          <div>
            <h2
              id="agency-inquiry-heading"
              className="font-display text-xl font-semibold text-[#1C1C1A]"
            >
              Send a property inquiry
            </h2>
            <p className="mt-1 text-sm text-[#4A4945]">
              Your inquiry goes directly to {profile.agencyName}.
            </p>
          </div>

          {publicFormId ? (
            <div className="space-y-3">
              <iframe
                src={`/f/${encodeURIComponent(publicFormId)}`}
                title={`Property inquiry form for ${profile.agencyName}`}
                className="min-h-[760px] w-full rounded-lg border border-[#1C1C1A]/15 bg-[#FAF7F2]"
                loading="lazy"
              />
              <p className="text-xs text-[#575651]">
                Having trouble viewing the embedded form?{' '}
                <Link
                  href={`/f/${encodeURIComponent(publicFormId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
                >
                  Open inquiry form directly
                </Link>
                .
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-[#1C1C1A]/15 bg-[#FAF7F2] p-5 text-sm text-[#4A4945]">
              Online form inquiries are not enabled for this profile yet.
              {telHref ? ' Please use the direct phone link.' : ''}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
