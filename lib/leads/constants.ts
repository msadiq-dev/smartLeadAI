export const LEAD_STATUS_OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'ai_qualified', label: 'AI Qualified' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'follow_up_due', label: 'Follow-up Due' },
  { value: 'converted', label: 'Converted' },
  { value: 'closed_lost', label: 'Closed / Lost' },
  { value: 'unsubscribed', label: 'Unsubscribed' },
] as const;

export const LEAD_PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
] as const;

export const LEAD_SOURCE_OPTIONS = [
  { value: 'form', label: 'Hosted Form' },
  { value: 'manual', label: 'Manual Entry' },
  { value: 'csv_import', label: 'CSV Import' },
  { value: 'webhook', label: 'Website Webhook' },
  { value: 'facebook', label: 'Facebook Lead Ads' },
] as const;

export const LEAD_LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'ur', label: 'Urdu' },
  { value: 'roman_urdu', label: 'Roman Urdu' },
] as const;

export function getStatusLabel(status: string): string {
  const match = LEAD_STATUS_OPTIONS.find((item) => item.value === status);
  return match?.label ?? status.replace(/_/g, ' ');
}

export function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'new':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'ai_qualified':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'contacted':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'follow_up_due':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'converted':
      return 'bg-emerald-100 text-emerald-900 border-emerald-300';
    case 'closed_lost':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'unsubscribed':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function getPriorityLabel(priority: string | null): string {
  if (!priority) return 'Normal';
  const match = LEAD_PRIORITY_OPTIONS.find((item) => item.value === priority);
  return match?.label ?? priority;
}

export function getPriorityBadgeClass(priority: string | null): string {
  switch (priority) {
    case 'urgent':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'high':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'medium':
      return 'bg-slate-100 text-slate-800 border-slate-200';
    case 'low':
      return 'bg-slate-50 text-slate-600 border-slate-200';
    default:
      return 'bg-slate-50 text-slate-600 border-slate-200';
  }
}

export function getSourceLabel(source: string): string {
  if (source === 'csv') return 'CSV Import';
  if (source === 'public_form') return 'Hosted Form';
  const match = LEAD_SOURCE_OPTIONS.find((item) => item.value === source);
  return match?.label ?? source;
}

export function getLanguageLabel(language: string | null): string {
  if (!language) return 'Not specified';
  if (language === 'roman_ur') return 'Roman Urdu';
  const match = LEAD_LANGUAGE_OPTIONS.find((item) => item.value === language);
  return match?.label ?? language;
}

export function formatInTenantTimezone(
  isoDate: string,
  timezone: string
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }

  try {
    return new Intl.DateTimeFormat('en-PK', {
      timeZone: timezone || 'Asia/Karachi',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-PK', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
}
