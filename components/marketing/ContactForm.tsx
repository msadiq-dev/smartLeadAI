'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Send } from 'lucide-react';
import { submitContactAction } from '@/app/(marketing)/contact/actions';
import { TurnstileWidget } from '@/components/forms/TurnstileWidget';
import { contactFormSchema } from '@/lib/validation/contact';

export function ContactForm() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [message, setMessage] = useState('');
  const [companyWebsite, setCompanyWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetTrigger, setResetTrigger] = useState(0);

  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    setErrorMessage(null);
    setSuccessMessage(null);

    const parsed = contactFormSchema.safeParse({
      name,
      email,
      phone,
      company,
      message,
      turnstileToken,
      companyWebsite,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? 'Please check the form fields.'
      );
      return;
    }

    if (!parsed.data.companyWebsite && !parsed.data.turnstileToken) {
      setErrorMessage('Please complete the verification check before sending.');
      return;
    }

    startTransition(async () => {
      const result = await submitContactAction(parsed.data);

      if (!result.ok) {
        setErrorMessage(result.message);
        setResetTrigger((prev) => prev + 1);
        return;
      }

      setSuccessMessage(result.message);
      setName('');
      setEmail('');
      setPhone('');
      setCompany('');
      setMessage('');
      setCompanyWebsite('');
      setTurnstileToken('');
      setResetTrigger((prev) => prev + 1);
    });
  }

  if (successMessage) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-[#5C6B4E]/35 bg-[#5C6B4E]/10 p-6 text-[#1C1C1A]"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-[#5C6B4E]"
            aria-hidden="true"
          />
          <div className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#1C1C1A]">
              Message received
            </h2>
            <p className="text-sm leading-relaxed text-[#4A4945]">
              {successMessage}
            </p>
            <button
              type="button"
              onClick={() => setSuccessMessage(null)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] transition-colors hover:bg-[#F4EFE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            >
              Send another inquiry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {/* Honeypot field hidden from screen readers and keyboard focus */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
      >
        <label htmlFor="contact-company-website">Website</label>
        <input
          id="contact-company-website"
          name="companyWebsite"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={companyWebsite}
          onChange={(e) => setCompanyWebsite(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="contact-name"
            className="block text-sm font-medium text-[#1C1C1A]"
          >
            Full name{' '}
            <span className="text-[#C4552D]" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="contact-name"
            name="name"
            type="text"
            required
            maxLength={120}
            autoComplete="name"
            placeholder="e.g. Usman Tariq"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isPending}
            className="mt-1.5 block min-h-[44px] w-full rounded-md border border-[#1C1C1A]/25 bg-[#FAF7F2]/60 px-3.5 py-2.5 text-base text-[#1C1C1A] placeholder:text-[#575651]/70 focus:border-[#C4552D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C4552D]/20 sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="contact-email"
            className="block text-sm font-medium text-[#1C1C1A]"
          >
            Work email{' '}
            <span className="text-[#C4552D]" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="contact-email"
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            inputMode="email"
            placeholder="you@agency.pk"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isPending}
            className="mt-1.5 block min-h-[44px] w-full rounded-md border border-[#1C1C1A]/25 bg-[#FAF7F2]/60 px-3.5 py-2.5 text-base text-[#1C1C1A] placeholder:text-[#575651]/70 focus:border-[#C4552D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C4552D]/20 sm:text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="contact-phone"
            className="block text-sm font-medium text-[#1C1C1A]"
          >
            WhatsApp / Phone <span className="text-xs text-[#575651]">(optional)</span>
          </label>
          <input
            id="contact-phone"
            name="phone"
            type="tel"
            maxLength={40}
            autoComplete="tel"
            inputMode="tel"
            placeholder="0300 1234567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={isPending}
            className="mt-1.5 block min-h-[44px] w-full rounded-md border border-[#1C1C1A]/25 bg-[#FAF7F2]/60 px-3.5 py-2.5 text-base text-[#1C1C1A] placeholder:text-[#575651]/70 focus:border-[#C4552D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C4552D]/20 sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="contact-company"
            className="block text-sm font-medium text-[#1C1C1A]"
          >
            Agency / Business <span className="text-xs text-[#575651]">(optional)</span>
          </label>
          <input
            id="contact-company"
            name="company"
            type="text"
            maxLength={120}
            autoComplete="organization"
            placeholder="e.g. Crescent Associates"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            disabled={isPending}
            className="mt-1.5 block min-h-[44px] w-full rounded-md border border-[#1C1C1A]/25 bg-[#FAF7F2]/60 px-3.5 py-2.5 text-base text-[#1C1C1A] placeholder:text-[#575651]/70 focus:border-[#C4552D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C4552D]/20 sm:text-sm"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="contact-message"
          className="block text-sm font-medium text-[#1C1C1A]"
        >
          How can we help?{' '}
          <span className="text-[#C4552D]" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={4}
          maxLength={3000}
          placeholder="Tell us about your team size, monthly inquiry volume, or pilot pricing question..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          disabled={isPending}
          className="mt-1.5 block w-full rounded-md border border-[#1C1C1A]/25 bg-[#FAF7F2]/60 px-3.5 py-2.5 text-base leading-relaxed text-[#1C1C1A] placeholder:text-[#575651]/70 focus:border-[#C4552D] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C4552D]/20 sm:text-sm"
        />
      </div>

      <TurnstileWidget
        onTokenChange={setTurnstileToken}
        resetTrigger={resetTrigger}
      />

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#C4552D] px-5 py-3 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{isPending ? 'Sending message…' : 'Send message'}</span>
      </button>
    </form>
  );
}
