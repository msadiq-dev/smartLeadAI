import { NextResponse, type NextRequest } from 'next/server';
import { handlePaymentWebhook } from '@/lib/billing/webhook-handler';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const result = await handlePaymentWebhook(request);
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to process payment webhook.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
