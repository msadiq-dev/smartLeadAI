import 'server-only';
import { isPublicEnvConfigured } from '@/lib/env';
import {
  getRawServerEnvRecord,
  getServerSetupIssues,
  parseCronEnv,
  parseServerCoreEnv,
  validateServerTunablesEnv,
} from '@/lib/env.server';
import { verifyCronBearerToken } from '@/lib/security/cron-auth';
import { readCanonicalPlanLimit } from '@/lib/plans/limits';
import { assertNoE2eMockAiInProduction } from '@/lib/ai/mock-guard';
import { assertNoPreviewFramingInProduction } from '@/lib/security/preview-framing';

export type ComponentHealthStatus = 'ok' | 'failed';

export interface DeepHealthReport {
  ok: boolean;
  requestId: string;
  timestamp: string;
  components: {
    config: ComponentHealthStatus;
    database: ComponentHealthStatus;
    plans: ComponentHealthStatus;
  };
  missingEnvVars?: string[];
}

export interface DeepHealthDeps {
  env?: Record<string, string | undefined>;
  checkDatabaseAndPlans: () => Promise<{
    dbOk: boolean;
    plansOk: boolean;
  }>;
}

export async function evaluateDeepHealth(
  authHeader: string | null,
  requestId: string,
  deps: DeepHealthDeps
): Promise<{ status: number; authorized: boolean; report?: DeepHealthReport }> {
  const envRecord = deps.env ?? getRawServerEnvRecord();

  let expectedSecret: string;
  try {
    expectedSecret = parseCronEnv(envRecord).CRON_SECRET;
  } catch {
    return { status: 401, authorized: false };
  }

  if (!verifyCronBearerToken(authHeader, expectedSecret)) {
    return { status: 401, authorized: false };
  }

  let configOk = false;
  try {
    assertNoE2eMockAiInProduction(envRecord);
    assertNoPreviewFramingInProduction(envRecord);
    if (isPublicEnvConfigured(envRecord)) {
      parseServerCoreEnv(envRecord);
      validateServerTunablesEnv(envRecord);
      configOk = true;
    }
  } catch {
    configOk = false;
  }

  const missingEnvVars = getServerSetupIssues(envRecord, 'all');

  let dbOk = false;
  let plansOk = false;
  try {
    const res = await deps.checkDatabaseAndPlans();
    dbOk = res.dbOk;
    plansOk = res.plansOk;
  } catch {
    dbOk = false;
    plansOk = false;
  }

  const allOk = configOk && dbOk && plansOk;
  return {
    status: allOk ? 200 : 503,
    authorized: true,
    report: {
      ok: allOk,
      requestId,
      timestamp: new Date().toISOString(),
      components: {
        config: configOk ? 'ok' : 'failed',
        database: dbOk ? 'ok' : 'failed',
        plans: plansOk ? 'ok' : 'failed',
      },
      ...(missingEnvVars.length > 0 ? { missingEnvVars } : {}),
    },
  };
}

export function validatePlanLimitsRows(
  rows: Array<{ limits_json?: unknown; limits?: unknown }> | null | undefined
): boolean {
  if (!rows || rows.length === 0) return false;
  try {
    for (const row of rows) {
      const limitsSource = row.limits_json ?? row.limits;
      readCanonicalPlanLimit(limitsSource, 'leads_per_month');
      readCanonicalPlanLimit(limitsSource, 'ai_calls_per_month');
    }
    return true;
  } catch {
    return false;
  }
}
