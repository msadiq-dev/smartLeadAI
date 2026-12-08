import fs from 'node:fs/promises';
import path from 'node:path';

interface PageSeoReport {
  url: string;
  status: number;
  title: string;
  titleLength: number;
  descriptionLength: number;
  canonical: string | null;
  h1Count: number;
  robotsMeta: string | null;
  xRobotsTag: string | null;
  errors: string[];
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function stripTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractMetaContent(html: string, name: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const target = name.toLowerCase();

  for (const tag of tags) {
    const nameMatch = tag.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const attrName = (nameMatch?.[1] ?? nameMatch?.[2] ?? nameMatch?.[3] ?? '').toLowerCase();
    if (attrName !== target) continue;

    const contentMatch = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (contentMatch) {
      return decodeHtmlEntities(contentMatch[1] ?? contentMatch[2] ?? '');
    }
  }
  return null;
}

function extractCanonical(html: string): string | null {
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of links) {
    const relMatch = tag.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rel = (relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? '').toLowerCase();
    if (!rel.split(/\s+/).includes('canonical')) continue;

    const hrefMatch = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (hrefMatch) {
      return decodeHtmlEntities(hrefMatch[1] ?? hrefMatch[2] ?? '');
    }
  }
  return null;
}

async function discoverUrls(baseUrl: string): Promise<string[]> {
  const cliArgs = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  if (cliArgs.length > 0) {
    return cliArgs.map((item) =>
      /^https?:\/\//i.test(item)
        ? item
        : new URL(item.startsWith('/') ? item : `/${item}`, baseUrl).toString()
    );
  }

  const paths = new Set<string>([
    '/',
    '/features',
    '/pricing',
    '/faq',
    '/contact',
    '/agencies',
    '/blog',
    '/privacy',
    '/terms',
  ]);

  try {
    const sitemapRes = await fetch(new URL('/sitemap.xml', baseUrl));
    if (sitemapRes.ok) {
      const xml = await sitemapRes.text();
      const locMatches = Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/gi));
      for (const m of locMatches) {
        const rawLoc = decodeHtmlEntities(m[1] ?? '');
        try {
          const parsed = new URL(rawLoc);
          paths.add(parsed.pathname);
        } catch {
          // Ignore malformed sitemap loc entries.
        }
      }
    }
  } catch {
    // Fallback to static paths plus local blog files if sitemap fetch fails.
  }

  try {
    const blogFiles = await fs.readdir(path.join(process.cwd(), 'content', 'blog'));
    for (const file of blogFiles) {
      if (file.endsWith('.md') || file.endsWith('.mdx')) {
        paths.add(`/blog/${file.replace(/\.(md|mdx)$/i, '')}`);
      }
    }
  } catch {
    // No blog posts directory or empty.
  }

  return Array.from(paths).map((p) => new URL(p, baseUrl).toString());
}

async function inspectUrl(url: string): Promise<PageSeoReport> {
  const errors: string[] = [];
  const res = await fetch(url, { redirect: 'manual' });
  const xRobotsTag = res.headers.get('x-robots-tag');

  if (res.status !== 200) {
    errors.push(`Expected HTTP 200, got ${res.status}`);
    return {
      url,
      status: res.status,
      title: '',
      titleLength: 0,
      descriptionLength: 0,
      canonical: null,
      h1Count: 0,
      robotsMeta: null,
      xRobotsTag,
      errors,
    };
  }

  const html = await res.text();
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(stripTags(titleMatch[1])) : '';
  const description = extractMetaContent(html, 'description') ?? '';
  const canonical = extractCanonical(html);
  const robotsMeta = extractMetaContent(html, 'robots');
  const h1Matches = html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) ?? [];
  const h1Count = h1Matches.length;

  if (!title) {
    errors.push('Missing <title>');
  } else if (title.length > 60) {
    errors.push(`Title too long (${title.length} > 60 chars)`);
  }

  if (!description) {
    errors.push('Missing <meta name="description">');
  } else if (description.length > 160) {
    errors.push(`Description too long (${description.length} > 160 chars)`);
  }

  if (!canonical) {
    errors.push('Missing <link rel="canonical">');
  }

  if (h1Count !== 1) {
    errors.push(`Expected 1 <h1>, found ${h1Count}`);
  }

  if (robotsMeta?.toLowerCase().includes('noindex')) {
    errors.push(`Public page has noindex meta (${robotsMeta})`);
  }

  if (xRobotsTag?.toLowerCase().includes('noindex')) {
    errors.push(`Public page has X-Robots-Tag noindex (${xRobotsTag})`);
  }

  return {
    url,
    status: res.status,
    title,
    titleLength: title.length,
    descriptionLength: description.length,
    canonical,
    h1Count,
    robotsMeta,
    xRobotsTag,
    errors,
  };
}

async function main() {
  const baseUrl = (
    process.env.SEO_CHECK_BASE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'http://localhost:3000'
  ).replace(/\/+$/, '');

  const urls = await discoverUrls(baseUrl);
  let totalErrors = 0;

  console.log(`SEO Check target: ${baseUrl}\n`);

  for (const url of urls) {
    try {
      const report = await inspectUrl(url);
      const statusLabel = report.errors.length === 0 ? 'PASS' : 'FAIL';
      console.log(`[${statusLabel}] ${report.url} (HTTP ${report.status})`);
      console.log(
        `  title (${report.titleLength} chars): ${report.title || '(missing)'}`
      );
      console.log(`  description: ${report.descriptionLength} chars`);
      console.log(`  canonical: ${report.canonical || '(missing)'}`);
      console.log(`  h1 count: ${report.h1Count}`);
      console.log(
        `  robots: meta=${report.robotsMeta || 'default'} | header=${report.xRobotsTag || 'none'}`
      );
      if (report.errors.length > 0) {
        totalErrors += report.errors.length;
        for (const err of report.errors) {
          console.error(`  ERROR: ${err}`);
        }
      }
      console.log('');
    } catch (err) {
      totalErrors += 1;
      console.error(
        `[FAIL] ${url} — request failed: ${err instanceof Error ? err.message : String(err)}\n`
      );
    }
  }

  if (totalErrors > 0) {
    console.error(`SEO check failed with ${totalErrors} error(s).`);
    process.exit(1);
  }

  console.log(`SEO check passed for all ${urls.length} URL(s).`);
}

main();
