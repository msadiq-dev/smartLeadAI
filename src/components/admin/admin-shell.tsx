'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Building2,
  CreditCard,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Shield,
  X,
} from 'lucide-react';
import { signOutAction } from '@/actions/auth';
import { enCopy } from '@/lib/i18n/en';

interface AdminNavItem {
  label: string;
  href: string;
  icon: 'overview' | 'tenants' | 'plans' | 'subscriptions' | 'usage' | 'audit';
}

const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { label: 'Overview', href: '/admin', icon: 'overview' },
  { label: 'Tenants', href: '/admin/tenants', icon: 'tenants' },
  { label: 'Plans', href: '/admin/plans', icon: 'plans' },
  { label: 'Subscriptions', href: '/admin/subscriptions', icon: 'subscriptions' },
  { label: 'Usage', href: '/admin/usage', icon: 'usage' },
  { label: 'Audit Logs', href: '/admin/audit-logs', icon: 'audit' },
];

function AdminNavIcon({ icon }: { icon: AdminNavItem['icon'] }) {
  switch (icon) {
    case 'overview':
      return <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'tenants':
      return <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'plans':
      return <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'subscriptions':
      return <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'usage':
      return <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'audit':
      return <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export function AdminShell({
  userEmail,
  children,
}: {
  userEmail: string | null;
  children: React.ReactNode;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const pathname = usePathname();
  const prevPathnameRef = useRef(pathname);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      setMobileNavOpen(false);
    }
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        menuButtonRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileNavOpen(false);
        return;
      }

      if (event.key !== 'Tab' || !drawerRef.current) return;

      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !drawerRef.current.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !drawerRef.current.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileNavOpen]);

  function isActivePath(href: string): boolean {
    if (href === '/admin') return pathname === '/admin';
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="min-h-dvh flex bg-slate-50 text-slate-900">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <Link
            href="/admin"
            className="inline-flex min-h-11 items-center gap-2 text-base font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            <Shield className="h-4 w-4 text-teal-700 shrink-0" aria-hidden="true" />
            <span>{enCopy.brandName}</span>
          </Link>
          <p className="mt-0.5 text-xs font-medium text-teal-800">Platform Admin Console</p>
        </div>

        <nav aria-label="Platform admin" className="flex-1 space-y-1 px-3 py-4">
          {ADMIN_NAV_ITEMS.map((item) => {
            const active = isActivePath(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <AdminNavIcon icon={item.icon} />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 space-y-2.5">
          <p className="truncate text-xs text-slate-500">{userEmail ?? 'Platform owner'}</p>
          <Link
            href="/dashboard"
            className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Workspace app</span>
          </Link>
          <form action={signOutAction}>
            <button
              type="submit"
              className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-topbar sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 backdrop-blur-sm safe-top-bar pb-1.5 sm:gap-3 sm:px-6 lg:static lg:py-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Close admin navigation menu' : 'Open admin navigation menu'}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-admin-nav"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {mobileNavOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                Platform Administration
              </p>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                Aggregate operations · No lead or email content access
              </p>
            </div>
          </div>

          <form action={signOutAction} className="shrink-0 lg:hidden">
            <button
              type="submit"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </form>
        </header>

        {/* Mobile / Portrait-Tablet Drawer */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="fixed inset-0 bg-slate-900/45"
              aria-hidden="true"
              onClick={() => setMobileNavOpen(false)}
            />
            <div
              ref={drawerRef}
              id="mobile-admin-nav"
              role="dialog"
              aria-modal="true"
              aria-label="Platform admin navigation"
              className="safe-drawer fixed inset-y-0 start-0 z-50 flex w-72 max-w-[85vw] flex-col border-e border-slate-200 bg-white shadow-xl"
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 pb-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-bold text-slate-900">
                    {enCopy.brandName}
                  </p>
                  <p className="truncate text-xs font-medium text-teal-800">Platform Admin</p>
                </div>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close admin navigation menu"
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <nav aria-label="Mobile platform admin" className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
                {ADMIN_NAV_ITEMS.map((item) => {
                  const active = isActivePath(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMobileNavOpen(false)}
                      className={`flex min-h-11 items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? 'bg-teal-50 text-teal-900'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <AdminNavIcon icon={item.icon} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="border-t border-slate-200 px-4 pt-3 space-y-2.5">
                <p className="truncate text-xs text-slate-500">{userEmail ?? 'Platform owner'}</p>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileNavOpen(false)}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Workspace app</span>
                </Link>
              </div>
            </div>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 px-3 py-4 safe-bottom-pad sm:px-6 sm:py-5 lg:px-8 focus:outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
