'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, ExternalLink } from 'lucide-react';
import { updatePublicFormAction } from '@/actions/forms';
import type { PublicFormSettings, TenantRole } from '@/types/database';

export function PublicFormSettingsCard({
  form,
  hostedUrl,
  userRole,
}: {
  form: PublicFormSettings;
  hostedUrl: string;
  userRole: TenantRole;
}) {
  const router = useRouter();
  const [active, setActive] = useState(form.active);
  const [originsText, setOriginsText] = useState(form.allowedOrigins.join('\n'));
  const [successMessage, setSuccessMessage] = useState(form.successMessage ?? '');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const canManage = userRole === 'owner' || userRole === 'admin';

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(hostedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Unable to copy URL to clipboard.' });
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      const res = await updatePublicFormAction({
        formId: form.id,
        active,
        allowedOriginsText: originsText,
        successMessage,
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.error });
        return;
      }

      setActive(res.data.active);
      setOriginsText(res.data.allowedOrigins.join('\n'));
      setSuccessMessage(res.data.successMessage ?? '');
      setFeedback({ type: 'ok', text: 'Public form settings updated.' });
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">Hosted inquiry link</h2>
        <p className="mt-1 text-sm text-slate-600">
          Share this direct link on your website, WhatsApp bio, or social profiles. Submissions are
          protected by Cloudflare Turnstile and rate limiting.
        </p>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            readOnly
            aria-label="Hosted public form URL"
            value={hostedUrl}
            className="block w-full min-h-11 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 font-mono text-base md:text-xs text-slate-800"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copy URL</span>
                </>
              )}
            </button>
            <a
              href={`/f/${form.publicKey}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <span>Open</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">Form availability & origins</h2>

        {feedback && (
          <div
            role="status"
            className={`mt-4 wrap-anywhere rounded-lg border px-3.5 py-2.5 text-sm ${
              feedback.type === 'ok'
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleSave} className="mt-4 space-y-5">
          <label
            htmlFor="form-active-toggle"
            className="flex min-h-11 cursor-pointer items-start gap-3 py-1"
          >
            <input
              id="form-active-toggle"
              type="checkbox"
              checked={active}
              disabled={!canManage || isPending}
              onChange={(e) => setActive(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
            />
            <span>
              <span className="block text-sm font-medium text-slate-900">
                Accepting new submissions
              </span>
              <span className="block text-xs text-slate-500">
                When paused, visitors opening the form link see a generic unavailable message.
              </span>
            </span>
          </label>

          <div>
            <label htmlFor="form-allowed-origins" className="block text-sm font-medium text-slate-700">
              Allowed request origins (optional, one per line)
            </label>
            <textarea
              id="form-allowed-origins"
              rows={4}
              disabled={!canManage || isPending}
              value={originsText}
              onChange={(e) => setOriginsText(e.target.value)}
              placeholder={'https://your-app.vercel.app\nhttp://localhost:3000'}
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-base md:text-xs text-slate-900 disabled:bg-slate-50 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
            <p className="mt-1 text-xs text-slate-500">
              Leave blank to allow submissions from the hosted page anywhere, or restrict to
              specific origins (remember to include your own app origin if set).
            </p>
          </div>

          <div>
            <label htmlFor="form-success-message" className="block text-sm font-medium text-slate-700">
              Confirmation message (optional)
            </label>
            <input
              id="form-success-message"
              type="text"
              maxLength={500}
              disabled={!canManage || isPending}
              value={successMessage}
              onChange={(e) => setSuccessMessage(e.target.value)}
              placeholder="Thank you for reaching out. Our team will respond shortly."
              className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-base md:text-sm text-slate-900 disabled:bg-slate-50 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          {canManage ? (
            <button
              type="submit"
              disabled={isPending}
              className="min-h-11 w-full sm:w-auto rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {isPending ? 'Saving...' : 'Save form settings'}
            </button>
          ) : (
            <p className="text-xs text-slate-500">
              Only workspace owners or admins can modify form availability or allowed origins.
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
