import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSafeRedirectPath } from '@/lib/validation/auth';

const VALID_OTP_TYPES: ReadonlySet<EmailOtpType> = new Set([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

// Exchanges Supabase email confirmation or password recovery tokens for a cookie session.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const callbackError = searchParams.get('error');
  const errorCode = searchParams.get('error_code');
  const errorDescription = searchParams.get('error_description');
  const safeNext = getSafeRedirectPath(searchParams.get('next'), '/app');

  if (callbackError || errorCode) {
    console.error('[auth:callback] Supabase callback error', {
      error: callbackError,
      code: errorCode,
      message: errorDescription,
    });
  }

  const supabase = await createClient();

  let authenticated = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error('[auth:callback] Code exchange failed', {
        code: error.code ?? null,
        status: error.status ?? null,
        message: error.message,
      });
    } else {
      authenticated = true;
    }
  } else if (tokenHash && type && VALID_OTP_TYPES.has(type as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      type: type as EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) {
      console.error('[auth:callback] OTP verification failed', {
        code: error.code ?? null,
        status: error.status ?? null,
        message: error.message,
      });
    } else {
      authenticated = true;
    }
  }

  if (authenticated) {
    if (safeNext === '/app') {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: membership } = await supabase
          .from('tenant_members')
          .select('id')
          .eq('user_id', user.id)
          .eq('status', 'active')
          .limit(1)
          .maybeSingle();

        if (!membership) {
          return NextResponse.redirect(`${origin}/app/onboarding`);
        }
      }
    }

    return NextResponse.redirect(`${origin}${safeNext}`);
  }

  if (
    safeNext === '/reset-password' ||
    type === 'recovery' ||
    errorCode === 'otp_expired'
  ) {
    return NextResponse.redirect(`${origin}/reset-password?error=expired`);
  }

  return NextResponse.redirect(`${origin}/login?error=confirmation_failed`);
}