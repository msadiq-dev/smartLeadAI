import type { Metadata } from 'next';
import { SITE } from './site';

export const TITLE_MAX_CHARS = 60;
export const DESCRIPTION_MAX_CHARS = 160;

export interface BuildMetadataAlternates {
  en: string;
  ur: string;
  xDefault?: string;
}

export interface BuildMetadataInput {
  title: string;
  description: string;
  path: string;
  image?: string;
  noindex?: boolean;
  type?: 'website' | 'article';
  locale?: 'en' | 'ur';
  alternates?: BuildMetadataAlternates;
  publishedTime?: string;
  modifiedTime?: string;
}

export function resolveAbsoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith('/')
    ? pathOrUrl
    : `/${pathOrUrl}`;
  return new URL(normalizedPath, SITE.url).toString();
}

export function buildMetadata({
  title,
  description,
  path,
  image,
  noindex = false,
  type = 'website',
  locale = 'en',
  alternates,
  publishedTime,
  modifiedTime,
}: BuildMetadataInput): Metadata {
  const trimmedTitle = title.trim();
  const trimmedDescription = description.trim();

  if (process.env.NODE_ENV === 'development') {
    if (trimmedTitle.length > TITLE_MAX_CHARS) {
      console.warn(
        `[SEO] Title exceeds ${TITLE_MAX_CHARS} chars (${trimmedTitle.length}): "${trimmedTitle}" (${path})`
      );
    }
    if (trimmedDescription.length > DESCRIPTION_MAX_CHARS) {
      console.warn(
        `[SEO] Description exceeds ${DESCRIPTION_MAX_CHARS} chars (${trimmedDescription.length}): "${trimmedDescription}" (${path})`
      );
    }
  }

  const canonicalUrl = resolveAbsoluteUrl(path);
  const imageUrl = resolveAbsoluteUrl(image || '/opengraph-image');
  const ogLocale = locale === 'ur' ? 'ur_PK' : SITE.locale;
  const ogAlternateLocale = alternates
    ? [locale === 'ur' ? SITE.locale : 'ur_PK']
    : undefined;

  const languageAlternates =
    alternates && !noindex
      ? {
          languages: {
            en: resolveAbsoluteUrl(alternates.en),
            ur: resolveAbsoluteUrl(alternates.ur),
            'x-default': resolveAbsoluteUrl(alternates.xDefault ?? alternates.en),
          },
        }
      : {};

  return {
    title:
      trimmedTitle === SITE.name
        ? { absolute: SITE.name }
        : { absolute: trimmedTitle },
    description: trimmedDescription,
    alternates: {
      canonical: canonicalUrl,
      ...languageAlternates,
    },
    openGraph: {
      type,
      url: canonicalUrl,
      siteName: SITE.name,
      locale: ogLocale,
      ...(ogAlternateLocale ? { alternateLocale: ogAlternateLocale } : {}),
      title: trimmedTitle,
      description: trimmedDescription,
      ...(type === 'article' && publishedTime ? { publishedTime } : {}),
      ...(type === 'article' && modifiedTime ? { modifiedTime } : {}),
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: trimmedTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: trimmedTitle,
      description: trimmedDescription,
      images: [imageUrl],
      ...(SITE.twitterHandle
        ? { site: SITE.twitterHandle, creator: SITE.twitterHandle }
        : {}),
    },
    robots: noindex
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}
