'use client';

import { useEffect, useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, X } from 'lucide-react';
import { createManualLeadAction } from '@/app/app/leads/actions';
import { useToast } from '@/components/ui/ToastProvider';
import { LEAD_LANGUAGE_OPTIONS } from '@/lib/leads/constants';
import { normalizePhoneToE164PK } from '@/lib/validation/intake';
import { createManualLeadSchema } from '@/lib/validation/leads';

const SOURCE_OPTIONS = [
  { value: 'manual', label: 'Manual entry' },
  { value: 'call', label: 'Phone call' },
  { value: 'walk-in', label: 'Walk-in' },
] as const;

const CONSENT_OPTIONS = [
  { value: 'verbal', label: 'Verbal consent' },
  { value: 'other', label: 'Other permitted basis' },
  { value: 'imported_with_consent', label: 'Imported with consent' },
] as const;

export function NewLeadDialog() {
  const router = useRouter();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [inquiry, setInquiry] = useState('');
  const [sourceDetail, setSourceDetail] = useState<'manual' | 'call' | 'walk-in'>('manual');
  const [consentBasis, setConsentBasis] = useState<'verbal' | 'other' | 'imported_with_consent'>('verbal');
  const [language, setLanguage] = useState('');

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !isPending) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, isPending]);

  function resetForm() {
    setName('');
    setEmail('');
    setPhone('');
    setInquiry('');
    setSourceDetail('manual');
    setConsentBasis('verbal');
    setLanguage('');
    setErrorMessage(null);
    setQuotaExceeded(false);
  }

  function handleOpen() {
    resetForm();
    setOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    setErrorMessage(null);
    setQuotaExceeded(false);

    const parsed = createManualLeadSchema.safeParse({
      name,
      email,
      phone,
      inquiry,
      sourceDetail,
      consentBasis,
      language,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? 'Please check the lead details.'
      );
      return;
    }

    const phoneCheck = normalizePhoneToE164PK(parsed.data.phone);
    if (!phoneCheck.ok) {
      setErrorMessage(phoneCheck.error);
      return;
    }

    startTransition(async () => {
      const result = await createManualLeadAction({
        name: parsed.data.name,
        email: parsed.data.email,
        phone: parsed.data.phone,
        inquiry: parsed.data.inquiry,
        sourceDetail: parsed.data.sourceDetail,
        consentBasis: parsed.data.consentBasis,
        language: parsed.data.language,
      });

      if (!result.ok) {
        setErrorMessage(result.message);
        setQuotaExceeded(result.code === 'quota_exceeded');
        showToast(result.message, 'error');
        return;
      }

      showToast(result.message, 'success');
      setOpen(false);
      resetForm();
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>New lead</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-lead-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => {
              if (!isPending) setOpen(false);
            }}
          />

          <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h2
                  id="new-lead-dialog-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  New lead
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Add a lead received by phone, walk-in, or direct message.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isPending) setOpen(false);
                }}
                aria-label="Close dialog"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  <p>{errorMessage}</p>
                  {quotaExceeded && (
                    <Link
                      href="/app/usage"
                      onClick={() => setOpen(false)}
                      className="mt-1.5 inline-block text-xs font-semibold text-red-900 underline underline-offset-2 hover:text-red-950"
                    >
                      Go to Usage &amp; Plan
                    </Link>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="manual-lead-name"
                  className="block text-sm font-medium text-slate-800"
                >
                  Full name <span className="text-red-600">*</span>
                </label>
                <input
                  id="manual-lead-name"
                  type="text"
                  required
                  maxLength={200}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Usman Tariq"
                  className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="manual-lead-email"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Email
                  </label>
                  <input
                    id="manual-lead-email"
                    type="email"
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@example.com"
                    className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="manual-lead-phone"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Phone
                  </label>
                  <input
                    id="manual-lead-phone"
                    type="tel"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0300 1234567"
                    className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="manual-lead-source"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Source
                  </label>
                  <select
                    id="manual-lead-source"
                    value={sourceDetail}
                    onChange={(e) =>
                      setSourceDetail(
                        e.target.value as 'manual' | 'call' | 'walk-in'
                      )
                    }
                    className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {SOURCE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="manual-lead-consent"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Consent basis
                  </label>
                  <select
                    id="manual-lead-consent"
                    value={consentBasis}
                    onChange={(e) =>
                      setConsentBasis(
                        e.target.value as
                          | 'verbal'
                          | 'other'
                          | 'imported_with_consent'
                      )
                    }
                    className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    {CONSENT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="manual-lead-language"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Language
                  </label>
                  <select
                    id="manual-lead-language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                  >
                    <option value="">Not specified</option>
                    {LEAD_LANGUAGE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="manual-lead-inquiry"
                  className="block text-sm font-medium text-slate-800"
                >
                  Inquiry details
                </label>
                <textarea
                  id="manual-lead-inquiry"
                  rows={3}
                  maxLength={5000}
                  value={inquiry}
                  onChange={(e) => setInquiry(e.target.value)}
                  placeholder="What did the prospect ask about?"
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isPending ? 'Saving...' : 'Create lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
