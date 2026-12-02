'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { CheckCircle2 } from 'lucide-react';
import { ConsentNotice } from '@/components/public-form/consent-notice';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

export function PublicInquiryForm({
  publicKey,
  businessName = 'this business',
  turnstileSiteKey,
  successMessage,
}: {
  publicKey: string;
  businessName?: string;
  turnstileSiteKey: string | null;
  successMessage?: string | null;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [inquiry, setInquiry] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'ur' | 'roman_ur' | ''>('');
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [referenceCode, setReferenceCode] = useState<string | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  function renderTurnstileWidget() {
    if (!turnstileSiteKey || !turnstileContainerRef.current || !window.turnstile) return;
    if (widgetIdRef.current) return;

    widgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      callback: (token: string) => setTurnstileToken(token),
      'expired-callback': () => setTurnstileToken(''),
      'error-callback': () => setTurnstileToken(''),
    });
  }

  useEffect(() => {
    renderTurnstileWidget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnstileSiteKey]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    if (!turnstileToken) {
      setError('Please complete the verification check before submitting.');
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch('/api/public/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          publicKey,
          name,
          email,
          phone,
          inquiry,
          preferredLanguage,
          consent,
          turnstileToken,
          website: honeypot,
        }),
      });

      const data = (await res.json()) as
        | { ok: true; referenceCode: string }
        | { ok: false; error: string; fieldErrors?: Record<string, string> };

      if (!res.ok || !data.ok) {
        setError(!data.ok ? data.error : 'Unable to submit inquiry.');
        if (!data.ok && data.fieldErrors) {
          setFieldErrors(data.fieldErrors);
        }
        if (window.turnstile && widgetIdRef.current) {
          window.turnstile.reset(widgetIdRef.current);
          setTurnstileToken('');
        }
        setSubmitting(false);
        return;
      }

      setReferenceCode(data.referenceCode);
    } catch {
      setError('Network error while submitting inquiry. Please try again.');
      setSubmitting(false);
    }
  }

  if (referenceCode) {
    return (
      <div className="py-4 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-teal-700" aria-hidden="true" />
        <h2 className="mt-4 text-xl font-bold text-slate-900">Inquiry received</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {successMessage?.trim()
            ? successMessage
            : 'Thank you for reaching out. Our team has received your message and will respond shortly.'}
        </p>
        <p className="mt-4 font-mono text-xs text-slate-500">
          Reference: {referenceCode}
        </p>
      </div>
    );
  }

  return (
    <>
      {turnstileSiteKey && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={renderTurnstileWidget}
        />
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {/* Hidden honeypot field */}
        <div className="sr-only" aria-hidden="true">
          <label htmlFor="pf-website">Leave this field blank</label>
          <input
            id="pf-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="pf-name" className="block text-sm font-medium text-slate-700">
            Full name <span className="text-red-600">*</span>
          </label>
          <input
            id="pf-name"
            type="text"
            enterKeyHint="next"
            required
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Bilal Ahmed"
            className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.name}</p>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="pf-email" className="block text-sm font-medium text-slate-700">
              Email address <span className="text-red-600">*</span>
            </label>
            <input
              id="pf-email"
              type="email"
              inputMode="email"
              enterKeyHint="next"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              aria-describedby="pf-contact-hint"
              className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label htmlFor="pf-phone" className="block text-sm font-medium text-slate-700">
              Phone / WhatsApp (optional)
            </label>
            <input
              id="pf-phone"
              type="tel"
              inputMode="tel"
              enterKeyHint="next"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0300-1234567 or +92..."
              aria-describedby="pf-contact-hint"
              className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            {fieldErrors.phone && (
              <p className="mt-1 text-xs text-red-700">{fieldErrors.phone}</p>
            )}
          </div>
        </div>
        <p id="pf-contact-hint" className="text-xs text-slate-500">
          Your email address is required so our team can send your response.
        </p>

        <div>
          <label htmlFor="pf-language" className="block text-sm font-medium text-slate-700">
            Preferred reply language (optional)
          </label>
          <select
            id="pf-language"
            value={preferredLanguage}
            onChange={(e) =>
              setPreferredLanguage(e.target.value as 'en' | 'ur' | 'roman_ur' | '')
            }
            className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          >
            <option value="">Same as my message</option>
            <option value="en">English</option>
            <option value="roman_ur">Roman Urdu</option>
            <option value="ur">Urdu Script (اردو)</option>
          </select>
        </div>

        <div>
          <label htmlFor="pf-inquiry" className="block text-sm font-medium text-slate-700">
            How can we help? <span className="text-red-600">*</span>
          </label>
          <textarea
            id="pf-inquiry"
            rows={4}
            required
            dir={preferredLanguage === 'ur' ? 'rtl' : 'ltr'}
            value={inquiry}
            onChange={(e) => setInquiry(e.target.value)}
            placeholder="Share the property location, plot size, budget range, or question..."
            className={`mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 ${
              preferredLanguage === 'ur' ? 'urdu-text py-3' : 'leading-relaxed'
            }`}
          />
          {fieldErrors.inquiry && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.inquiry}</p>
          )}
        </div>

        <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <label htmlFor="pf-consent" className="flex min-h-11 items-start gap-3 cursor-pointer py-1">
            <input
              id="pf-consent"
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <span className="text-xs leading-relaxed text-slate-700">
              I consent to {businessName} storing my contact details and contacting me regarding
              this inquiry.
            </span>
          </label>
          <ConsentNotice businessName={businessName} />
          {fieldErrors.consent && (
            <p className="mt-1.5 text-xs text-red-700">{fieldErrors.consent}</p>
          )}
        </div>

        <div className="max-w-full">
          {turnstileSiteKey ? (
            <div className="turnstile-shell">
              <div ref={turnstileContainerRef} className="min-h-16" />
            </div>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Turnstile verification is not configured.
            </p>
          )}
          {fieldErrors.turnstileToken && (
            <p className="mt-1 text-xs text-red-700">{fieldErrors.turnstileToken}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || !turnstileSiteKey}
          className="w-full min-h-11 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          {submitting ? 'Submitting inquiry...' : 'Send inquiry'}
        </button>
      </form>
    </>
  );
}
