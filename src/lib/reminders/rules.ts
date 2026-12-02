import { validateStatusTransition, type LeadStatus } from '@/lib/leads/lifecycle';

export type ReminderTrigger =
  | 'status_changed'
  | 'contact_logged'
  | 'manual_schedule'
  | 'lead_replied'
  | 'archived'
  | 'cron_due';

export interface ReminderRuleLeadState {
  status: LeadStatus;
  archivedAt: string | null;
  isEmailSuppressed: boolean;
}

export interface ReminderRuleSettings {
  followupEnabled: boolean;
  delayHours: number;
}

export type ReminderDecision =
  | {
      action: 'schedule';
      runAfter: Date;
      nextLeadStatus?: 'contacted';
    }
  | {
      action: 'cancel';
      reason: string;
    }
  | {
      action: 'mark_due';
      nextLeadStatus?: 'follow_up_due';
    }
  | {
      action: 'none';
      reason: string;
      nextLeadStatus?: 'contacted';
    };

export function clampDelayHours(hours: number | null | undefined): number {
  if (typeof hours !== 'number' || !Number.isFinite(hours)) return 48;
  return Math.min(Math.max(Math.round(hours), 1), 720);
}

export function isLeadEligibleForReminders(lead: ReminderRuleLeadState): {
  eligible: boolean;
  ineligibleReason?: string;
} {
  if (lead.archivedAt !== null) {
    return { eligible: false, ineligibleReason: 'lead_archived' };
  }
  if (lead.status === 'converted' || lead.status === 'closed_lost' || lead.status === 'unsubscribed') {
    return { eligible: false, ineligibleReason: `status_${lead.status}` };
  }
  if (lead.isEmailSuppressed) {
    return { eligible: false, ineligibleReason: 'email_suppressed' };
  }
  return { eligible: true };
}

/**
 * Single source of truth for all follow-up reminder lifecycle rules.
 * Event type is always `followup` in automation_jobs.
 */
export function evaluateReminderAction(params: {
  trigger: ReminderTrigger;
  lead: ReminderRuleLeadState;
  settings: ReminderRuleSettings;
  customRunAfter?: Date;
  hasRepliedSinceSchedule?: boolean;
  now?: Date;
}): ReminderDecision {
  const now = params.now ?? new Date();
  const eligibility = isLeadEligibleForReminders(params.lead);

  if (params.trigger === 'lead_replied') {
    return { action: 'cancel', reason: 'lead_replied' };
  }

  if (params.trigger === 'archived') {
    return { action: 'cancel', reason: 'lead_archived' };
  }

  if (params.trigger === 'status_changed') {
    if (!eligibility.eligible) {
      return { action: 'cancel', reason: eligibility.ineligibleReason ?? 'ineligible' };
    }
    if (params.lead.status === 'contacted') {
      if (!params.settings.followupEnabled) {
        return { action: 'none', reason: 'followup_disabled' };
      }
      const delayMs = clampDelayHours(params.settings.delayHours) * 60 * 60 * 1000;
      return {
        action: 'schedule',
        runAfter: new Date(now.getTime() + delayMs),
      };
    }
    return { action: 'none', reason: 'no_reminder_change_for_status' };
  }

  if (params.trigger === 'contact_logged') {
    if (!eligibility.eligible) {
      return { action: 'cancel', reason: eligibility.ineligibleReason ?? 'ineligible' };
    }

    const transition = validateStatusTransition(params.lead.status, 'contacted');
    if (!transition.valid) {
      return { action: 'none', reason: transition.reason };
    }

    const nextLeadStatus = transition.noOp ? undefined : ('contacted' as const);

    if (!params.settings.followupEnabled) {
      return {
        action: 'none',
        reason: 'followup_disabled',
        ...(nextLeadStatus ? { nextLeadStatus } : {}),
      };
    }

    const delayMs = clampDelayHours(params.settings.delayHours) * 60 * 60 * 1000;
    return {
      action: 'schedule',
      runAfter: new Date(now.getTime() + delayMs),
      ...(nextLeadStatus ? { nextLeadStatus } : {}),
    };
  }

  if (params.trigger === 'manual_schedule') {
    if (!eligibility.eligible) {
      return { action: 'cancel', reason: eligibility.ineligibleReason ?? 'ineligible' };
    }
    if (!params.customRunAfter || Number.isNaN(params.customRunAfter.getTime())) {
      return { action: 'none', reason: 'invalid_run_after' };
    }
    return {
      action: 'schedule',
      runAfter: params.customRunAfter,
    };
  }

  // params.trigger === 'cron_due'
  if (!eligibility.eligible) {
    return { action: 'cancel', reason: eligibility.ineligibleReason ?? 'ineligible' };
  }

  if (params.hasRepliedSinceSchedule) {
    return { action: 'cancel', reason: 'lead_replied' };
  }

  if (params.lead.status === 'contacted') {
    const transition = validateStatusTransition('contacted', 'follow_up_due');
    if (transition.valid && !transition.noOp) {
      return { action: 'mark_due', nextLeadStatus: 'follow_up_due' };
    }
  }

  return { action: 'mark_due' };
}

/**
 * Computes tomorrow at 10:00 AM in the given IANA timezone (e.g. 'Asia/Karachi').
 * Falls back cleanly to UTC if an unrecognized timezone string is supplied.
 */
export function computeTomorrowAt10InTimezone(
  timezone: string,
  now: Date = new Date()
): Date {
  const tz = (() => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(now);
      return timezone;
    } catch {
      return 'UTC';
    }
  })();

  const getLocalParts = (date: Date) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour: Number(map.hour === '24' ? '0' : map.hour),
      minute: Number(map.minute),
    };
  };

  const todayLocal = getLocalParts(now);
  // Target calendar date = today's local date + 1 day
  const tomorrowCalUtc = new Date(
    Date.UTC(todayLocal.year, todayLocal.month - 1, todayLocal.day + 1, 10, 0, 0)
  );

  // Compute the timezone offset at around that target UTC moment and adjust
  const probeParts = getLocalParts(tomorrowCalUtc);
  const probeAsUtcMs = Date.UTC(
    probeParts.year,
    probeParts.month - 1,
    probeParts.day,
    probeParts.hour,
    probeParts.minute,
    0
  );
  const offsetMs = probeAsUtcMs - tomorrowCalUtc.getTime();
  return new Date(tomorrowCalUtc.getTime() - offsetMs);
}
