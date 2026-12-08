import enMessages from '../../messages/en.json';
import urMessages from '../../messages/ur.json';

export type Locale = 'en' | 'ur';
export const DEFAULT_LOCALE: Locale = 'en';
export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'ur'] as const;

export type Messages = typeof enMessages;

// Compile-time guard verifying messages/ur.json satisfies the exact Messages shape.
const typedUrMessages: Messages = urMessages;

const MESSAGE_BUNDLES: Record<Locale, Messages> = {
  en: enMessages,
  ur: typedUrMessages,
};

export function normalizeLocale(raw: string | null | undefined): Locale {
  return raw?.trim().toLowerCase() === 'ur' ? 'ur' : 'en';
}

export function isRtlLocale(locale: Locale): boolean {
  return locale === 'ur';
}

export function getMessages(locale: Locale = DEFAULT_LOCALE): Messages {
  return MESSAGE_BUNDLES[locale] ?? MESSAGE_BUNDLES.en;
}

export function formatTemplate(
  template: string,
  values: Record<string, string>
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
  );
}
