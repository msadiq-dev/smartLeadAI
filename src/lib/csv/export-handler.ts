import { NextResponse } from 'next/server';
import type { RateLimiter } from '@/lib/rate-limit/limiter';
import { logServerEvent } from '@/lib/observability/logger';
import { getErrorMonitor } from '@/lib/observability/monitor';
import {
  buildLeadExportFilename,
  getLeadExportHeaderLine,
  serializeLeadExportRow,
  type LeadExportRow,
} from '@/lib/csv/export';
import type { TenantRole } from '@/types/database';

export const EXPORT_BATCH_SIZE = 500;
export const DEFAULT_EXPORT_RATE_LIMIT = 5;
export const DEFAULT_EXPORT_RATE_WINDOW_SECONDS = 600;

export interface LeadsExportWorkspace {
  tenantId: string;
  slug: string;
  role: TenantRole;
}

export interface LeadsExportDeps {
  requestId: string;
  publicEnvConfigured: boolean;
  routePath?: string;
  batchSize?: number;
  rateLimit?: {
    limit: number;
    windowSeconds: number;
  };
  getAuthenticatedUserId: () => Promise<string | null>;
  getActiveWorkspaceByRls: (userId: string) => Promise<LeadsExportWorkspace | null>;
  checkCsvExportAllowed?: (tenantId: string) => Promise<boolean>;
  rateLimiter: RateLimiter;
  fetchLeadsBatchByRls: (args: {
    tenantId: string;
    offset: number;
    limit: number;
  }) => Promise<LeadExportRow[]>;
  recordExportAudit: (args: {
    actorUserId: string;
    tenantId: string;
    rowCount: number;
  }) => Promise<void>;
}

function jsonNoStore(body: { ok: false; error: string }, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function executeLeadsExport(
  requestUrl: string,
  deps: LeadsExportDeps
): Promise<Response> {
  if (!deps.publicEnvConfigured) {
    return jsonNoStore({ ok: false, error: 'Authentication and an active workspace are required.' }, 401);
  }

  // Reject any attempt to specify tenantId / tenant_id via query string
  try {
    const url = new URL(requestUrl);
    if (url.searchParams.has('tenantId') || url.searchParams.has('tenant_id')) {
      return jsonNoStore(
        { ok: false, error: 'Tenant selection query parameters are not permitted.' },
        400
      );
    }
  } catch {
    return jsonNoStore({ ok: false, error: 'Invalid request URL.' }, 400);
  }

  // Re-verify caller authentication & active owner membership strictly via RLS client
  const userId = await deps.getAuthenticatedUserId();
  if (!userId) {
    return jsonNoStore(
      { ok: false, error: 'Authentication and an active workspace are required.' },
      401
    );
  }

  const workspace = await deps.getActiveWorkspaceByRls(userId);
  if (!workspace) {
    return jsonNoStore(
      { ok: false, error: 'Authentication and an active workspace are required.' },
      401
    );
  }

  if (workspace.role !== 'owner') {
    return jsonNoStore(
      { ok: false, error: 'Only the workspace owner can export workspace leads.' },
      403
    );
  }

  const { tenantId, slug } = workspace;
  const routePath = deps.routePath ?? '/api/app/leads/export.csv';

  if (deps.checkCsvExportAllowed) {
    const csvAllowed = await deps.checkCsvExportAllowed(tenantId);
    if (!csvAllowed) {
      return jsonNoStore(
        {
          ok: false,
          error: 'CSV export is not included in your current plan. Upgrade your plan to export leads.',
        },
        403
      );
    }
  }

  const batchSize = deps.batchSize ?? EXPORT_BATCH_SIZE;
  const exportRateLimit = deps.rateLimit?.limit ?? DEFAULT_EXPORT_RATE_LIMIT;
  const exportRateWindowSeconds =
    deps.rateLimit?.windowSeconds ?? DEFAULT_EXPORT_RATE_WINDOW_SECONDS;

  const rateCheck = await deps.rateLimiter.check(
    `leads_export:${tenantId}`,
    exportRateLimit,
    exportRateWindowSeconds
  );
  if (!rateCheck.allowed) {
    return jsonNoStore(
      { ok: false, error: 'Export rate limit reached. Please wait a few minutes and try again.' },
      429
    );
  }

  // Prefetch the first batch via user's own RLS client BEFORE sending HTTP 200 stream
  // so DB/RLS errors fail cleanly with JSON status rather than truncating a 200 stream.
  let firstBatch: LeadExportRow[];
  try {
    firstBatch = await deps.fetchLeadsBatchByRls({
      tenantId,
      offset: 0,
      limit: batchSize,
    });
  } catch (err) {
    getErrorMonitor().captureException(err, {
      requestId: deps.requestId,
      route: routePath,
      tenantId,
    });
    return jsonNoStore({ ok: false, error: 'Unable to export leads right now.' }, 500);
  }

  const encoder = new TextEncoder();
  let exportedCount = 0;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(encoder.encode(getLeadExportHeaderLine()));

        let batch = firstBatch;
        let offset = 0;

        while (batch.length > 0) {
          let chunk = '';
          for (const row of batch) {
            chunk += serializeLeadExportRow(row);
            exportedCount += 1;
          }
          controller.enqueue(encoder.encode(chunk));

          if (batch.length < batchSize) break;
          offset += batchSize;
          batch = await deps.fetchLeadsBatchByRls({
            tenantId,
            offset,
            limit: batchSize,
          });
        }

        await deps.recordExportAudit({
          actorUserId: userId,
          tenantId,
          rowCount: exportedCount,
        });

        logServerEvent('info', 'leads.export.completed', {
          requestId: deps.requestId,
          tenantId,
          rowCount: exportedCount,
        });

        controller.close();
      } catch (err) {
        getErrorMonitor().captureException(err, {
          requestId: deps.requestId,
          route: routePath,
          tenantId,
        });
        controller.error(err);
      }
    },
  });

  const filename = buildLeadExportFilename(slug);
  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
