import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { executeLeadsExport } from '@/lib/csv/export-handler';
import { readCsvExportEnabled } from '@/lib/plans/limits';
import {
  executeSendTestEmail,
  executeUpdateEmailSettings,
  executeUpdateFollowupSettings,
} from '@/lib/workspace/settings-handlers';
import {
  executeRemoveWorkspaceMember,
  executeUpdateMemberRole,
} from '@/lib/workspace/team-handler';
import { executeEraseLeadPersonalData } from '@/lib/leads/erase-handler';
import {
  cancelJobWithReason,
  cancelLeadFollowupJobsWithReason,
} from '@/lib/reminders/jobs';
import { aiSettingsSchema } from '@/lib/validation/ai';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const STAFF_ID = '44444444-4444-4444-8444-444444444444';
const LEAD_ID = '55555555-5555-4555-8555-555555555555';

describe('CSV export feature gating and injection neutralization (/api/app/leads/export.csv)', () => {
  it('reads csv_export flag strictly from plan limits', () => {
    expect(readCsvExportEnabled({ csv_export: true })).toBe(true);
    expect(readCsvExportEnabled({ csv_export: false })).toBe(false);
    expect(readCsvExportEnabled({ leads_per_month: 25 })).toBe(false);
    expect(readCsvExportEnabled(null)).toBe(false);
  });

  it('blocks CSV export with 403 when plan feature csv_export is false', async () => {
    const fetchSpy = vi.fn();
    const auditSpy = vi.fn();

    const response = await executeLeadsExport(
      'https://app.example.com/api/app/leads/export.csv',
      {
        requestId: 'req-csv-1',
        publicEnvConfigured: true,
        routePath: '/api/app/leads/export.csv',
        getAuthenticatedUserId: async () => OWNER_ID,
        getActiveWorkspaceByRls: async () => ({
          tenantId: TENANT_ID,
          slug: 'lahore-estates',
          role: 'owner',
        }),
        checkCsvExportAllowed: async () => false,
        rateLimiter: { check: async () => ({ allowed: true, remaining: 4, resetAtIso: '' }) },
        fetchLeadsBatchByRls: fetchSpy,
        recordExportAudit: auditSpy,
      }
    );

    expect(response.status).toBe(403);
    const body = (await response.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error.toLowerCase()).toContain('csv export');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(auditSpy).not.toHaveBeenCalled();
  });

  it('streams RLS-scoped CSV rows escaping =, +, -, @ injection payloads and records audit log', async () => {
    const auditCalls: Array<{ actorUserId: string; tenantId: string; rowCount: number }> = [];

    const response = await executeLeadsExport(
      'https://app.example.com/api/app/leads/export.csv',
      {
        requestId: 'req-csv-2',
        publicEnvConfigured: true,
        routePath: '/api/app/leads/export.csv',
        batchSize: 1,
        getAuthenticatedUserId: async () => OWNER_ID,
        getActiveWorkspaceByRls: async () => ({
          tenantId: TENANT_ID,
          slug: 'lahore-estates',
          role: 'owner',
        }),
        checkCsvExportAllowed: async () => true,
        rateLimiter: { check: async () => ({ allowed: true, remaining: 4, resetAtIso: '' }) },
        fetchLeadsBatchByRls: async ({ offset }) => {
          if (offset === 0) {
            return [
              {
                id: LEAD_ID,
                created_at: '2026-11-20T10:00:00.000Z',
                name: '=HYPERLINK("https://evil.test","Click")',
                email: '+cmd|calc@example.com',
                phone: '-42+1',
                status: 'new',
                source: 'web_form',
                priority: 'high',
                consent_at: '2026-11-20T10:00:00.000Z',
                replied_at: null,
                last_contacted_at: null,
                closed_at: null,
                archived_at: null,
                followup_count: 0,
                metadata: { possible_duplicate: false, over_quota: false },
                inquiry: '@SUM(A1:A2)',
              },
            ];
          }
          return [];
        },
        recordExportAudit: async (args) => {
          auditCalls.push(args);
        },
      }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/csv');

    const text = await response.text();
    expect(text).toContain("'=HYPERLINK");
    expect(text).toContain("'+cmd|calc@example.com");
    expect(text).toContain("'-42+1");
    expect(text).toContain("'@SUM(A1:A2)");
    expect(auditCalls).toEqual([{ actorUserId: OWNER_ID, tenantId: TENANT_ID, rowCount: 1 }]);
  });
});

describe('Email, Auto-send gating, Follow-up, and AI settings handlers', () => {
  it('blocks enabling Auto-send until a test email has succeeded for the current reply-to', async () => {
    const saveSpy = vi.fn(async () => ({}));
    const auditSpy = vi.fn(async () => {});

    const unverified = await executeUpdateEmailSettings(
      {
        senderName: 'Lahore Realty',
        replyToEmail: 'sales@lahorerealty.pk',
        autoSendEnabled: true,
      },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        loadEmailSettings: async () => ({
          senderName: 'Lahore Realty',
          replyToEmail: 'sales@lahorerealty.pk',
          autoSendTestedAt: null,
          autoSendEnabled: false,
        }),
        saveEmailSettings: saveSpy,
        recordAudit: auditSpy,
      }
    );

    expect(unverified.ok).toBe(false);
    if (!unverified.ok) expect(unverified.status).toBe(400);
    expect(saveSpy).not.toHaveBeenCalled();

    // Changing reply-to after previous test must also block auto-send until re-tested
    const changedReplyTo = await executeUpdateEmailSettings(
      {
        senderName: 'Lahore Realty',
        replyToEmail: 'new-desk@lahorerealty.pk',
        autoSendEnabled: true,
      },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        loadEmailSettings: async () => ({
          senderName: 'Lahore Realty',
          replyToEmail: 'sales@lahorerealty.pk',
          autoSendTestedAt: '2026-11-20T09:00:00.000Z',
          autoSendEnabled: false,
        }),
        saveEmailSettings: saveSpy,
        recordAudit: auditSpy,
      }
    );

    expect(changedReplyTo.ok).toBe(false);
    if (!changedReplyTo.ok) expect(changedReplyTo.status).toBe(400);
  });

  it('stamps auto_send_tested_at only when test email delivery succeeds and unlocks auto-send', async () => {
    const stampSpy = vi.fn(async () => ({}));
    const auditSpy = vi.fn(async () => {});

    const failedTest = await executeSendTestEmail(
      { senderName: 'Lahore Realty', replyToEmail: 'sales@lahorerealty.pk' },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        mailer: {
          send: async () => ({ sent: false, reason: 'SMTP timeout' }),
        },
        stampEmailTested: stampSpy,
        recordAudit: auditSpy,
      }
    );
    expect(failedTest.ok).toBe(false);
    expect(stampSpy).not.toHaveBeenCalled();

    const passedTest = await executeSendTestEmail(
      { senderName: 'Lahore Realty', replyToEmail: 'sales@lahorerealty.pk' },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        mailer: {
          send: async () => ({ sent: true, providerMessageId: 'msg-verify-1' }),
        },
        stampEmailTested: stampSpy,
        recordAudit: auditSpy,
      }
    );
    expect(passedTest.ok).toBe(true);
    expect(stampSpy).toHaveBeenCalledTimes(1);

    const saveSpy = vi.fn(async () => ({}));
    const enableAutoSend = await executeUpdateEmailSettings(
      {
        senderName: 'Lahore Realty',
        replyToEmail: 'sales@lahorerealty.pk',
        autoSendEnabled: true,
      },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        loadEmailSettings: async () => ({
          senderName: 'Lahore Realty',
          replyToEmail: 'sales@lahorerealty.pk',
          autoSendTestedAt: '2026-11-26T00:00:00.000Z',
          autoSendEnabled: false,
        }),
        saveEmailSettings: saveSpy,
        recordAudit: auditSpy,
      }
    );

    expect(enableAutoSend).toEqual({
      ok: true,
      data: {
        senderName: 'Lahore Realty',
        replyToEmail: 'sales@lahorerealty.pk',
        autoSendEnabled: true,
        autoSendTestedAt: '2026-11-26T00:00:00.000Z',
      },
    });
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });

  it('saves follow-up enabled, delay_hours, and max_followups for owner and validates AI notifyEmail', async () => {
    const saveFollowupSpy = vi.fn(async () => ({}));
    const auditSpy = vi.fn(async () => {});

    const res = await executeUpdateFollowupSettings(
      { followupEnabled: true, delayHours: 48, maxFollowups: 5 },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        saveFollowupSettings: saveFollowupSpy,
        recordAudit: auditSpy,
      }
    );

    expect(res).toEqual({
      ok: true,
      data: { followupEnabled: true, delayHours: 48, maxFollowups: 5 },
    });
    expect(saveFollowupSpy).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      followupEnabled: true,
      delayHours: 48,
      maxFollowups: 5,
    });

    const invalidRange = await executeUpdateFollowupSettings(
      { followupEnabled: true, delayHours: 24, maxFollowups: 99 },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        saveFollowupSettings: saveFollowupSpy,
        recordAudit: auditSpy,
      }
    );
    expect(invalidRange.ok).toBe(false);

    expect(
      aiSettingsSchema.safeParse({
        aiEnabled: true,
        notifyEmail: 'alerts@agency.pk',
      }).success
    ).toBe(true);
    expect(
      aiSettingsSchema.safeParse({
        aiEnabled: true,
        notifyEmail: 'not-an-email',
      }).success
    ).toBe(false);
  });
});

describe('Team role updates & removal never touch workspace owner', () => {
  it('blocks non-owners and permanently refuses editing or removing the owner', async () => {
    const updateSpy = vi.fn(async () => ({}));
    const removeSpy = vi.fn(async () => ({}));
    const auditSpy = vi.fn(async () => {});

    // Admin caller cannot change roles
    const nonOwnerAttempt = await executeUpdateMemberRole(
      { targetUserId: STAFF_ID, rawBody: { role: 'admin' } },
      {
        getCallerContext: async () => ({
          userId: ADMIN_ID,
          tenantId: TENANT_ID,
          role: 'admin',
          ownerUserId: OWNER_ID,
        }),
        getTargetMember: async () => ({ userId: STAFF_ID, role: 'staff', status: 'active' }),
        updateMemberRole: updateSpy,
        recordAudit: auditSpy,
      }
    );
    expect(nonOwnerAttempt.status).toBe(403);

    // Owner cannot promote to owner
    const promoteOwnerAttempt = await executeUpdateMemberRole(
      { targetUserId: STAFF_ID, rawBody: { role: 'owner' } },
      {
        getCallerContext: async () => ({
          userId: OWNER_ID,
          tenantId: TENANT_ID,
          role: 'owner',
          ownerUserId: OWNER_ID,
        }),
        getTargetMember: async () => ({ userId: STAFF_ID, role: 'staff', status: 'active' }),
        updateMemberRole: updateSpy,
        recordAudit: auditSpy,
      }
    );
    expect(promoteOwnerAttempt.status).toBe(400);

    // Owner role row cannot be modified
    const modifyOwnerRow = await executeUpdateMemberRole(
      { targetUserId: OWNER_ID, rawBody: { role: 'staff' } },
      {
        getCallerContext: async () => ({
          userId: OWNER_ID,
          tenantId: TENANT_ID,
          role: 'owner',
          ownerUserId: OWNER_ID,
        }),
        getTargetMember: async () => ({ userId: OWNER_ID, role: 'owner', status: 'active' }),
        updateMemberRole: updateSpy,
        recordAudit: auditSpy,
      }
    );
    expect(modifyOwnerRow.status).toBe(403);

    // Owner row cannot be removed
    const removeOwnerRow = await executeRemoveWorkspaceMember(
      { targetUserId: OWNER_ID },
      {
        getCallerContext: async () => ({
          userId: OWNER_ID,
          tenantId: TENANT_ID,
          role: 'owner',
          ownerUserId: OWNER_ID,
        }),
        getTargetMember: async () => ({ userId: OWNER_ID, role: 'owner', status: 'active' }),
        removeMember: removeSpy,
        recordAudit: auditSpy,
      }
    );
    expect(removeOwnerRow.status).toBe(403);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(removeSpy).not.toHaveBeenCalled();
  });

  it('allows owner to switch staff <-> admin and remove non-owner members with audit logs', async () => {
    const updateSpy = vi.fn(async () => ({}));
    const removeSpy = vi.fn(async () => ({}));
    const auditSpy = vi.fn(async () => {});

    const promoted = await executeUpdateMemberRole(
      { targetUserId: STAFF_ID, rawBody: { role: 'admin' } },
      {
        getCallerContext: async () => ({
          userId: OWNER_ID,
          tenantId: TENANT_ID,
          role: 'owner',
          ownerUserId: OWNER_ID,
        }),
        getTargetMember: async () => ({ userId: STAFF_ID, role: 'staff', status: 'active' }),
        updateMemberRole: updateSpy,
        recordAudit: auditSpy,
      }
    );
    expect(promoted).toEqual({ status: 200, body: { ok: true, role: 'admin' } });
    expect(updateSpy).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      targetUserId: STAFF_ID,
      role: 'admin',
    });

    const removed = await executeRemoveWorkspaceMember(
      { targetUserId: STAFF_ID },
      {
        getCallerContext: async () => ({
          userId: OWNER_ID,
          tenantId: TENANT_ID,
          role: 'owner',
          ownerUserId: OWNER_ID,
        }),
        getTargetMember: async () => ({ userId: STAFF_ID, role: 'admin', status: 'active' }),
        removeMember: removeSpy,
        recordAudit: auditSpy,
      }
    );
    expect(removed).toEqual({ status: 200, body: { ok: true, removed: true } });
    expect(removeSpy).toHaveBeenCalledWith({ tenantId: TENANT_ID, targetUserId: STAFF_ID });
    expect(auditSpy).toHaveBeenCalledTimes(2);
  });
});

describe('Owner-only lead personal data erasure & legal review placeholders', () => {
  it('enforces owner check and lead ownership before calling erase_lead_personal_data', async () => {
    const rpcSpy = vi.fn(async () => ({ erased: true }));

    const nonOwner = await executeEraseLeadPersonalData(
      { leadId: LEAD_ID },
      {
        requestId: 'req-erase-1',
        publicEnvConfigured: true,
        getAuthenticatedUserId: async () => ADMIN_ID,
        getActiveWorkspaceByRls: async () => ({ tenantId: TENANT_ID, role: 'admin' }),
        verifyLeadInTenantByRls: async () => true,
        eraseLeadPersonalDataRpc: rpcSpy,
      }
    );
    expect(nonOwner.status).toBe(403);
    expect(rpcSpy).not.toHaveBeenCalled();

    const missingLead = await executeEraseLeadPersonalData(
      { leadId: LEAD_ID },
      {
        requestId: 'req-erase-2',
        publicEnvConfigured: true,
        getAuthenticatedUserId: async () => OWNER_ID,
        getActiveWorkspaceByRls: async () => ({ tenantId: TENANT_ID, role: 'owner' }),
        verifyLeadInTenantByRls: async () => false,
        eraseLeadPersonalDataRpc: rpcSpy,
      }
    );
    expect(missingLead.status).toBe(404);
    expect(rpcSpy).not.toHaveBeenCalled();

    const success = await executeEraseLeadPersonalData(
      { leadId: LEAD_ID },
      {
        requestId: 'req-erase-3',
        publicEnvConfigured: true,
        getAuthenticatedUserId: async () => OWNER_ID,
        getActiveWorkspaceByRls: async () => ({ tenantId: TENANT_ID, role: 'owner' }),
        verifyLeadInTenantByRls: async () => true,
        eraseLeadPersonalDataRpc: rpcSpy,
      }
    );
    expect(success).toEqual({ status: 200, body: { ok: true, erased: true } });
    expect(rpcSpy).toHaveBeenCalledWith({ tenantId: TENANT_ID, leadId: LEAD_ID });
  });

  it('includes explicit TODO legal review markers on /privacy and /terms and matches live 002-004 SQL', () => {
    const privacy = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(marketing)/privacy/page.tsx'),
      'utf8'
    );
    const terms = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(marketing)/terms/page.tsx'),
      'utf8'
    );
    expect(privacy).toContain('TODO');
    expect(privacy).toContain('Legal Review');
    expect(terms).toContain('TODO');
    expect(terms).toContain('Legal Review');

    const sql002 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/002_tables.sql'),
      'utf8'
    );
    const sql003 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/003_functions_triggers.sql'),
      'utf8'
    );
    const sql004 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/004_rls_policies.sql'),
      'utf8'
    );
    expect(sql002).toContain('features_json');
    expect(sql002).toContain('auto_send_tested_at');
    expect(sql002).toContain('auto_send_requires_test');
    expect(sql003).toContain('erase_lead_personal_data');
    expect(sql003).toContain('security definer');
    expect(sql003).toContain("set search_path = ''");
    expect(sql004).toContain("role <> 'owner'");
  });
});

describe('cancelJobWithReason & DB constraint error translation', () => {
  it('merges cancel_reason into existing automation_jobs.payload while filtering by id and tenant_id', async () => {
    const JOB_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const existingPayload = { trigger: 'manual_schedule', actor_user_id: OWNER_ID };
    let updatedRow: Record<string, unknown> | null = null;
    const eqCalls: Array<[string, unknown]> = [];

    const mockAdmin = {
      from(table: string) {
        expect(table).toBe('automation_jobs');
        let mode: 'select' | 'update' = 'select';
        const chain = {
          select() {
            return chain;
          },
          update(patch: Record<string, unknown>) {
            mode = 'update';
            updatedRow = patch;
            return chain;
          },
          eq(col: string, val: unknown) {
            eqCalls.push([col, val]);
            return chain;
          },
          in() {
            return mode === 'update'
              ? {
                  select: async () => ({ data: [{ id: JOB_ID }], error: null }),
                }
              : Promise.resolve({ data: [{ id: JOB_ID }], error: null });
          },
          async maybeSingle() {
            return {
              data: { id: JOB_ID, status: 'pending', payload: existingPayload },
              error: null,
            };
          },
        };
        return chain;
      },
    };

    const res = await cancelLeadFollowupJobsWithReason(mockAdmin as never, {
      tenantId: TENANT_ID,
      leadId: LEAD_ID,
      reason: 'lead_archived',
      statuses: ['pending', 'failed'],
      completedAtIso: '2026-11-28T00:00:00.000Z',
    });

    expect(res).toEqual({ cancelledCount: 1 });
    expect(updatedRow).toEqual({
      status: 'cancelled',
      completed_at: '2026-11-28T00:00:00.000Z',
      locked_at: null,
      payload: {
        trigger: 'manual_schedule',
        actor_user_id: OWNER_ID,
        cancel_reason: 'lead_archived',
      },
    });
    expect(eqCalls).toContainEqual(['id', JOB_ID]);
    expect(eqCalls).toContainEqual(['tenant_id', TENANT_ID]);

    const direct = await cancelJobWithReason(
      mockAdmin as never,
      JOB_ID,
      TENANT_ID,
      'cancelled_by_user'
    );
    expect(direct).toEqual({ cancelled: true });
  });

  it('translates DB auto_send_requires_test constraint violation to a friendly 400 error', async () => {
    const res = await executeUpdateEmailSettings(
      {
        senderName: 'Lahore Realty',
        replyToEmail: 'sales@lahorerealty.pk',
        autoSendEnabled: true,
      },
      {
        getWorkspaceContext: async () => ({
          userId: OWNER_ID,
          userEmail: 'owner@lahorerealty.pk',
          tenantId: TENANT_ID,
          tenantName: 'Lahore Realty',
          role: 'owner',
        }),
        loadEmailSettings: async () => ({
          senderName: 'Lahore Realty',
          replyToEmail: 'sales@lahorerealty.pk',
          autoSendTestedAt: '2026-11-26T00:00:00.000Z',
          autoSendEnabled: false,
        }),
        saveEmailSettings: async () => ({
          error: 'Save failed',
          code: 'auto_send_requires_test',
        }),
        recordAudit: async () => {},
      }
    );

    expect(res).toEqual({
      ok: false,
      status: 400,
      error: 'Send a successful test email before enabling Auto-send.',
    });
  });
});
