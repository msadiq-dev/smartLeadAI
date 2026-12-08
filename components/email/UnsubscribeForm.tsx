'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, MailX } from 'lucide-react';
import { getMessages, isRtlLocale, type Locale } from '@/lib/i18n';

interface UnsubscribeFormProps {
  token: string;
  locale?: Locale;
}

export function UnsubscribeForm({
  token,
  locale = 'en',
}: UnsubscribeFormProps) {
  const messages = getMessages(locale).unsubscribe;
  const rtl = isRtlLocale(locale);

  const [status, setStatus] = useState<
    'idle' | 'submitting' | 'success' | 'error'
  >('idle');
  const [message, setMessage] = useState('');

  async function handleConfirm() {
    if (!token || status === 'submitting') return;
    setStatus('submitting');
    setMessage('');

    try {
      const response = await fetch('/api/email/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) {
        setStatus('error');
        setMessage(data.error || messages.errorFallback);
        return;
      }

      setStatus('success');
      setMessage(data.message || messages.successFallback);
    } catch {
      setStatus('error');
      setMessage(messages.networkError);
    }
  }

  if (!token) {
    return (
      <div
        role="alert"
        dir={rtl ? 'rtl' : 'ltr'}
        className="rounded-lg border border-red-200 bg-red-50 p-4 text-start text-sm text-red-800"
      >
        {messages.missingTokenError}
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div
        role="status"
        dir={rtl ? 'rtl' : 'ltr'}
        className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-start text-sm text-emerald-900"
      >
        <div className="flex items-start gap-2.5">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">{messages.successTitle}</p>
            <p className="mt-1 text-emerald-800">{message}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="space-y-4 text-start">
      <p className="text-sm leading-relaxed text-slate-600">{messages.prompt}</p>

      {status === 'error' && message && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          {message}
        </div>
      )}

      <button
        type="button"
        onClick={handleConfirm}
        disabled={status === 'submitting'}
        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
      >
        {status === 'submitting' ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <MailX className="h-4 w-4" aria-hidden="true" />
        )}
        <span>
          {status === 'submitting'
            ? messages.submittingButton
            : messages.submitButton}
        </span>
      </button>
    </div>
  );
}
