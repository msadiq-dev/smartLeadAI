import { createElement } from 'react';
import { resolveAbsoluteUrl } from './metadata';
import { SITE } from './site';

export type JsonLdNode = Record<string, unknown>;

// Escape '<' (and '>' / '&') so user or DB strings inside JSON-LD cannot break out of <script>.
export function safeJsonLdStringify(data: JsonLdNode | JsonLdNode[]): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function JsonLd({ data }: { data: JsonLdNode | JsonLdNode[] }) {
  return createElement('script', {
    type: 'application/ld+json',
    dangerouslySetInnerHTML: { __html: safeJsonLdStringify(data) },
  });
}

export function organizationJsonLd(): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE.name,
    url: SITE.url,
    logo: resolveAbsoluteUrl('/opengraph-image'),
    ...(SITE.twitterHandle
      ? {
          sameAs: [
            `https://x.com/${SITE.twitterHandle.replace(/^@/, '')}`,
          ],
        }
      : {}),
  };
}

export function websiteJsonLd(options?: {
  path?: string;
  description?: string;
  inLanguage?: string;
}): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE.name,
    url: options?.path ? resolveAbsoluteUrl(options.path) : SITE.url,
    description: options?.description || SITE.defaultDescription,
    ...(options?.inLanguage ? { inLanguage: options.inLanguage } : {}),
  };
}

export interface JsonLdPlanOfferInput {
  name: string;
  code?: string;
  priceMinor: number;
  currency?: string;
}

export function softwareApplicationJsonLd(
  plans: JsonLdPlanOfferInput[] = [],
  options?: {
    path?: string;
    description?: string;
    inLanguage?: string;
  }
): JsonLdNode {
  const pricedPlans = plans.filter(
    (plan) => Number.isFinite(plan.priceMinor) && plan.priceMinor > 0
  );

  const offers = pricedPlans.map((plan) => ({
    '@type': 'Offer',
    name: plan.name,
    price: (plan.priceMinor / 100).toFixed(2),
    priceCurrency: (plan.currency || 'PKR').toUpperCase(),
    availability: 'https://schema.org/InStock',
    url: resolveAbsoluteUrl('/pricing'),
  }));

  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: SITE.name,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: options?.path ? resolveAbsoluteUrl(options.path) : SITE.url,
    description: options?.description || SITE.defaultDescription,
    ...(options?.inLanguage ? { inLanguage: options.inLanguage } : {}),
    ...(offers.length > 0 ? { offers } : {}),
  };
}

export interface JsonLdFaqItem {
  question: string;
  answer: string;
}

export function faqJsonLd(items: JsonLdFaqItem[]): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

export interface JsonLdArticleInput {
  title: string;
  description: string;
  slug: string;
  date: string;
  updatedAt?: string;
  author?: string;
  image?: string;
}

export function articleJsonLd(post: JsonLdArticleInput): JsonLdNode {
  const url = resolveAbsoluteUrl(`/blog/${encodeURIComponent(post.slug)}`);
  const imageUrl = resolveAbsoluteUrl(
    post.image || `/blog/${encodeURIComponent(post.slug)}/opengraph-image`
  );

  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    dateModified: post.updatedAt || post.date,
    author: {
      '@type': 'Person',
      name: post.author || SITE.name,
    },
    publisher: {
      '@type': 'Organization',
      name: SITE.name,
      logo: {
        '@type': 'ImageObject',
        url: resolveAbsoluteUrl('/opengraph-image'),
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
    image: [imageUrl],
  };
}

export interface JsonLdBreadcrumbItem {
  name: string;
  path: string;
}

export function breadcrumbJsonLd(items: JsonLdBreadcrumbItem[]): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: resolveAbsoluteUrl(item.path),
    })),
  };
}

export interface JsonLdLocalBusinessInput {
  name: string;
  slug: string;
  description?: string | null;
  city?: string | null;
  areasServed?: string[] | null;
  phone?: string | null;
  websiteUrl?: string | null;
}

export function localBusinessJsonLd(
  profile: JsonLdLocalBusinessInput
): JsonLdNode {
  const profileUrl = resolveAbsoluteUrl(
    `/agencies/${encodeURIComponent(profile.slug)}`
  );

  let safeWebsiteUrl: string | undefined;
  if (profile.websiteUrl) {
    try {
      const parsed = new URL(profile.websiteUrl.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeWebsiteUrl = parsed.toString();
      }
    } catch {
      safeWebsiteUrl = undefined;
    }
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name: profile.name,
    description:
      profile.description?.trim() ||
      `${profile.name} real estate profile on ${SITE.name}.`,
    url: profileUrl,
    ...(profile.phone ? { telephone: profile.phone } : {}),
    ...(safeWebsiteUrl ? { sameAs: [safeWebsiteUrl] } : {}),
    ...(profile.city
      ? {
          address: {
            '@type': 'PostalAddress',
            addressLocality: profile.city,
            addressCountry: 'PK',
          },
        }
      : {}),
    ...(profile.areasServed && profile.areasServed.length > 0
      ? { areaServed: profile.areasServed }
      : {}),
  };
}
