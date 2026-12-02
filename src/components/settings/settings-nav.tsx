'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Building2, Clock, Mail, Sparkles, Users } from 'lucide-react';

const SETTINGS_TABS = [
  { href: '/settings/workspace', label: 'Workspace profile', icon: 'workspace' as const },
  { href: '/settings/ai', label: 'AI settings', icon: 'ai' as const },
  { href: '/settings/email', label: 'Email', icon: 'email' as const },
  { href: '/settings/followups', label: 'Follow-ups', icon: 'followups' as const },
  { href: '/settings/team', label: 'Team', icon: 'team' as const },
] as const;

function TabIcon({ icon }: { icon: (typeof SETTINGS_TABS)[number]['icon'] }) {
  switch (icon) {
    case 'workspace':
      return <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'ai':
      return <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'email':
      return <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'followups':
      return <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'team':
      return <Users className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <div className="relative border-b border-slate-200">
      <nav
        aria-label="Settings sections"
        className="tab-strip flex items-center gap-1.5 overflow-x-auto pb-3 pe-6"
      >
        {SETTINGS_TABS.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-teal-50 text-teal-900 border border-teal-200'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent'
              }`}
            >
              <TabIcon icon={tab.icon} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 end-0 bottom-3 w-6 bg-gradient-to-l from-slate-50 to-transparent md:hidden"
      />
    </div>
  );
}
