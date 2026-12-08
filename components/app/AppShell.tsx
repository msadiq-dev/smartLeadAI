'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import {
  BookOpen,
  Building2,
  ChevronDown,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Settings,
  SlidersHorizontal,
  Upload,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { signOutAction } from '@/app/(auth)/actions';
import { ToastProvider } from '@/components/ui/ToastProvider';
import type { CurrentTenantContext } from '@/lib/tenant';

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Overview', href: '/app', icon: LayoutDashboard },
  { label: 'Leads', href: '/app/leads', icon: Users },
  { label: 'Import', href: '/app/import', icon: Upload },
  { label: 'Knowledge Base', href: '/app/knowledge', icon: BookOpen },
  { label: 'AI Settings', href: '/app/ai-settings', icon: SlidersHorizontal },
  { label: 'Public Form', href: '/app/public-form', icon: FileText },
  { label: 'Public Profile', href: '/app/public-profile', icon: Building2 },
  { label: 'Email', href: '/app/email', icon: Mail },
  { label: 'Team', href: '/app/team', icon: UserPlus },
  { label: 'Usage and Plan', href: '/app/usage', icon: CreditCard },
  { label: 'Settings', href: '/app/settings', icon: Settings },
];

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/app') {
    return pathname === '/app';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

interface AppShellProps {
  membership: CurrentTenantContext;
  children: ReactNode;
}

export function AppShell({ membership, children }: AppShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Close mobile drawer automatically after navigating to another route.
  useEffect(() => {
    setDrawerOpen(false);
    setUserMenuOpen(false);
  }, [pathname]);

  // Close drawer or user dropdown on Escape key or outside click.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        setUserMenuOpen(false);
      }
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(event.target as Node)
      ) {
        setUserMenuOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, []);

  const userDisplay =
    membership.user.displayName?.trim() ||
    membership.user.email ||
    'Account';

  function renderNavLinks() {
    return (
      <nav aria-label="Workspace navigation" className="space-y-1 px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const active = isNavItemActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={clsx(
                'flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700',
                active
                  ? 'bg-emerald-50 font-medium text-emerald-800'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <Icon
                aria-hidden="true"
                className={clsx(
                  'h-4 w-4 shrink-0',
                  active ? 'text-emerald-700' : 'text-slate-400'
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <ToastProvider>
      <div className="min-h-screen bg-white text-slate-900">
      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-20 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        <div className="flex h-16 shrink-0 items-center border-b border-slate-200 px-6">
          <Link
            href="/app"
            className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap"
          >
            SmartLead AI
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-lg">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <span className="text-base font-semibold tracking-tight text-slate-900">
                SmartLead AI
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderNavLinks()}</div>
          </div>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                {membership.tenant.name}
              </span>
              <span
                aria-hidden="true"
                className="hidden text-xs text-slate-400 sm:inline"
              >
                ·
              </span>
              <span className="hidden text-xs capitalize text-slate-500 sm:inline whitespace-nowrap">
                {membership.role}
              </span>
            </div>
          </div>

          {/* User account dropdown */}
          <div className="relative shrink-0" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen((prev) => !prev)}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              className="flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              <span className="max-w-[140px] truncate sm:max-w-[200px]">
                {userDisplay}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-slate-400"
              />
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white py-2 shadow-sm"
              >
                <div className="border-b border-slate-100 px-4 py-2.5">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {userDisplay}
                  </p>
                  {membership.user.email && (
                    <p className="truncate text-xs text-slate-500">
                      {membership.user.email}
                    </p>
                  )}
                </div>
                <div className="px-2 pt-1.5">
                  <form action={signOutAction}>
                    <button
                      type="submit"
                      role="menuitem"
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
                    >
                      <LogOut
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-slate-400"
                      />
                      <span>Sign out</span>
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 bg-slate-50/50 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
    </ToastProvider>
  );
}
