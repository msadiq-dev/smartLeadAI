import { describe, expect, it, vi } from 'vitest';
import {
  buildMailtoUrl,
  buildWhatsAppClickToChatUrl,
  WHATSAPP_MAX_MESSAGE_CHARS,
} from '@/lib/replies/builders';
import {
  computeTomorrowAt10InTimezone,
  evaluateReminderAction,
} from '@/lib/reminders/rules';
import { verifyCronBearerToken } from '@/lib/security/cron-auth';
import { normalizeLeadContacts } from '@/lib/leads/normalization';
import { processLeadIntake } from '@/lib/leads/intake';

vi.mock('server-only', () => ({}));

describe('WhatsApp and mailto reply link builders', () => {
  it('builds a wa.me URL for +92 and international numbers, encodes Urdu text, and enforces 1500 char cap', () => {
    const urduText = 'السلام علیکم، ۵ مرلہ پلاٹ کی تفصیلات حاضر ہیں۔';
    const okRes = buildWhatsAppClickToChatUrl({
      phone: '+92 300-1234567',
      message: urduText,
      leadStatus: 'new',
    });

    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      const parsed = new URL(okRes.url);
      expect(parsed.host).toBe('wa.me');
      expect(parsed.pathname).toBe('/923001234567');
      expect(parsed.searchParams.get('text')).toBe(urduText);
    }

    const intlRes = buildWhatsAppClickToChatUrl({
      phone: '+44 7700 900077',
      message: 'Hello from London team',
      leadStatus: 'ai_qualified',
    });
    expect(intlRes.ok).toBe(true);
    if (intlRes.ok) {
      expect(new URL(intlRes.url).pathname).toBe('/447700900077');
    }

    const cappedRes = buildWhatsAppClickToChatUrl({
      phone: '+923001234567',
      message: 'A'.repeat(2000),
      leadStatus: 'contacted',
    });
    expect(cappedRes.ok).toBe(true);
    if (cappedRes.ok) {
      expect(cappedRes.messageLength).toBe(WHATSAPP_MAX_MESSAGE_CHARS);
      expect(new URL(cappedRes.url).searchParams.get('text')?.length).toBe(
        WHATSAPP_MAX_MESSAGE_CHARS
      );
    }

    expect(
      buildWhatsAppClickToChatUrl({ phone: null, message: 'Hi', leadStatus: 'new' }).ok
    ).toBe(false);

    const blockedUnsub = buildWhatsAppClickToChatUrl({
      phone: '+923001234567',
      message: 'Hi',
      leadStatus: 'unsubscribed',
    });
    expect(blockedUnsub.ok).toBe(false);

    const blockedSuppressed = buildWhatsAppClickToChatUrl({
      phone: '+923001234567',
      message: 'Hi',
      leadStatus: 'new',
      isEmailSuppressed: true,
    });
    expect(blockedSuppressed.ok).toBe(false);
  });

  it('builds a safe mailto URL, strips CRLF from subject, and rejects malformed/unsubscribed recipients', () => {
    const res = buildMailtoUrl({
      email: 'lead@example.pk',
      subject: 'Reply\r\nCc: spy@evil.com',
      body: 'Salam,\nPlease find the details.',
      leadStatus: 'new',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.url.startsWith('mailto:')).toBe(true);
      expect(res.url).not.toContain('%0D');
      expect(res.url).not.toContain('\r');
      expect(res.url).toContain('subject=Reply%20Cc');
    }

    // CRLF header injection inside email field becomes whitespace and fails email validation
    expect(
      buildMailtoUrl({
        email: 'lead@example.pk\r\nBcc: attacker@evil.com',
        subject: 'Test',
        body: 'Hello',
        leadStatus: 'new',
      }).ok
    ).toBe(false);

    expect(
      buildMailtoUrl({ email: '', subject: 'Test', body: 'Hello', leadStatus: 'new' }).ok
    ).toBe(false);

    expect(
      buildMailtoUrl({
        email: 'lead@example.pk',
        subject: 'Test',
        body: 'Hello',
        leadStatus: 'unsubscribed',
      }).ok
    ).toBe(false);

    expect(
      buildMailtoUrl({
        email: 'lead@example.pk',
        subject: 'Test',
        body: 'Hello',
        leadStatus: 'new',
        isEmailSuppressed: true,
      }).ok
    ).toBe(false);
  });
});

describe('Unified reminder rule engine', () => {
  const defaultSettings = { followupEnabled: true, delayHours: 24 };
  const fixedNow = new Date('2026-11-20T06:00:00.000Z');

  it('schedules a follow-up reminder when status becomes contacted and followupEnabled is true', () => {
    const res = evaluateReminderAction({
      trigger: 'status_changed',
      lead: { status: 'contacted', archivedAt: null, isEmailSuppressed: false },
      settings: defaultSettings,
      now: fixedNow,
    });
    expect(res.action).toBe('schedule');
    if (res.action === 'schedule') {
      expect(res.runAfter.toISOString()).toBe('2026-11-21T06:00:00.000Z');
    }
  });

  it('returns none when followupEnabled is false on contact_logged, while still transitioning status', () => {
    const res = evaluateReminderAction({
      trigger: 'contact_logged',
      lead: { status: 'ai_qualified', archivedAt: null, isEmailSuppressed: false },
      settings: { followupEnabled: false, delayHours: 48 },
      now: fixedNow,
    });
    expect(res).toEqual({
      action: 'none',
      reason: 'followup_disabled',
      nextLeadStatus: 'contacted',
    });
  });

  it('cancels reminders on converted, closed_lost, unsubscribed, archived, suppressed, and lead_replied', () => {
    for (const status of ['converted', 'closed_lost', 'unsubscribed'] as const) {
      const r = evaluateReminderAction({
        trigger: 'status_changed',
        lead: { status, archivedAt: null, isEmailSuppressed: false },
        settings: defaultSettings,
      });
      expect(r.action).toBe('cancel');
    }

    expect(
      evaluateReminderAction({
        trigger: 'archived',
        lead: { status: 'contacted', archivedAt: '2026-11-20T00:00:00Z', isEmailSuppressed: false },
        settings: defaultSettings,
      }).action
    ).toBe('cancel');

    expect(
      evaluateReminderAction({
        trigger: 'manual_schedule',
        lead: { status: 'new', archivedAt: null, isEmailSuppressed: true },
        settings: defaultSettings,
        customRunAfter: new Date('2026-11-21T06:00:00.000Z'),
      }).action
    ).toBe('cancel');

    expect(
      evaluateReminderAction({
        trigger: 'lead_replied',
        lead: { status: 'contacted', archivedAt: null, isEmailSuppressed: false },
        settings: defaultSettings,
      }).action
    ).toBe('cancel');
  });

  it('re-schedules when a follow_up_due lead is contacted again', () => {
    const res = evaluateReminderAction({
      trigger: 'contact_logged',
      lead: { status: 'follow_up_due', archivedAt: null, isEmailSuppressed: false },
      settings: { followupEnabled: true, delayHours: 48 },
      now: fixedNow,
    });
    expect(res.action).toBe('schedule');
    if (res.action === 'schedule') {
      expect(res.nextLeadStatus).toBe('contacted');
      expect(res.runAfter.toISOString()).toBe('2026-11-22T06:00:00.000Z');
    }
  });

  it('moves contacted -> follow_up_due on cron_due, or cancels if lead replied / became ineligible', () => {
    const due = evaluateReminderAction({
      trigger: 'cron_due',
      lead: { status: 'contacted', archivedAt: null, isEmailSuppressed: false },
      settings: defaultSettings,
    });
    expect(due).toEqual({ action: 'mark_due', nextLeadStatus: 'follow_up_due' });

    const cancelledOnReply = evaluateReminderAction({
      trigger: 'cron_due',
      lead: { status: 'contacted', archivedAt: null, isEmailSuppressed: false },
      settings: defaultSettings,
      hasRepliedSinceSchedule: true,
    });
    expect(cancelledOnReply).toEqual({ action: 'cancel', reason: 'lead_replied' });
  });

  it('computes Tomorrow 10:00 AM accurately in Asia/Karachi (UTC+5)', () => {
    // 2026-11-20 06:00 UTC is 11:00 AM PKT -> tomorrow 10:00 AM PKT is 2026-11-21 05:00 UTC
    const target = computeTomorrowAt10InTimezone(
      'Asia/Karachi',
      new Date('2026-11-20T06:00:00.000Z')
    );
    expect(target.toISOString()).toBe('2026-11-21T05:00:00.000Z');
  });
});

describe('Cron secret bearer authentication', () => {
  const secret = '0123456789abcdef0123456789abcdef';

  it('verifies matching Bearer secret and rejects missing/mismatched/short headers', () => {
    expect(verifyCronBearerToken(`Bearer ${secret}`, secret)).toBe(true);
    expect(verifyCronBearerToken(`bearer ${secret}`, secret)).toBe(false);
    expect(verifyCronBearerToken(null, secret)).toBe(false);
    expect(verifyCronBearerToken('Basic abc', secret)).toBe(false);
    expect(verifyCronBearerToken('Bearer wrong-secret', secret)).toBe(false);
    expect(verifyCronBearerToken('Bearer short', 'short')).toBe(false);
    expect(verifyCronBearerToken(`Bearer ${secret}`, '')).toBe(false);
  });
});

describe('Email suppression check during lead intake (live schema)', () => {
  it('requires valid email and normalizes email + optional PK phone', () => {
    const valid = normalizeLeadContacts({
      email: ' OptedOut@Example.pk ',
      phone: '0300-1234567',
    });
    expect(valid).toEqual({
      ok: true,
      normalizedEmail: 'optedout@example.pk',
      normalizedPhone: '+923001234567',
    });

    const missingEmail = normalizeLeadContacts({
      email: '',
      phone: '0300-1234567',
    });
    expect(missingEmail.ok).toBe(false);
  });

  it('flags emailSuppressed when email exists in suppression_list and calls consume_quota', async () => {
    const insertedLeads: Array<Record<string, unknown>> = [];
    const insertedLogs: Array<Record<string, unknown>> = [];
    const rpcCalls: Array<{ fnName: string; args: Record<string, unknown> }> = [];

    const mockClient = {
      from(table: string) {
        if (table === 'tenants') {
          return {
            select() {
              return {
                eq() {
                  return {
                    maybeSingle: async () => ({
                      data: { status: 'active' },
                      error: null,
                    }),
                  };
                },
              };
            },
          };
        }
        if (table === 'leads') {
          return {
            select() {
              return {
                eq() {
                  return this;
                },
                ilike() {
                  return this;
                },
                limit: async () => ({ data: [], error: null }),
              };
            },
            insert(payload: Record<string, unknown>) {
              insertedLeads.push(payload);
              return {
                select() {
                  return {
                    single: async () => ({
                      data: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
                      error: null,
                    }),
                  };
                },
              };
            },
          };
        }
        if (table === 'suppression_list') {
          return {
            select() {
              return {
                eq() {
                  return this;
                },
                limit: async () => ({
                  data: [{ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }],
                  error: null,
                }),
              };
            },
          };
        }
        if (table === 'automation_logs') {
          return {
            insert: async (payload: Record<string, unknown>) => {
              insertedLogs.push(payload);
              return { error: null };
            },
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      },
      rpc: async (fnName: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fnName, args });
        return { data: [{ allowed: true, used: 1, quota: 200 }], error: null };
      },
    };

    const res = await processLeadIntake({
      tenantId: '11111111-1111-4111-8111-111111111111',
      name: 'Suppressed Lead',
      email: 'OptedOut@Example.pk',
      inquiry: 'Asking about Phase 8 plot',
      source: 'web_form',
      consentText: 'Web form checkbox consent',
      adminClient: mockClient as never,
    });

    expect(res.emailSuppressed).toBe(true);
    expect(res.normalizedEmail).toBe('optedout@example.pk');
    expect(insertedLeads[0].source).toBe('web_form');
    expect(insertedLeads[0].email).toBe('optedout@example.pk');
    expect(insertedLogs[0].action).toBe('lead.created');
    expect(insertedLogs[0].safe_metadata).toMatchObject({ email_suppressed: true });
    expect(rpcCalls.map((c) => c.fnName)).toContain('consume_quota');
  });
});
