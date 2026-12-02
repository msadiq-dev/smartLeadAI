'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { enCopy } from '@/lib/i18n/en';

export function MarketingHeader({
  active = 'home',
  maxWidth = 'wide',
}: {
  active?: 'home' | 'pricing' | 'privacy' | 'terms';
  maxWidth?: 'wide' | 'narrow';
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 10);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }

      if (e.key === 'Tab' && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const containerClass = maxWidth === 'narrow' ? 'max-w-4xl' : 'max-w-6xl';
  const featureHref = active === 'home' ? '#features' : '/#features';
  const workflowHref = active === 'home' ? '#workflow' : '/#workflow';
  const securityHref = active === 'home' ? '#security' : '/#security';

  return (
    <>
      <header className="border-b border-slate-200 bg-white safe-top-bar pb-2 sm:pb-3">
        <div
          className={`mx-auto flex ${containerClass} items-center justify-between gap-2 sm:gap-4 sm:px-6`}
        >
          <Link
            href="/"
            className="inline-flex min-h-11 items-center text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            {enCopy.brandName}
          </Link>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-1 lg:gap-3 text-sm font-medium text-slate-600"
          >
            <Link
              href={featureHref}
              className="inline-flex min-h-11 items-center px-2.5 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {enCopy.nav.features}
            </Link>
            <Link
              href={workflowHref}
              className="inline-flex min-h-11 items-center px-2.5 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {enCopy.nav.workflow}
            </Link>
            <Link
              href={securityHref}
              className="inline-flex min-h-11 items-center px-2.5 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {enCopy.nav.security}
            </Link>
            <Link
              href="/pricing"
              aria-current={active === 'pricing' ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center px-2.5 transition-colors whitespace-nowrap shrink-0 ${
                active === 'pricing'
                  ? 'text-slate-900 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Pricing
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center px-2.5 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              {enCopy.nav.signIn}
            </Link>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              href="/login"
              className="hidden sm:inline-flex md:hidden min-h-11 items-center justify-center rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {enCopy.nav.signIn}
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-2.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {enCopy.nav.startPilot}
            </Link>
            <button
              ref={triggerRef}
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="mobile-marketing-nav"
              aria-label="Open navigation menu"
              className="inline-flex md:hidden h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {open && (
        <div
          id="mobile-marketing-nav"
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          className="fixed inset-0 z-50 flex justify-end md:hidden"
        >
          <div
            className="fixed inset-0 bg-slate-900/45"
            aria-hidden="true"
            onClick={() => setOpen(false)}
          />
          <div
            ref={drawerRef}
            className="relative flex h-dvh w-full max-w-xs flex-col bg-white shadow-xl safe-drawer"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
              <span className="text-base font-bold tracking-tight text-slate-900">
                {enCopy.brandName}
              </span>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Mobile" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              <Link
                href={featureHref}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center rounded-lg px-3 py-2 text-base font-medium text-slate-800 hover:bg-slate-100"
              >
                {enCopy.nav.features}
              </Link>
              <Link
                href={workflowHref}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center rounded-lg px-3 py-2 text-base font-medium text-slate-800 hover:bg-slate-100"
              >
                {enCopy.nav.workflow}
              </Link>
              <Link
                href={securityHref}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center rounded-lg px-3 py-2 text-base font-medium text-slate-800 hover:bg-slate-100"
              >
                {enCopy.nav.security}
              </Link>
              <Link
                href="/pricing"
                aria-current={active === 'pricing' ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center rounded-lg px-3 py-2 text-base font-medium ${
                  active === 'pricing'
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-800 hover:bg-slate-100'
                }`}
              >
                Pricing
              </Link>
              <Link
                href="/privacy"
                aria-current={active === 'privacy' ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center rounded-lg px-3 py-2 text-base font-medium ${
                  active === 'privacy'
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-800 hover:bg-slate-100'
                }`}
              >
                Privacy Policy
              </Link>
              <Link
                href="/terms"
                aria-current={active === 'terms' ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center rounded-lg px-3 py-2 text-base font-medium ${
                  active === 'terms'
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-800 hover:bg-slate-100'
                }`}
              >
                Terms of Service
              </Link>
            </nav>

            <div className="border-t border-slate-200 p-4 space-y-2.5">
              <Link
                href="/signup"
                onClick={() => setOpen(false)}
                className="flex min-h-11 w-full items-center justify-center rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                {enCopy.nav.startPilot}
              </Link>
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                {enCopy.nav.signIn}
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
