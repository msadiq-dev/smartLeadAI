import { NextResponse, type NextRequest } from 'next/server';
import { handleInviteWorkspaceMember } from '@/lib/workspace/invite-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request body.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const result = await handleInviteWorkspaceMember({ rawBody });
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to send workspace invitation right now.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
