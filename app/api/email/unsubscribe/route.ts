import { NextResponse, type NextRequest } from 'next/server';
import { verifyUnsubscribeToken } from '@/lib/email/unsubscribe';
import { createAdminClient } from '@/lib/supabase/admin';
import { unsubscribeRequestSchema } from '@/lib/validation/email';

export const runtime = 'nodejs';

// GET never leaks tenant/email details or mutates state; it redirects safely to the confirmation page.
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('t')?.trim() ?? '';
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  let baseOrigin = request.nextUrl.origin;
  if (configuredSiteUrl) {
    try {
      const parsed = new URL(configuredSiteUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        baseOrigin = parsed.origin;
      }
    } catch {
      // Fallback to request.nextUrl.origin.
    }
  }
  const target = new URL('/unsubscribe', baseOrigin);
  if (token) {
    target.searchParams.set('t', token);
  }
  return NextResponse.redirect(target, { status: 307 });
}

async function extractTokenFromPost(request: NextRequest): Promise<string> {
  const queryToken = request.nextUrl.searchParams.get('t')?.trim();
  const contentType = request.headers.get('content-type') ?? '';

  if (contentType.includes('application/json')) {
    try {
      const body = (await request.json()) as Record<string, unknown>;
      if (typeof body.token === 'string' && body.token.trim()) {
        return body.token.trim();
      }
      if (typeof body.t === 'string' && body.t.trim()) {
        return body.t.trim();
      }
    } catch {
      return queryToken ?? '';
    }
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    try {
      const text = await request.text();
      const params = new URLSearchParams(text);
      const formToken = params.get('token')?.trim() || params.get('t')?.trim();
      if (formToken) return formToken;
    } catch {
      return queryToken ?? '';
    }
  }

  return queryToken ?? '';
}

export async function POST(request: NextRequest) {
  const rawToken = await extractTokenFromPost(request);
  const parsed = unsubscribeRequestSchema.safeParse({ token: rawToken });
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'This unsubscribe link is invalid or incomplete.' },
      { status: 400 }
    );
  }

  const verified = verifyUnsubscribeToken(parsed.data.token);
  if (!verified) {
    return NextResponse.json(
      { ok: false, error: 'This unsubscribe link is invalid or has expired.' },
      { status: 400 }
    );
  }

  const admin = createAdminClient();

  // Insert suppression using admin client; the DB trigger marks matching leads unsubscribed and cancels jobs.
  const { error } = await admin.from('email_suppressions').insert({
    tenant_id: verified.tenantId,
    email: verified.email,
    reason: 'unsubscribed',
  });

  // Treat duplicate suppression (23505) as an idempotent success so repeated clicks succeed cleanly.
  if (error && error.code !== '23505') {
    return NextResponse.json(
      { ok: false, error: 'Could not process your unsubscribe request right now.' },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      message: 'You have been unsubscribed from future emails.',
    },
    { status: 200 }
  );
}
