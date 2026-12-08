import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  estimateReadingTime,
  extractTocHeadings,
  parseFrontmatterDocument,
  slugifyTag,
} from '../blog/posts';
import { getMessages, isRtlLocale, normalizeLocale } from '../i18n';
import { formatPublicPlanPrice } from '../plans/public';
import { contactFormSchema } from '../validation/contact';
import {
  formatTelHref,
  isSafeHttpUrl,
  publicProfileSchema,
} from '../validation/public-profile';
import {
  articleJsonLd,
  breadcrumbJsonLd,
  faqJsonLd,
  localBusinessJsonLd,
  organizationJsonLd,
  safeJsonLdStringify,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from './jsonld';
import { buildMetadata } from './metadata';

describe('SEO metadata and JSON-LD builders', () => {
  it('builds canonical URLs, OpenGraph, Twitter, and robots flags', () => {
    const publicMeta = buildMetadata({
      title: 'Features for Pakistani Agencies',
      description:
        'Capture property leads, qualify inquiries with AI, and reply in English, Urdu, or Roman Urdu.',
      path: '/features',
    });

    expect(publicMeta.alternates?.canonical).toMatch(/\/features$/);
    expect(publicMeta.openGraph).toMatchObject({
      type: 'website',
      siteName: 'SmartLead AI',
      locale: 'en_PK',
    });
    expect(publicMeta.twitter).toMatchObject({
      card: 'summary_large_image',
    });
    expect(publicMeta.robots).toEqual({ index: true, follow: true });

    const privateMeta = buildMetadata({
      title: 'Private Workspace',
      description: 'Internal page.',
      path: '/app',
      noindex: true,
    });
    expect(privateMeta.robots).toEqual({ index: false, follow: false });

    const bilingualMeta = buildMetadata({
      title: 'SmartLead AI Urdu',
      description: 'Urdu landing page description.',
      path: '/ur',
      locale: 'ur',
      alternates: { en: '/', ur: '/ur', xDefault: '/' },
    });
    expect(bilingualMeta.alternates?.languages).toEqual({
      en: expect.stringMatching(/\/$/),
      ur: expect.stringMatching(/\/ur$/),
      'x-default': expect.stringMatching(/\/$/),
    });
    expect(bilingualMeta.openGraph).toMatchObject({
      locale: 'ur_PK',
      alternateLocale: ['en_PK'],
    });
  });

  it('keeps en.json and ur.json message structures aligned within SEO length bounds', () => {
    const en = getMessages('en');
    const ur = getMessages('ur');

    expect(Object.keys(ur).sort()).toEqual(Object.keys(en).sort());
    expect(Object.keys(ur.home).sort()).toEqual(Object.keys(en.home).sort());
    expect(Object.keys(ur.leadForm).sort()).toEqual(
      Object.keys(en.leadForm).sort()
    );
    expect(Object.keys(ur.unsubscribe).sort()).toEqual(
      Object.keys(en.unsubscribe).sort()
    );
    expect(ur.home.meta.title.length).toBeLessThanOrEqual(60);
    expect(ur.home.meta.description.length).toBeLessThanOrEqual(160);
    expect(normalizeLocale('ur')).toBe('ur');
    expect(normalizeLocale('fr')).toBe('en');
    expect(isRtlLocale('ur')).toBe(true);
    expect(isRtlLocale('en')).toBe(false);
  });

  it('escapes <script> breakout characters in JSON-LD output', () => {
    const serialized = safeJsonLdStringify({
      '@type': 'Organization',
      name: '</script><script>alert(1)</script>',
    });
    expect(serialized).not.toContain('<');
    expect(serialized).toContain('\\u003c/script\\u003e');
  });

  it('builds valid Schema.org structured data objects and omits unpriced offers', () => {
    expect(organizationJsonLd()['@type']).toBe('Organization');
    expect(websiteJsonLd()['@type']).toBe('WebSite');

    const software = softwareApplicationJsonLd([
      { name: 'Starter', priceMinor: 0, currency: 'PKR' },
      { name: 'Growth', priceMinor: 490000, currency: 'PKR' },
    ]);
    expect(software['@type']).toBe('SoftwareApplication');
    expect(software.offers).toHaveLength(1);

    const unpricedSoftware = softwareApplicationJsonLd([
      { name: 'Pilot', priceMinor: 0, currency: 'PKR' },
    ]);
    expect(unpricedSoftware.offers).toBeUndefined();

    const faq = faqJsonLd([{ question: 'How?', answer: 'Like this.' }]);
    expect(faq['@type']).toBe('FAQPage');

    const article = articleJsonLd({
      title: 'Lead Response Guide',
      description: 'Respond faster.',
      slug: 'lead-response-guide',
      date: '2026-12-01',
    });
    expect(article['@type']).toBe('Article');

    const crumbs = breadcrumbJsonLd([
      { name: 'Home', path: '/' },
      { name: 'Blog', path: '/blog' },
    ]);
    expect(crumbs['@type']).toBe('BreadcrumbList');

    const biz = localBusinessJsonLd({
      name: 'Crescent Estates',
      slug: 'crescent-estates',
      city: 'Lahore',
      areasServed: ['DHA', 'Bahria Town'],
      phone: '+923001234567',
      websiteUrl: 'javascript:alert(1)',
    });
    expect(biz['@type']).toBe('RealEstateAgent');
    expect(String(biz.url)).toMatch(/\/agencies\/crescent-estates$/);
    expect(biz.sameAs).toBeUndefined();
  });

  it('parses markdown frontmatter including updated, image, headings, and reading time', () => {
    const body = `
## Why speed matters

First paragraph with several words about property inquiries.

### Setting expectations

Second paragraph explaining response targets.
`;
    const parsed = parseFrontmatterDocument(
      `---
title: Faster WhatsApp Replies
description: How real estate teams reply in under 5 minutes.
date: 2026-11-20
updated: 2026-12-05
image: /images/blog-reply-faster.jpg
tags: [whatsapp, Real Estate]
published: true
---
${body}`,
      'faster-whatsapp-replies'
    );

    expect(parsed.title).toBe('Faster WhatsApp Replies');
    expect(parsed.updatedAt).toBe('2026-12-05');
    expect(parsed.image).toBe('/images/blog-reply-faster.jpg');
    expect(parsed.tags).toEqual(['whatsapp', 'Real Estate']);
    expect(parsed.published).toBe(true);
    expect(parsed.readingTimeMinutes).toBe(estimateReadingTime(body));
    expect(extractTocHeadings(body)).toEqual([
      { id: 'why-speed-matters', text: 'Why speed matters', level: 2 },
      { id: 'setting-expectations', text: 'Setting expectations', level: 3 },
    ]);
    expect(slugifyTag('Real Estate')).toBe('real-estate');
  });

  it('formats pilot pricing, validates contact form, and validates public agency profile', () => {
    expect(
      formatPublicPlanPrice({
        id: '1',
        code: 'free',
        name: 'Free Starter',
        priceMinor: 0,
        currency: 'PKR',
        active: true,
        limits: {
          leads_per_month: 25,
          ai_calls_per_month: 25,
          emails_per_month: 25,
          staff_seats: 1,
        },
        createdAt: '2026-12-01',
      }).priceLabel
    ).toBe('Free');

    expect(
      formatPublicPlanPrice({
        id: '2',
        code: 'growth',
        name: 'Growth Agency',
        priceMinor: 0,
        currency: 'PKR',
        active: true,
        limits: {
          leads_per_month: 500,
          ai_calls_per_month: 500,
          emails_per_month: 500,
          staff_seats: 5,
        },
        createdAt: '2026-12-01',
      }).priceLabel
    ).toBe('Contact us for pilot pricing');

    expect(
      contactFormSchema.safeParse({
        name: 'Tariq Mahmood',
        email: 'tariq@example.pk',
        phone: '03001234567',
        company: 'Lahore Realtors',
        message: 'We want to onboard five agents for DHA inquiries.',
      }).success
    ).toBe(true);

    expect(isSafeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeHttpUrl('https://crescent.pk')).toBe('https://crescent.pk/');
    expect(formatTelHref('+92 300-1234567')).toBe('tel:+923001234567');

    expect(
      publicProfileSchema.safeParse({
        slug: 'Crescent Estates DHA',
        headline: 'Residential & Commercial Advisors in DHA Lahore',
        description: 'Serving buyers and sellers since 2014.',
        city: 'Lahore',
        areas_served: ['DHA Phase 6', 'Bahria Town'],
        public_phone: '+923001234567',
        website_url: 'https://crescent.pk',
        published: true,
      }).success
    ).toBe(true);

    expect(
      publicProfileSchema.safeParse({
        slug: 'admin',
        headline: 'Bad reserved slug',
        website_url: 'javascript:alert(1)',
      }).success
    ).toBe(false);
  });
});
