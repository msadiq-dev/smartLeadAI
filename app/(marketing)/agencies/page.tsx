import Link from 'next/link';
import {
  listPublishedAgencies,
  type PublicAgencyProfile,
} from '@/lib/agencies/public-profile';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-dynamic';

const AGENCIES_PER_PAGE = 12;

export const metadata = buildMetadata({
  title: 'Real Estate Agency Directory | SmartLead AI',
  description:
    'Browse published real estate agencies across Lahore, Karachi, Islamabad, and other Pakistani cities and send verified property inquiries.',
  path: '/agencies',
});

interface AgenciesDirectoryPageProps {
  searchParams: Promise<{ city?: string; page?: string }>;
}

function buildDirectoryHref(city: string | null, page: number): string {
  const params = new URLSearchParams();
  if (city) {
    params.set('city', city);
  }
  if (page > 1) {
    params.set('page', String(page));
  }
  const qs = params.toString();
  return qs ? `/agencies?${qs}` : '/agencies';
}

export default async function AgenciesDirectoryPage({
  searchParams,
}: AgenciesDirectoryPageProps) {
  const params = await searchParams;
  const requestedCity =
    typeof params.city === 'string' ? params.city.trim() : '';
  const requestedPageRaw =
    typeof params.page === 'string' ? Number(params.page) : 1;

  const allAgencies = await listPublishedAgencies();

  const cityCounts = new Map<string, number>();
  for (const agency of allAgencies) {
    const cityLabel = agency.city || 'Other Cities';
    cityCounts.set(cityLabel, (cityCounts.get(cityLabel) ?? 0) + 1);
  }

  const cities = Array.from(cityCounts.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );

  const selectedCity =
    requestedCity &&
    cities.some(
      ([cityLabel]) => cityLabel.toLowerCase() === requestedCity.toLowerCase()
    )
      ? cities.find(
          ([cityLabel]) =>
            cityLabel.toLowerCase() === requestedCity.toLowerCase()
        )![0]
      : null;

  const filteredAgencies = selectedCity
    ? allAgencies.filter(
        (agency) => (agency.city || 'Other Cities') === selectedCity
      )
    : allAgencies;

  const totalPages = Math.max(
    1,
    Math.ceil(filteredAgencies.length / AGENCIES_PER_PAGE)
  );
  const currentPage =
    Number.isInteger(requestedPageRaw) && requestedPageRaw >= 1
      ? Math.min(requestedPageRaw, totalPages)
      : 1;

  const start = (currentPage - 1) * AGENCIES_PER_PAGE;
  const paginatedAgencies = filteredAgencies.slice(
    start,
    start + AGENCIES_PER_PAGE
  );

  // Group paginated agencies by city for clean directory presentation.
  const groupedByCity = new Map<string, PublicAgencyProfile[]>();
  for (const agency of paginatedAgencies) {
    const cityGroup = agency.city || 'Other Cities';
    const existing = groupedByCity.get(cityGroup) ?? [];
    existing.push(agency);
    groupedByCity.set(cityGroup, existing);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
          Agency Directory
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
          Published real estate agencies by city
        </h1>
        <p className="text-base leading-relaxed text-[#4A4945]">
          Connect directly with verified property offices in Pakistan. Every
          profile displays plain-text details published by the agency owner and
          a direct inquiry form.
        </p>

        {cities.length > 0 && (
          <nav
            aria-label="Filter agencies by city"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 text-sm text-[#4A4945]"
          >
            <Link
              href="/agencies"
              className={
                !selectedCity
                  ? 'rounded font-semibold text-[#C4552D] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]'
                  : 'rounded underline-offset-4 hover:text-[#C4552D] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]'
              }
            >
              All cities ({allAgencies.length})
            </Link>
            {cities.map(([cityLabel, count]) => (
              <Link
                key={cityLabel}
                href={buildDirectoryHref(cityLabel, 1)}
                className={
                  selectedCity === cityLabel
                    ? 'rounded font-semibold text-[#C4552D] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]'
                    : 'rounded underline-offset-4 hover:text-[#C4552D] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]'
                }
              >
                {cityLabel} ({count})
              </Link>
            ))}
          </nav>
        )}
      </div>

      {paginatedAgencies.length === 0 ? (
        <div className="mt-10 rounded-xl border border-[#1C1C1A]/15 bg-white p-8">
          <h2 className="font-display text-xl font-semibold text-[#1C1C1A]">
            No published agency profiles yet
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#4A4945]">
            Agency directory profiles are opt-in and appear here as soon as an
            owner publishes their workspace profile.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/signup"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            >
              Create your agency workspace
            </Link>
            <Link
              href="/contact"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2.5 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            >
              Contact us
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-10 space-y-10">
          {Array.from(groupedByCity.entries()).map(([cityGroup, agencies]) => (
            <section key={cityGroup} className="space-y-4">
              <h2 className="border-b border-[#1C1C1A]/12 pb-2 font-display text-xl font-semibold tracking-tight text-[#1C1C1A]">
                {cityGroup}
              </h2>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {agencies.map((agency) => (
                  <article
                    key={agency.slug}
                    className="flex flex-col justify-between rounded-xl border border-[#1C1C1A]/15 bg-white p-6"
                  >
                    <div className="space-y-2.5">
                      <p className="text-xs font-medium text-[#5C6B4E]">
                        {agency.city || 'Pakistan'}
                        {agency.areasServed.length > 0
                          ? ` · ${agency.areasServed.slice(0, 3).join(', ')}`
                          : ''}
                      </p>
                      <h3 className="font-display text-lg font-semibold text-[#1C1C1A]">
                        <Link
                          href={`/agencies/${encodeURIComponent(agency.slug)}`}
                          className="rounded hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                        >
                          {agency.agencyName}
                        </Link>
                      </h3>
                      <p className="text-sm leading-relaxed text-[#4A4945]">
                        {agency.headline ||
                          agency.description?.slice(0, 140) ||
                          'Verified property advisory profile.'}
                      </p>
                    </div>

                    <div className="mt-5 border-t border-[#1C1C1A]/10 pt-3">
                      <Link
                        href={`/agencies/${encodeURIComponent(agency.slug)}`}
                        className="rounded text-sm font-semibold text-[#C4552D] underline-offset-4 hover:text-[#A64320] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                      >
                        View profile &amp; send inquiry
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav
          aria-label="Directory pagination"
          className="mt-10 flex items-center justify-between border-t border-[#1C1C1A]/12 pt-6 text-sm"
        >
          <span className="text-[#575651] tabular-nums">
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex items-center gap-3">
            {currentPage > 1 && (
              <Link
                href={buildDirectoryHref(selectedCity, currentPage - 1)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2]"
              >
                Previous
              </Link>
            )}
            {currentPage < totalPages && (
              <Link
                href={buildDirectoryHref(selectedCity, currentPage + 1)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2]"
              >
                Next
              </Link>
            )}
          </div>
        </nav>
      )}

      {paginatedAgencies.length > 0 && (
        <section className="mt-14 rounded-xl bg-[#C4552D] p-8 text-[#FAF7F2] sm:p-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl space-y-2">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#FAF7F2]">
                Run an estate agency in Pakistan?
              </h2>
              <p className="text-sm leading-relaxed text-[#FAF7F2]/90">
                Create a workspace to publish your verified agency profile and
                qualify every property inquiry with human-approved Urdu &amp;
                English replies.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#FAF7F2] px-5 py-2.5 text-sm font-semibold text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-white hover:text-[#1C1C1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAF7F2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#C4552D]"
              >
                Start free pilot
              </Link>
              <Link
                href="/pricing"
                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#FAF7F2]/60 bg-transparent px-4 py-2.5 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#FAF7F2] hover:text-[#1C1C1A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FAF7F2] focus-visible:ring-offset-2 focus-visible:ring-offset-[#C4552D]"
              >
                Compare plans
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
