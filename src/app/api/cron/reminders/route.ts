import { NextResponse, type NextRequest } from 'next/server';
import { getN8nInternalApiSecret } from '@/lib/env.server';
import { verifyCronBearerToken } from '@/lib/security/cron-auth';
import { runDueRemindersCronBatch } from '@/lib/reminders/cron-service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function handleRemindersCron(request: NextRequest) {
  try {
    let expectedSecret: string;
    try {
      expectedSecret = getN8nInternalApiSecret();
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const authHeader = request.headers.get('authorization');
    if (!verifyCronBearerToken(authHeader, expectedSecret)) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const result = await runDueRemindersCronBatch({ batchSize: 25 });
    return NextResponse.json(
      {
        ok: true,
        claimed: result.claimed,
        done: result.done,
        cancelled: result.cancelled,
        failed: result.failed,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Cron batch execution failed.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleRemindersCron(request);
}

export async function GET(request: NextRequest) {
  return handleRemindersCron(request);
}
