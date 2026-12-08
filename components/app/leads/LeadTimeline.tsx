import {
  ArrowRightLeft,
  Bell,
  Bot,
  Clock,
  Mail,
  MessageCircle,
  PhoneCall,
  StickyNote,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import type { Json } from '@/lib/database.types';
import {
  formatInTenantTimezone,
  getLanguageLabel,
  getStatusLabel,
} from '@/lib/leads/constants';

export interface LeadEventItem {
  id: string;
  event_type: string;
  payload: Json | null;
  actor_user_id: string | null;
  created_at: string;
}

interface LeadTimelineProps {
  events: LeadEventItem[];
  timezone: string;
  memberNames: Record<string, string>;
}

const EVENT_ICON_MAP: Record<string, LucideIcon> = {
  created: UserPlus,
  note: StickyNote,
  call: PhoneCall,
  whatsapp_click: MessageCircle,
  email_sent: Mail,
  status_change: ArrowRightLeft,
  ai_analyzed: Bot,
  reminder: Bell,
};

function getEventHeading(eventType: string): string {
  switch (eventType) {
    case 'created':
      return 'Lead created';
    case 'note':
      return 'Note added';
    case 'call':
      return 'Call logged';
    case 'whatsapp_click':
      return 'WhatsApp opened';
    case 'email_sent':
      return 'Email sent';
    case 'status_change':
      return 'Status changed';
    case 'ai_analyzed':
      return 'AI analysis completed';
    case 'reminder':
      return 'Reminder';
    default:
      return eventType.replace(/_/g, ' ');
  }
}

function getEventDetail(eventType: string, payload: Json | null): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }

  const data = payload as Record<string, Json | undefined>;

  if (eventType === 'whatsapp_click') {
    if (typeof data.body === 'string' && data.body.trim().length > 0) {
      return data.body;
    }
    return 'Opened WhatsApp chat.';
  }

  if (eventType === 'note' && typeof data.note === 'string') {
    if (typeof data.body === 'string' && data.body.trim().length > 0) {
      return `${data.note}\n\n${data.body}`;
    }
    return data.note;
  }

  if (eventType === 'status_change') {
    const from = typeof data.from === 'string' ? getStatusLabel(data.from) : null;
    const to = typeof data.to === 'string' ? getStatusLabel(data.to) : null;
    if (from && to) {
      return `${from} → ${to}`;
    }
    if (to) {
      return `Changed to ${to}`;
    }
  }

  if (eventType === 'ai_analyzed') {
    if (data.failed === true) {
      return 'Automatic analysis failed; flagged for manual review.';
    }
    const parts: string[] = [];
    if (typeof data.intent === 'string' && data.intent.trim().length > 0) {
      parts.push(`Intent: ${data.intent.replace(/_/g, ' ')}`);
    }
    if (typeof data.reply_language === 'string') {
      parts.push(`Reply language: ${getLanguageLabel(data.reply_language)}`);
    }
    if (parts.length > 0) {
      return parts.join(' · ');
    }
  }

  if (eventType === 'email_sent') {
    const subject =
      typeof data.subject === 'string' && data.subject.trim().length > 0
        ? data.subject.trim()
        : null;
    const body =
      typeof data.body === 'string' && data.body.trim().length > 0
        ? data.body.trim()
        : null;
    if (subject && body) {
      return `Subject: ${subject}\n\n${body}`;
    }
    if (body) return body;
    if (subject) return `Subject: ${subject}`;
  }

  if (typeof data.body === 'string' && data.body.trim().length > 0) {
    return data.body;
  }
  if (typeof data.subject === 'string') {
    return data.subject;
  }
  if (typeof data.message === 'string') {
    return data.message;
  }
  if (typeof data.source === 'string') {
    return `Source: ${data.source}`;
  }

  return null;
}

export function LeadTimeline({
  events,
  timezone,
  memberNames,
}: LeadTimelineProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-semibold text-slate-900">Activity timeline</h2>

      {events.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          No activity recorded for this lead yet.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100">
          {events.map((event) => {
            const Icon = EVENT_ICON_MAP[event.event_type] ?? Clock;
            const detail = getEventDetail(event.event_type, event.payload);
            const actorName = event.actor_user_id
              ? memberNames[event.actor_user_id] ?? 'Team member'
              : 'System';

            return (
              <li key={event.id} className="flex gap-3 py-3.5 first:pt-0 last:pb-0">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">
                      {getEventHeading(event.event_type)}
                    </p>
                    <time
                      dateTime={event.created_at}
                      className="text-xs text-slate-500 tabular-nums"
                    >
                      {formatInTenantTimezone(event.created_at, timezone)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">By {actorName}</p>
                  {detail && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">
                      {detail}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
