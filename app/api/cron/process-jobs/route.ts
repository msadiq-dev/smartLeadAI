import { NextResponse, type NextRequest } from 'next/server';
import {
  processClaimedJob,
  type ClaimedAutomationJob,
} from '@/lib/jobs/handlers';
import { truncateJobError, verifyBearerSecret } from '@/lib/jobs/rules';
import { createAdminClient } from '@/lib/supabase/admin';

// Note: Vercel Hobby plan may limit cron frequency, verify; fallback is Supabase pg_cron with pg_net.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  if (!verifyBearerSecret(authHeader, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const { data: claimedData, error: claimError } = await admin.rpc(
    'claim_due_jobs',
    { p_limit: 20 }
  );

  if (claimError) {
    return NextResponse.json(
      { ok: false, error: 'Failed to claim due automation jobs.' },
      { status: 500 }
    );
  }

  const jobs: ClaimedAutomationJob[] = Array.isArray(claimedData)
    ? claimedData
    : [];

  let succeeded = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      await processClaimedJob(admin, job);
      await admin.rpc('finish_job', {
        p_job: job.id,
        p_ok: true,
        p_error: null,
      });
      succeeded += 1;
    } catch (err) {
      failed += 1;
      const safeError = truncateJobError(err);
      await admin.rpc('finish_job', {
        p_job: job.id,
        p_ok: false,
        p_error: safeError,
      });
    }
  }

  // Clean up rate_limits entries older than 24 hours at the end of each worker run.
  const oneDayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  await admin.from('rate_limits').delete().lt('window_start', oneDayAgoIso);

  return NextResponse.json(
    {
      ok: true,
      claimed: jobs.length,
      succeeded,
      failed,
    },
    { status: 200 }
  );
}
