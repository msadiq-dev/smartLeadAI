import Link from 'next/link';

export function ConsentNotice({ businessName }: { businessName: string }) {
  return (
    <p className="text-xs leading-relaxed text-slate-600">
      By checking the consent box and submitting this form, you agree that{' '}
      <span className="font-medium text-slate-800">{businessName}</span> and its technology
      provider (SmartLead AI) may store your contact details and inquiry message to respond to
      your request. Your message text (excluding your email and phone number) may be processed on
      secured servers to prepare a draft reply for staff review. Read our{' '}
      <Link
        href="/privacy"
        className="font-medium text-teal-800 underline underline-offset-2 hover:text-teal-900"
      >
        Privacy Policy
      </Link>{' '}
      and{' '}
      <Link
        href="/terms"
        className="font-medium text-teal-800 underline underline-offset-2 hover:text-teal-900"
      >
        Terms
      </Link>
      .
    </p>
  );
}
