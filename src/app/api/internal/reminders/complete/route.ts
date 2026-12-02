import { NextResponse, type NextRequest } from 'next/server';
import {
  handleInternalCompleteReminder,
  isInternalBearerAuthorized,
} from '@/lib/reminders/internal-handler';

export const dynamic = 'force-dynamic';

const MAX_INTERNAL_BODY_BYTES = 16 * 1024;

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!isInternalBearerAuthorized(authHeader)) {
      return NextResponse.json(
        { ok: false, error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const declaredLen = Number(request.headers.get('content-length') ?? 0);
    if (Number.isFinite(declaredLen) && declaredLen > MAX_INTERNAL_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'Request payload is too large.' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    let rawBody: unknown = {};
    try {
      const text = await request.text();
      if (Buffer.byteLength(text, 'utf8') > MAX_INTERNAL_BODY_BYTES) {
        return NextResponse.json(
          { ok: false, error: 'Request payload is too large.' },
          { status: 413, headers: { 'Cache-Control': 'no-store' } }
        );
      }
      rawBody = text.trim() ? JSON.parse(text) : {};
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Invalid JSON request body.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const res = await handleInternalCompleteReminder({
      authorizationHeader: authHeader,
      rawBody,
    });

    return NextResponse.json(res.body, {
      status: res.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Internal server error.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
