export interface AuditPolicyEntry {
  policy_name: string;
  command: string;
  permissive: string;
  roles: string[] | string;
  has_using: boolean;
  has_with_check: boolean;
}

export interface AuditTableEntry {
  table_name: string;
  rls_enabled: boolean;
  force_rls: boolean;
  policies: AuditPolicyEntry[];
  anon_grants: string[];
  authenticated_grants: string[];
}

export interface AuditFunctionEntry {
  signature: string;
  function_name: string;
  security_definer: boolean;
  has_pinned_search_path: boolean;
  config: string[];
  public_execute: boolean;
  anon_execute: boolean;
  authenticated_execute: boolean;
}

export interface SecurityAuditReport {
  tables: AuditTableEntry[];
  functions: AuditFunctionEntry[];
  tables_without_rls?: string[];
  definer_functions_without_search_path?: string[];
  functions_without_search_path?: string[];
}

export const SERVER_ONLY_RPC_NAMES = new Set([
  'consume_quota',
  'can_add_seat',
  'claim_job',
  'claim_due_jobs',
  'complete_job',
  'fail_job',
  'list_retryable_jobs',
  'sweep_dead_letters',
  'hit_rate_limit',
  'purge_old_rate_limits',
  'erase_lead_personal_data',
]);

export interface SecurityAuditEvaluation {
  ok: boolean;
  violations: string[];
}

function normalizeRoles(roles: string[] | string): string[] {
  if (Array.isArray(roles)) return roles.map((r) => r.toLowerCase());
  const cleaned = roles.replace(/^\{|\}$/g, '').trim();
  if (!cleaned) return [];
  return cleaned.split(',').map((r) => r.trim().toLowerCase());
}

export function evaluateSecurityAuditReport(
  report: SecurityAuditReport
): SecurityAuditEvaluation {
  const violations: string[] = [];

  for (const table of report.tables) {
    if (!table.rls_enabled) {
      violations.push(`Table public.${table.table_name} does not have RLS enabled.`);
    }

    for (const pol of table.policies ?? []) {
      const roles = normalizeRoles(pol.roles);
      const isCatalogPublicReadOnly =
        table.table_name === 'plans' &&
        pol.command === 'SELECT' &&
        roles.every((r) => r === 'anon' || r === 'authenticated') &&
        !pol.has_with_check;

      if (!isCatalogPublicReadOnly && (roles.includes('anon') || roles.includes('public'))) {
        violations.push(
          `Policy "${pol.policy_name}" on public.${table.table_name} grants access to anon/public.`
        );
      }
      if ((pol.command === 'INSERT' || pol.command === 'ALL') && !pol.has_with_check) {
        violations.push(
          `Policy "${pol.policy_name}" (${pol.command}) on public.${table.table_name} is missing WITH CHECK.`
        );
      }
      if (pol.command === 'UPDATE' && (!pol.has_using || !pol.has_with_check)) {
        violations.push(
          `Policy "${pol.policy_name}" (UPDATE) on public.${table.table_name} must define both USING and WITH CHECK.`
        );
      }
    }
  }

  for (const fn of report.functions) {
    if (fn.security_definer && !fn.has_pinned_search_path) {
      violations.push(
        `SECURITY DEFINER function public.${fn.signature} lacks a pinned search_path.`
      );
    }

    if (
      SERVER_ONLY_RPC_NAMES.has(fn.function_name) &&
      (fn.public_execute || fn.anon_execute || fn.authenticated_execute)
    ) {
      violations.push(
        `Server-only function public.${fn.signature} allows EXECUTE from public/anon/authenticated.`
      );
    }
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}
