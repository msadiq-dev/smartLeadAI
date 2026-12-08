import { describe, expect, it } from 'vitest';
import {
  canApplyReminderStatus,
  canAutoSendFollowup,
  computeReminderRunAfter,
  shouldSkipLeadForJob,
  truncateJobError,
  verifyBearerSecret,
} from './rules';

describe('automation job guards and helpers', () => {
  it('skips closed, converted, unsubscribed, and archived leads', () => {
    expect(shouldSkipLeadForJob(null)).toBe(true);
    expect(
      shouldSkipLeadForJob({ status: 'new', archived_at: '2026-01-01T00:00:00Z' })
    ).toBe(true);
    expect(shouldSkipLeadForJob({ status: 'converted', archived_at: null })).toBe(
      true
    );
    expect(
      shouldSkipLeadForJob({ status: 'unsubscribed', archived_at: null })
    ).toBe(true);
    expect(
      shouldSkipLeadForJob({ status: 'closed_lost', archived_at: null })
    ).toBe(true);
    expect(shouldSkipLeadForJob({ status: 'contacted', archived_at: null })).toBe(
      false
    );
  });

  it('applies reminder status only for new or contacted leads', () => {
    expect(canApplyReminderStatus('new')).toBe(true);
    expect(canApplyReminderStatus('contacted')).toBe(true);
    expect(canApplyReminderStatus('follow_up_due')).toBe(false);
    expect(canApplyReminderStatus('converted')).toBe(false);
  });

  it('allows auto-send followup only when enabled, consented, and not suppressed', () => {
    const base = {
      followupEnabled: true,
      autoSendEnabled: true,
      leadEmail: 'lead@example.com',
      consentAt: '2026-12-01T10:00:00Z',
      consentBasis: 'public_form',
      isSuppressed: false,
    };
    expect(canAutoSendFollowup(base)).toBe(true);
    expect(canAutoSendFollowup({ ...base, autoSendEnabled: false })).toBe(false);
    expect(canAutoSendFollowup({ ...base, isSuppressed: true })).toBe(false);
    expect(
      canAutoSendFollowup({ ...base, consentBasis: 'imported_unverified' })
    ).toBe(false);
    expect(canAutoSendFollowup({ ...base, leadEmail: null })).toBe(false);
  });

  it('computes reminder run_after using delay_hours and verifies CRON_SECRET timing-safely', () => {
    const now = 1_700_000_000_000;
    expect(computeReminderRunAfter(12, now)).toBe(
      new Date(now + 12 * 3600 * 1000).toISOString()
    );
    expect(computeReminderRunAfter(null, now)).toBe(
      new Date(now + 24 * 3600 * 1000).toISOString()
    );

    expect(verifyBearerSecret('Bearer my-secret-123', 'my-secret-123')).toBe(
      true
    );
    expect(verifyBearerSecret('Bearer wrong-secret', 'my-secret-123')).toBe(
      false
    );
    expect(verifyBearerSecret(null, 'my-secret-123')).toBe(false);
    expect(truncateJobError(new Error('Line1\nLine2'))).toBe('Line1 Line2');
  });
});
