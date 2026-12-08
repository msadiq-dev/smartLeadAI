import { describe, expect, it } from 'vitest';
import {
  buildEmbedIframeSnippet,
  buildPublicFormUrl,
  getCurrentUtcMonthStart,
  getUsageBarTone,
  parseDashboardStatsRpc,
  parsePlanLimits,
} from './stats';

describe('dashboard_stats parsing and fallback merging', () => {
  const fallback = {
    totalLeads: 10,
    newLast7Days: 3,
    needsHumanReview: 2,
    awaitingFirstReply: 4,
    byStatus: { new: 2, ai_qualified: 2, contacted: 6 },
    bySource: { form: 7, manual: 3 },
  };

  it('parses RPC object responses cleanly', () => {
    const result = parseDashboardStatsRpc(
      {
        total_leads: 14,
        new_last_7_days: 5,
        needs_review: 1,
        awaiting_first_reply: 6,
        by_status: { new: 4, ai_qualified: 2, converted: 8 },
        by_source: { form: 10, csv_import: 4 },
      },
      fallback
    );

    expect(result).toEqual({
      totalLeads: 14,
      newLast7Days: 5,
      needsHumanReview: 1,
      awaitingFirstReply: 6,
      byStatus: { new: 4, ai_qualified: 2, converted: 8 },
      bySource: { form: 10, csv_import: 4 },
    });
  });

  it('fills missing RPC keys from RLS fallback metrics', () => {
    const result = parseDashboardStatsRpc({ total_leads: 12 }, fallback);
    expect(result.totalLeads).toBe(12);
    expect(result.newLast7Days).toBe(3);
    expect(result.awaitingFirstReply).toBe(4);
  });
});

describe('plan limits and usage threshold tones', () => {
  it('normalizes plan.limits JSON keys with safe defaults', () => {
    expect(
      parsePlanLimits({
        leads_per_month: 250,
        ai_calls_per_month: 500,
        emails_per_month: 300,
      })
    ).toEqual({ leads: 250, aiCalls: 500, emails: 300 });
    expect(parsePlanLimits(null)).toEqual({
      leads: 50,
      aiCalls: 50,
      emails: 50,
    });
  });

  it('returns normal below 80%, warning (orange) at 80%-99%, and exceeded (red) at >=100%', () => {
    expect(getUsageBarTone(79, 100).tone).toBe('normal');
    expect(getUsageBarTone(80, 100)).toMatchObject({
      percent: 80,
      tone: 'warning',
      statusText: 'Approaching limit',
    });
    expect(getUsageBarTone(100, 100)).toMatchObject({
      percent: 100,
      clampedPercent: 100,
      tone: 'exceeded',
      statusText: 'Limit reached',
    });
    expect(getUsageBarTone(125, 100).clampedPercent).toBe(100);
  });
});

describe('embed snippet and month key', () => {
  it('escapes attributes in iframe snippets and builds current UTC month start', () => {
    const url = buildPublicFormUrl('https://smartlead.pk/', 'crescent-1');
    expect(url).toBe('https://smartlead.pk/f/crescent-1');
    const iframe = buildEmbedIframeSnippet(url, 'Crescent "Estates" <PK>');
    expect(iframe).toContain('Crescent &quot;Estates&quot; &lt;PK&gt;');
    expect(iframe).toContain('src="https://smartlead.pk/f/crescent-1"');
    expect(getCurrentUtcMonthStart(new Date('2026-12-06T12:00:00Z'))).toBe(
      '2026-12-01'
    );
  });
});
