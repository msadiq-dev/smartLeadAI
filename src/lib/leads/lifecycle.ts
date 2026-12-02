export const LEAD_STATUSES = [
  'new',
  'ai_qualified',
  'contacted',
  'follow_up_due',
  'converted',
  'closed_lost',
  'unsubscribed',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_SOURCES = ['web_form', 'manual'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'New',
  ai_qualified: 'AI Qualified',
  contacted: 'Contacted',
  follow_up_due: 'Follow-up Due',
  converted: 'Converted',
  closed_lost: 'Closed / Lost',
  unsubscribed: 'Unsubscribed',
};

export const LEAD_PRIORITY_LABELS: Record<LeadPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  web_form: 'Web Form',
  manual: 'Manual Entry',
};

/**
 * Validated server-side status transition graph.
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  new: ['ai_qualified', 'contacted', 'follow_up_due', 'converted', 'closed_lost', 'unsubscribed'],
  ai_qualified: ['contacted', 'follow_up_due', 'converted', 'closed_lost', 'unsubscribed'],
  contacted: ['follow_up_due', 'converted', 'closed_lost', 'unsubscribed'],
  follow_up_due: ['contacted', 'converted', 'closed_lost', 'unsubscribed'],
  converted: ['closed_lost', 'unsubscribed'],
  closed_lost: ['contacted', 'follow_up_due', 'converted', 'unsubscribed'],
  unsubscribed: [],
};

export type TransitionValidationResult =
  | { valid: true; noOp: boolean }
  | { valid: false; reason: string };

export function validateStatusTransition(
  fromStatus: LeadStatus,
  toStatus: LeadStatus
): TransitionValidationResult {
  if (fromStatus === toStatus) {
    return { valid: true, noOp: true };
  }

  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus];
  if (!allowed.includes(toStatus)) {
    return {
      valid: false,
      reason: `Cannot transition lead status from "${LEAD_STATUS_LABELS[fromStatus]}" to "${LEAD_STATUS_LABELS[toStatus]}".`,
    };
  }

  return { valid: true, noOp: false };
}
