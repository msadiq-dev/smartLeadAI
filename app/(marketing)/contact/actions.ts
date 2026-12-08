'use server';

import { headers } from 'next/headers';
import { getEmailSenderConfig, getMailTransport } from '@/lib/email/transport';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  contactFormSchema,
  stripHeaderControlChars,
  type ContactFormInput,
} from '@/lib/validation/contact';

const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function extractIpFromHeaders(headerStore: Headers): string {
  const vercelIp = headerStore.get('x-vercel-forwarded-for')?.split(',').pop()?.trim();
  if (vercelIp) return vercelIp;

  const cfIp = headerStore.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;

  const realIp = headerStore.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const forwardedFor = headerStore.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost;
  }

  return 'unknown';
}

async function verifyTurnstile(
  token: string,
  ip: string
): Promise<{ ok: boolean; missingConfig?: boolean }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { ok: false, missingConfig: true };
  }

  try {
    const formData = new URLSearchParams({
      secret,
      response: token,
    });
    if (ip !== 'unknown') {
      formData.set('remoteip', ip);
    }

    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formData.toString(),
      cache: 'no-store',
    });

    if (!res.ok) {
      return { ok: false };
    }

    const payload = (await res.json()) as { success?: boolean };
    return { ok: payload.success === true };
  } catch {
    return { ok: false };
  }
}

export async function submitContactAction(
  input: ContactFormInput
): Promise<{ ok: boolean; message: string }> {
  const parsed = contactFormSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ?? 'Please check the form fields.',
    };
  }

  // Silently accept honeypot submissions so automated bots do not probe further.
  if (parsed.data.companyWebsite.trim().length > 0) {
    return {
      ok: true,
      message: 'Thank you. Your message has been sent to our team.',
    };
  }

  if (!parsed.data.turnstileToken) {
    return {
      ok: false,
      message: 'Please complete the security check before submitting.',
    };
  }

  const headerStore = await headers();
  const ip = extractIpFromHeaders(headerStore);

  const turnstile = await verifyTurnstile(parsed.data.turnstileToken, ip);
  if (!turnstile.ok) {
    return {
      ok: false,
      message: turnstile.missingConfig
        ? 'Contact form verification is not configured right now. Please message us on WhatsApp.'
        : 'Security verification failed. Please retry the check and submit again.',
    };
  }

  try {
    const admin = createAdminClient();
    const { data: withinLimit, error: rateLimitError } = await admin.rpc(
      'hit_rate_limit',
      {
        p_key: `contact:${ip}`,
        p_max: 5,
        p_window_seconds: 600,
      }
    );

    if (rateLimitError) {
      return {
        ok: false,
        message: 'Could not process your request right now. Please try again.',
      };
    }

    if (withinLimit === false) {
      return {
        ok: false,
        message:
          'Too many messages sent recently. Please wait a few minutes or message us on WhatsApp.',
      };
    }
  } catch {
    return {
      ok: false,
      message: 'Could not verify request rate limit. Please try again later.',
    };
  }

  try {
    const { fromAddress, fromName } = getEmailSenderConfig();
    const ownerEmail =
      process.env.PLATFORM_OWNER_EMAIL?.trim() || fromAddress;
    const transport = getMailTransport();

    const safeName = stripHeaderControlChars(parsed.data.name);
    const safeEmail = stripHeaderControlChars(parsed.data.email);
    const safePhone = stripHeaderControlChars(parsed.data.phone || 'Not provided');
    const safeCompany = stripHeaderControlChars(
      parsed.data.company || 'Not provided'
    );

    const textBody = [
      'New website contact inquiry for SmartLead AI',
      '',
      `Name: ${safeName}`,
      `Email: ${safeEmail}`,
      `Phone / WhatsApp: ${safePhone}`,
      `Agency / Business: ${safeCompany}`,
      '',
      'Message:',
      parsed.data.message,
    ].join('\n');

    const safeFromName = stripHeaderControlChars(fromName) || 'SmartLead AI';
    await transport.sendMail({
      from: {
        name: safeFromName,
        address: fromAddress,
      },
      to: ownerEmail,
      replyTo: {
        name: safeName || 'Website visitor',
        address: safeEmail,
      },
      subject: `[SmartLead AI Contact] ${safeName}`,
      text: textBody,
    });

    return {
      ok: true,
      message:
        'Thank you for reaching out. Our team has received your inquiry and will reply shortly.',
    };
  } catch {
    return {
      ok: false,
      message:
        'Email delivery is temporarily unavailable. Please reach out via WhatsApp or try again shortly.',
    };
  }
}
