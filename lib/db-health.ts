import 'server-only';
import { getSafeErrorMessage } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';

export interface DbHealthCheck {
  id: 'signed_in' | 'profile_row' | 'dashboard_stats_rpc';
  label: string;
  ok: boolean;
  detail: string;
}

export interface DbHealthReport {
  allPassed: boolean;
  checks: DbHealthCheck[];
}

// Runs three read-only checks against Supabase using the signed-in user's cookie session (RLS active).
export async function runDbHealthChecks(): Promise<DbHealthReport> {
  const checks: DbHealthCheck[] = [];

  let supabase: Awaited<ReturnType<typeof createClient>>;
  try {
    supabase = await createClient();
  } catch (err) {
    const msg = getSafeErrorMessage(err);
    return {
      allPassed: false,
      checks: [
        {
          id: 'signed_in',
          label: 'Signed-in session',
          ok: false,
          detail: 'Supabase environment variables are not configured.',
        },
        {
          id: 'profile_row',
          label: 'Select own row from profiles',
          ok: false,
          detail: msg,
        },
        {
          id: 'dashboard_stats_rpc',
          label: "Call rpc('dashboard_stats') with random UUID",
          ok: false,
          detail: msg,
        },
      ],
    };
  }

  // (a) Verify user session is active.
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    checks.push({
      id: 'signed_in',
      label: 'Signed-in session',
      ok: false,
      detail: 'Not signed in. Sign in first to run health checks.',
    });
    checks.push({
      id: 'profile_row',
      label: 'Select own row from profiles',
      ok: false,
      detail: 'Skipped because no user is signed in.',
    });
    checks.push({
      id: 'dashboard_stats_rpc',
      label: "Call rpc('dashboard_stats') with random UUID",
      ok: false,
      detail: 'Skipped because no user is signed in.',
    });
    return { allPassed: false, checks };
  }

  checks.push({
    id: 'signed_in',
    label: 'Signed-in session',
    ok: true,
    detail: `Signed in as ${user.email ?? user.id}`,
  });

  // (b) Verify trigger/RLS allows selecting the signed-in user's profile row.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, display_name, is_super_admin')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    checks.push({
      id: 'profile_row',
      label: 'Select own row from profiles',
      ok: false,
      detail: getSafeErrorMessage(profileError),
    });
  } else if (!profile) {
    checks.push({
      id: 'profile_row',
      label: 'Select own row from profiles',
      ok: false,
      detail: 'No matching row found in profiles for your user ID.',
    });
  } else {
    checks.push({
      id: 'profile_row',
      label: 'Select own row from profiles',
      ok: true,
      detail: `Profile row found (${profile.display_name || 'no display name'}).`,
    });
  }

  // (c) Verify dashboard_stats RPC runs cleanly without error for a random tenant UUID.
  const randomUuid = crypto.randomUUID();
  const { error: rpcError } = await supabase.rpc('dashboard_stats', {
    p_tenant: randomUuid,
  });

  if (rpcError) {
    checks.push({
      id: 'dashboard_stats_rpc',
      label: "Call rpc('dashboard_stats') with random UUID",
      ok: false,
      detail: getSafeErrorMessage(rpcError),
    });
  } else {
    checks.push({
      id: 'dashboard_stats_rpc',
      label: "Call rpc('dashboard_stats') with random UUID",
      ok: true,
      detail: 'dashboard_stats executed without error.',
    });
  }

  return {
    allPassed: checks.every((check) => check.ok),
    checks,
  };
}
