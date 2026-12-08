import crypto from 'node:crypto';

export interface JobLeadGuardInput {
  status: string;
  archived_at: string | null;
}

export function shouldSkipLeadForJob(
  lead: JobLeadGuardInput | null | undefined
): boolean {
  if (!lead) return true;
  if (lead.archived_at !== null) return true;
  return (
    lead.status === 'converted' ||
    lead.status === 'unsubscribed' ||
    lead.status === 'closed_lost' ||
    lead.status === 'closed'
  );
}

export function canApplyReminderStatus(status: string): boolean {
  return status === 'new' || status === 'contacted';
}

export function canAutoSendFollowup(params: {
  followupEnabled: boolean;
  autoSendEnabled: boolean;
  leadEmail: string | null;
  consentAt: string | null;
  consentBasis: string | null;
  isSuppressed: boolean;
}): boolean {
  if (!params.followupEnabled || !params.autoSendEnabled) return false;
  if (!params.leadEmail || !params.leadEmail.trim()) return false;
  if (!params.consentAt || !params.consentBasis) return false;
  if (params.consentBasis === 'imported_unverified') return false;
  if (params.isSuppressed) return false;
  return true;
}

export function computeReminderRunAfter(
  delayHours: number | null | undefined,
  nowMs = Date.now()
): string {
  const safeHours =
    typeof delayHours === 'number' &&
    Number.isFinite(delayHours) &&
    delayHours >= 1 &&
    delayHours <= 720
      ? delayHours
      : 24;
  return new Date(nowMs + safeHours * 60 * 60 * 1000).toISOString();
}

export function truncateJobError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Job processing failed';
  return raw.replace(/[\r\n]+/g, ' ').trim().slice(0, 500) || 'Job processing failed';
}

export function verifyBearerSecret(
  authorizationHeader: string | null,
  expectedSecret: string | undefined
): boolean {
  const secret = expectedSecret?.trim() ?? '';
  if (!secret || !authorizationHeader) return false;

  const expectedHeader = `Bearer ${secret}`;
  const providedBuf = Buffer.from(authorizationHeader, 'utf8');
  const expectedBuf = Buffer.from(expectedHeader, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
