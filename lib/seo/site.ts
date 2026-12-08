function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return 'http://localhost:3000';
  }
  try {
    const parsed = new URL(raw);
    return parsed.origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export const SITE = {
  name: 'SmartLead AI',
  url: resolveSiteUrl(),
  defaultDescription:
    'Capture, qualify, and reply to leads faster in English, Urdu, and Roman Urdu with SmartLead AI for Pakistani businesses.',
  locale: 'en_PK',
  twitterHandle: process.env.NEXT_PUBLIC_TWITTER_HANDLE?.trim() || undefined,
} as const;

export function getSiteMetadataBase(): URL {
  return new URL(SITE.url);
}
