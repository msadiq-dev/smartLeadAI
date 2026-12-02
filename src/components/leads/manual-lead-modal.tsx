'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X } from 'lucide-react';
import { createManualLeadAction } from '@/actions/leads';

export function ManualLeadModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [inquiry, setInquiry] = useState('');
  const [consentText, setConsentText] = useState('');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        triggerRef.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus();
    });

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }

      if (e.key !== 'Tab' || !dialogRef.current) return;

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);

      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (e.shiftKey) {
        if (active === first || !dialogRef.current.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialogRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  function resetForm() {
    setName('');
    setPhone('');
    setEmail('');
    setInquiry('');
    setConsentText('');
    setError('');
    setFieldErrors({});
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setFieldErrors({});

    startTransition(async () => {
      const result = await createManualLeadAction({
        name,
        phone,
        email,
        inquiry,
        consentText,
      });

      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      resetForm();
      setOpen(false);
      router.push(`/leads/${result.data.leadId}`);
      router.refresh();
    });
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>Add lead</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-lead-title"
          className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            className="flex h-dvh w-full max-w-none flex-col overflow-hidden bg-white sm:h-auto sm:max-h-[90dvh] sm:max-w-lg sm:rounded-xl sm:border sm:border-slate-200 sm:shadow-xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-100 safe-top-bar pb-3 pt-4 sm:px-6">
              <h2 id="manual-lead-title" className="text-lg font-bold text-slate-900">
                Add manual lead
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close modal"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto overscroll-contain px-4 py-4 safe-bottom-pad sm:px-6 sm:pb-6"
            >
              <div className="space-y-4">
                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 wrap-anywhere"
                  >
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="ml-name" className="block text-sm font-medium text-slate-700">
                    Full name <span className="text-red-600">*</span>
                  </label>
                  <input
                    ref={nameInputRef}
                    id="ml-name"
                    type="text"
                    enterKeyHint="next"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Usman Tariq"
                    className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                  {fieldErrors.name && (
                    <p className="mt-1 text-xs text-red-700">{fieldErrors.name}</p>
                  )}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label htmlFor="ml-email" className="block text-sm font-medium text-slate-700">
                      Email <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="ml-email"
                      type="email"
                      inputMode="email"
                      enterKeyHint="next"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="buyer@example.com"
                      className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                    {fieldErrors.email && (
                      <p className="mt-1 text-xs text-red-700">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="ml-phone" className="block text-sm font-medium text-slate-700">
                      Phone / WhatsApp (optional)
                    </label>
                    <input
                      id="ml-phone"
                      type="tel"
                      inputMode="tel"
                      enterKeyHint="next"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0300-1234567"
                      className="mt-1.5 block w-full min-h-11 rounded-lg border border-slate-300 px-3.5 py-2 text-base md:text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                    {fieldErrors.phone && (
                      <p className="mt-1 text-xs text-red-700">{fieldErrors.phone}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="ml-inquiry" className="block text-sm font-medium text-slate-700">
                    Inquiry details <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="ml-inquiry"
                    rows={3}
                    required
                    value={inquiry}
                    onChange={(e) => setInquiry(e.target.value)}
                    placeholder="Looking for 10 marla house in Bahria Town..."
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base md:text-sm text-slate-900 leading-relaxed focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                  {fieldErrors.inquiry && (
                    <p className="mt-1 text-xs text-red-700">{fieldErrors.inquiry}</p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <label
                    htmlFor="ml-consent-text"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Consent note (optional)
                  </label>
                  <input
                    id="ml-consent-text"
                    type="text"
                    enterKeyHint="done"
                    value={consentText}
                    onChange={(e) => setConsentText(e.target.value)}
                    placeholder="Caller requested property details on WhatsApp"
                    className="mt-1 block w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base md:text-sm text-slate-900"
                  />
                  {fieldErrors.consentText && (
                    <p className="mt-1 text-xs text-red-700">{fieldErrors.consentText}</p>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-end">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {isPending ? 'Saving...' : 'Save lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
