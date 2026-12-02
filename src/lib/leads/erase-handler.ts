import 'server-only';
import { z } from 'zod';
import { logServerEvent } from '@/lib/observability/logger';
import { getErrorMonitor } from '@/lib/observability/monitor';
import type { TenantRole } from '@/types/database';

const uuidSchema = z.string().uuid('Invalid lead ID.');

export interface EraseLeadDeps {
  requestId: string;
  publicEnvConfigured: boolean;
  getAuthenticatedUserId: () => Promise<string | null>;
  getActiveWorkspaceByRls: (userId: string) => Promise<{
    tenantId: string;
    role: TenantRole;
  } | null>;
  verifyLeadInTenantByRls: (args: {
    tenantId: string;
    leadId: string;
  }) => Promise<boolean>;
  eraseLeadPersonalDataRpc: (args: {
    tenantId: string;
    leadId: string;
  }) => Promise<{ erased: boolean; error?: string }>;
}

export interface EraseLeadResponse {
  status: number;
  body: {
    ok: boolean;
    erased?: boolean;
    error?: string;
  };
}

export async function executeEraseLeadPersonalData(
  params: { leadId: string },
  deps: EraseLeadDeps
): Promise<EraseLeadResponse> {
  if (!deps.publicEnvConfigured) {
    return {
      status: 401,
      body: { ok: false, error: 'Authentication and an active workspace are required.' },
    };
  }

  const parsedId = uuidSchema.safeParse(params.leadId);
  if (!parsedId.success) {
    return {
      status: 400,
      body: { ok: false, error: 'Invalid lead ID.' },
    };
  }

  const userId = await deps.getAuthenticatedUserId();
  if (!userId) {
    return {
      status: 401,
      body: { ok: false, error: 'Authentication required.' },
    };
  }

  const workspace = await deps.getActiveWorkspaceByRls(userId);
  if (!workspace) {
    return {
      status: 401,
      body: { ok: false, error: 'An active workspace membership is required.' },
    };
  }

  if (workspace.role !== 'owner') {
    return {
      status: 403,
      body: { ok: false, error: 'Only the workspace owner can erase lead personal data.' },
    };
  }

  const leadExists = await deps.verifyLeadInTenantByRls({
    tenantId: workspace.tenantId,
    leadId: parsedId.data,
  });
  if (!leadExists) {
    return {
      status: 404,
      body: { ok: false, error: 'Lead not found in your workspace.' },
    };
  }

  const rpcRes = await deps.eraseLeadPersonalDataRpc({
    tenantId: workspace.tenantId,
    leadId: parsedId.data,
  });

  if (!rpcRes.erased || rpcRes.error) {
    getErrorMonitor().captureException(new Error(rpcRes.error ?? 'Erase RPC failed'), {
      requestId: deps.requestId,
      route: '/api/app/leads/[leadId]/erase',
      tenantId: workspace.tenantId,
    });
    return {
      status: 500,
      body: {
        ok: false,
        error: 'Unable to erase personal data right now.',
      },
    };
  }

  logServerEvent('info', 'lead.personal_data_erased', {
    requestId: deps.requestId,
    tenantId: workspace.tenantId,
    leadId: parsedId.data,
    actorUserId: userId,
  });

  return {
    status: 200,
    body: { ok: true, erased: true },
  };
}
