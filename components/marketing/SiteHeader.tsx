'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { getMessages, type Locale } from '@/lib/i18n';

interface SiteHeaderProps {
  locale?: Locale;
}

export function SiteHeader({ locale = 'en' }: SiteHeaderProps) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { brandName, skipToContent, nav } = getMessages(locale).common;

  const primaryNavLinks = [
    { href: '/features', label: nav.features },
    { href: '/pricing', label: nav.pricing },
    { href: '/faq', label: nav.faq },
    { href: '/blog', label: nav.blog },
    { href: '/contact', label: nav.contact },
  ] as const;

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <header
      className={`sticky top-0 z-40 border-b border-[#1C1C1A]/12 transition-colors duration-200 ${
        scrolled ? 'bg-[#FAF7F2]/92 backdrop-blur-sm' : 'bg-[#FAF7F2]'
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[#1C1C1A] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[#FAF7F2] focus:outline-none focus:ring-2 focus:ring-[#C4552D]"
      >
        {skipToContent}
      </a>

      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Left: Brand wordmark */}
        <Link
          href="/"
          dir="ltr"
          className="font-display text-xl font-semibold tracking-tight text-[#1C1C1A] whitespace-nowrap shrink-0 transition-colors hover:text-[#C4552D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2] rounded-sm"
        >
          {brandName}
        </Link>

        {/* Center: Clean single-line editorial links */}
        <nav
          aria-label={nav.primaryAriaLabel}
          className="hidden items-center gap-8 text-sm font-medium text-[#4A4945] md:flex"
        >
          {primaryNavLinks.map((item) => {
            const isActive =
              pathname === item.href ||
              Boolean(pathname?.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap shrink-0 underline-offset-4 transition-colors hover:text-[#1C1C1A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2] rounded-sm ${
                  isActive
                    ? 'font-semibold text-[#C4552D] underline'
                    : 'text-[#4A4945]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Single primary CTA */}
        <div className="hidden items-center shrink-0 md:flex">
          <Link
            href="/signup"
            className="inline-flex min-h-[40px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#A64320] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2]"
          >
            {nav.startFree}
          </Link>
        </div>

        {/* Mobile Hamburger */}
        <button
          type="button"
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-nav-menu"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/20 bg-transparent text-[#1C1C1A] transition-colors hover:bg-[#1C1C1A]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] md:hidden"
        >
          {mobileMenuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <nav
          id="mobile-nav-menu"
          aria-label={nav.mobileAriaLabel}
          className="border-t border-[#1C1C1A]/12 bg-[#FAF7F2] px-4 pb-6 pt-3 md:hidden sm:px-6"
        >
          <div className="flex flex-col divide-y divide-[#1C1C1A]/10">
            {primaryNavLinks.map((item) => {
              const isActive =
                pathname === item.href ||
                Boolean(pathname?.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex min-h-[44px] items-center text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] ${
                    isActive
                      ? 'font-semibold text-[#C4552D]'
                      : 'text-[#1C1C1A] hover:text-[#C4552D]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="mt-4 flex flex-col gap-2.5 border-t border-[#1C1C1A]/12 pt-4">
            <Link
              href="/signup"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
            >
              {nav.startFree}
            </Link>
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-transparent px-5 py-2.5 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#1C1C1A] hover:text-[#FAF7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D]"
            >
              Sign in
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
