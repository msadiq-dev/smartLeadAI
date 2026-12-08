import Link from 'next/link';
import { getMessages, type Locale } from '@/lib/i18n';

interface SiteFooterProps {
  locale?: Locale;
}

export function SiteFooter({ locale = 'en' }: SiteFooterProps) {
  const year = new Date().getFullYear();
  const { brandName, footer } = getMessages(locale).common;

  return (
    <footer className="border-t border-[#1C1C1A]/12 bg-[#F4EFE6] text-start text-[#1C1C1A]">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="space-y-4 md:col-span-2">
            <Link
              href="/"
              dir="ltr"
              className="inline-block font-display text-xl font-semibold tracking-tight text-[#1C1C1A] transition-colors hover:text-[#C4552D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4EFE6] rounded-sm"
            >
              {brandName}
            </Link>
            <p className="max-w-md text-sm leading-relaxed text-[#4A4945]">
              {footer.tagline}
            </p>
            <p className="text-xs font-medium text-[#5C6B4E]">
              {footer.subTagline}
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#1C1C1A]">
              {footer.productHeading}
            </h2>
            <ul className="space-y-2.5 text-sm text-[#4A4945]">
              <li>
                <Link
                  href="/"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.home}
                </Link>
              </li>
              <li>
                <Link
                  href="/features"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.features}
                </Link>
              </li>
              <li>
                <Link
                  href="/pricing"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.pricing}
                </Link>
              </li>
              <li>
                <Link
                  href="/faq"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.faq}
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-[#1C1C1A]">
              {footer.resourcesHeading}
            </h2>
            <ul className="space-y-2.5 text-sm text-[#4A4945]">
              <li>
                <Link
                  href="/agencies"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.agencies}
                </Link>
              </li>
              <li>
                <Link
                  href="/blog"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.blog}
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.contact}
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.privacy}
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.terms}
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.login}
                </Link>
              </li>
              <li>
                <Link
                  href="/signup"
                  className="rounded-sm transition-colors hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
                >
                  {footer.links.signup}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[#1C1C1A]/12 pt-6 text-xs text-[#575651]">
          <p>
            &copy; {year} {footer.copyrightSuffix}
          </p>
          <p>{footer.languagesLine}</p>
        </div>
      </div>
    </footer>
  );
}
