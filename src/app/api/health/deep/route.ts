import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createRequestId, logServerEvent } from '@/lib/observability/logger';
import { getErrorMonitor } from '@/lib/observability/monitor';
import { evaluateDeepHealth, validatePlanLimitsRows } from '@/lib/observability/health';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const authHeader = request.headers.get('authorization');

    const outcome = await evaluateDeepHealth(authHeader, requestId, {
      checkDatabaseAndPlans: async () => {
        try {
          const admin = createAdminClient();
          const { data, error } = await admin
            .from('plans')
            .select('id, limits_json')
            .limit(10);

          if (error) {
            getErrorMonitor().captureException(error, {
              requestId,
              route: '/api/health/deep',
              code: error.code,
            });
            return { dbOk: false, plansOk: false };
          }

          const plansOk = validatePlanLimitsRows(data ?? []);
          return { dbOk: true, plansOk };
        } catch (err) {
          getErrorMonitor().captureException(err, {
            requestId,
            route: '/api/health/deep',
          });
          return { dbOk: false, plansOk: false };
        }
      },
    });

    if (!outcome.authorized || !outcome.report) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized', requestId },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    logServerEvent(outcome.report.ok ? 'info' : 'warn', 'health.deep', {
      requestId,
      ok: outcome.report.ok,
      components: outcome.report.components,
      ...(outcome.report.missingEnvVars ? { missingEnvVars: outcome.report.missingEnvVars } : {}),
    });

    return NextResponse.json(outcome.report, {
      status: outcome.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Health check failed.', requestId },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
