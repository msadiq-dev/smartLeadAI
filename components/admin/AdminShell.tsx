'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { ArrowLeft, ClipboardList, Layers, LayoutDashboard } from 'lucide-react';
import { ToastProvider } from '@/components/ui/ToastProvider';

const ADMIN_NAV = [
  { label: 'Overview & Tenants', href: '/admin', icon: LayoutDashboard },
  { label: 'Plans', href: '/admin/plans', icon: Layers },
  { label: 'Audit Log', href: '/admin/audit', icon: ClipboardList },
] as const;

interface AdminShellProps {
  adminDisplayName: string;
  children: ReactNode;
}

export function AdminShell({ adminDisplayName, children }: AdminShellProps) {
  const pathname = usePathname();

  return (
    <ToastProvider>
      <div className="min-h-screen bg-slate-50/60 text-slate-900">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
            <Link
              href="/admin"
              className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              SmartLead Admin
            </Link>

            <nav
              aria-label="Admin navigation"
              className="flex items-center gap-6 overflow-x-auto"
            >
              {ADMIN_NAV.map((item) => {
                const active =
                  item.href === '/admin'
                    ? pathname === '/admin' || pathname.startsWith('/admin/tenants')
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={clsx(
                      'inline-flex min-h-[40px] items-center gap-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors',
                      active
                        ? 'text-emerald-700 underline decoration-2 underline-offset-8'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden text-xs text-slate-500 sm:inline">
                {adminDisplayName}
              </span>
              <Link
                href="/app"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Workspace</span>
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </ToastProvider>
  );
}
