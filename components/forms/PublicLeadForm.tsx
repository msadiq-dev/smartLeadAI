'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { TurnstileWidget } from '@/components/forms/TurnstileWidget';
import { getMessages, isRtlLocale, type Locale } from '@/lib/i18n';
import {
  createPublicIntakeSchema,
  normalizePhoneToE164PK,
  type PreferredLanguage,
} from '@/lib/validation/intake';

interface PublicLeadFormProps {
  formId: string;
  businessName: string;
  locale?: Locale;
}

function renderTemplateParts(
  template: string,
  marker: string
): [string, string] {
  const index = template.indexOf(marker);
  if (index === -1) {
    return [template, ''];
  }
  return [template.slice(0, index), template.slice(index + marker.length)];
}

export function PublicLeadForm({
  formId,
  businessName,
  locale = 'en',
}: PublicLeadFormProps) {
  const messages = getMessages(locale).leadForm;
  const rtl = isRtlLocale(locale);

  const localizedSchema = useMemo(
    () => createPublicIntakeSchema(messages.validation),
    [messages.validation]
  );

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredLanguage, setPreferredLanguage] =
    useState<PreferredLanguage>('');
  const [inquiry, setInquiry] = useState('');
  const [consent, setConsent] = useState(false);
  const [companyWebsite, setCompanyWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetTrigger, setResetTrigger] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  function resetFormForAnother() {
    setName('');
    setEmail('');
    setPhone('');
    setPreferredLanguage('');
    setInquiry('');
    setConsent(false);
    setCompanyWebsite('');
    setTurnstileToken('');
    setErrorMessage(null);
    setSubmitted(false);
    setResetTrigger((prev) => prev + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setErrorMessage(null);

    const parsed = localizedSchema.safeParse({
      formId,
      name,
      email,
      phone,
      inquiry,
      preferredLanguage,
      consent: consent ? true : undefined,
      turnstileToken,
      companyWebsite,
      locale,
    });

    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? messages.errors.generic
      );
      return;
    }

    const phoneCheck = normalizePhoneToE164PK(
      parsed.data.phone,
      messages.validation.phoneInvalid
    );
    if (!phoneCheck.ok) {
      setErrorMessage(phoneCheck.error);
      return;
    }

    if (!parsed.data.companyWebsite && !parsed.data.turnstileToken) {
      setErrorMessage(messages.verification.requiredError);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/leads/intake', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          formId,
          name: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone,
          inquiry: parsed.data.inquiry,
          preferredLanguage: parsed.data.preferredLanguage,
          consent: true,
          turnstileToken: parsed.data.turnstileToken,
          companyWebsite: parsed.data.companyWebsite,
          locale,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!response.ok || !payload.ok) {
        setErrorMessage(payload.error || messages.errors.generic);
        setResetTrigger((prev) => prev + 1);
        return;
      }

      setSubmitted(true);
    } catch {
      setErrorMessage(messages.errors.network);
      setResetTrigger((prev) => prev + 1);
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    const [descBeforeBiz, descAfterBiz] = renderTemplateParts(
      messages.success.descriptionTemplate,
      '{businessName}'
    );

    return (
      <div
        role="status"
        aria-live="polite"
        dir={rtl ? 'rtl' : 'ltr'}
        className="space-y-4 py-4 text-center sm:py-6"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-semibold text-slate-900">
            {messages.success.title}
          </h2>
          <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-600">
            {descBeforeBiz}
            <span className="font-medium text-slate-900">{businessName}</span>
            {descAfterBiz}
          </p>
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick={resetFormForAnother}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
          >
            {messages.actions.sendAnother}
          </button>
        </div>
      </div>
    );
  }

  // Split consent template around {businessName} and {privacyLink} for natural grammar in both EN and UR.
  const [beforeBusiness, afterBusiness] = renderTemplateParts(
    messages.fields.consentTemplate,
    '{businessName}'
  );
  const [beforePrivacy, afterPrivacy] = renderTemplateParts(
    afterBusiness,
    '{privacyLink}'
  );

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      dir={rtl ? 'rtl' : 'ltr'}
      className="space-y-5 text-start"
    >
      {errorMessage && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-start text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {/* Honeypot field hidden from screen readers and keyboard focus */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -start-[9999px] h-0 w-0 overflow-hidden opacity-0"
      >
        <label htmlFor="lead-company-website">
          {messages.fields.honeypotLabel}
        </label>
        <input
          id="lead-company-website"
          name="companyWebsite"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={companyWebsite}
          onChange={(e) => setCompanyWebsite(e.target.value)}
        />
      </div>

      <div>
        <label
          htmlFor="lead-name"
          className="block text-sm font-medium text-slate-800"
        >
          {messages.fields.nameLabel}{' '}
          <span className="text-red-600" aria-hidden="true">
            *
          </span>
        </label>
        <input
          id="lead-name"
          name="name"
          type="text"
          required
          maxLength={200}
          autoComplete="name"
          placeholder={messages.fields.namePlaceholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-start text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 sm:text-sm"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="lead-email"
            className="block text-sm font-medium text-slate-800"
          >
            {messages.fields.emailLabel}{' '}
            <span className="text-red-600" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="lead-email"
            name="email"
            type="email"
            dir="ltr"
            required
            maxLength={254}
            autoComplete="email"
            inputMode="email"
            placeholder={messages.fields.emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 sm:text-sm rtl:text-right"
          />
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor="lead-phone"
              className="block text-sm font-medium text-slate-800"
            >
              {messages.fields.phoneLabel}
            </label>
            <span className="text-xs text-slate-500">
              {messages.fields.phoneOptionalHint}
            </span>
          </div>
          <input
            id="lead-phone"
            name="phone"
            type="tel"
            dir="ltr"
            maxLength={40}
            autoComplete="tel"
            inputMode="tel"
            placeholder={messages.fields.phonePlaceholder}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-describedby="lead-phone-hint"
            className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 sm:text-sm rtl:text-right"
          />
          <p id="lead-phone-hint" className="mt-1 text-xs text-slate-500">
            {messages.fields.phoneHelpText}
          </p>
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor="lead-language"
            className="block text-sm font-medium text-slate-800"
          >
            {messages.fields.preferredLanguageLabel}
          </label>
          <span className="text-xs text-slate-500">
            {messages.fields.preferredLanguageOptionalHint}
          </span>
        </div>
        <select
          id="lead-language"
          name="preferredLanguage"
          value={preferredLanguage}
          onChange={(e) =>
            setPreferredLanguage(e.target.value as PreferredLanguage)
          }
          className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-start text-base text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 sm:text-sm"
        >
          {messages.fields.languageOptions.map((option) => (
            <option key={option.value || 'auto'} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="lead-inquiry"
          className="block text-sm font-medium text-slate-800"
        >
          {messages.fields.inquiryLabel}{' '}
          <span className="text-red-600" aria-hidden="true">
            *
          </span>
        </label>
        <textarea
          id="lead-inquiry"
          name="inquiry"
          required
          rows={4}
          maxLength={5000}
          placeholder={messages.fields.inquiryPlaceholder}
          value={inquiry}
          onChange={(e) => setInquiry(e.target.value)}
          className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-start text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 sm:text-sm"
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
        <label
          htmlFor="lead-consent"
          className="flex min-h-[44px] cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-700"
        >
          <input
            id="lead-consent"
            name="consent"
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-1 h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
          />
          <span>
            {beforeBusiness}
            <span className="font-medium text-slate-900">{businessName}</span>
            {beforePrivacy}
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
            >
              {messages.fields.privacyLinkLabel}
            </Link>
            {afterPrivacy}
          </span>
        </label>
      </div>

      <TurnstileWidget
        onTokenChange={setTurnstileToken}
        resetTrigger={resetTrigger}
        locale={locale}
      />

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? messages.actions.submitting : messages.actions.submit}
      </button>
    </form>
  );
}
