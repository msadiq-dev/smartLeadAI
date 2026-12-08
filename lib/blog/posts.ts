import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface BlogHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface BlogTagSummary {
  name: string;
  slug: string;
  count: number;
}

export interface BlogPostSummary {
  slug: string;
  title: string;
  description: string;
  date: string;
  updatedAt: string;
  author: string;
  tags: string[];
  image?: string;
  published: boolean;
  readingTimeMinutes: number;
  headings: BlogHeading[];
  content: string;
}

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');
export const BLOG_POSTS_PER_PAGE = 2;

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function slugifyTag(tag: string): string {
  return tag
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[`*_~[\]()]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function estimateReadingTime(content: string): number {
  const plain = content
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()]/g, ' ');
  const words = plain.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function extractTocHeadings(content: string): BlogHeading[] {
  const headings: BlogHeading[] = [];
  const seenIds = new Map<string, number>();
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let insideFence = false;

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;

    const match = line.match(/^(#{2,3})\s+(.+)$/);
    if (!match) continue;

    const level = match[1].length as 2 | 3;
    const rawText = match[2].replace(/\s+#*$/, '').trim();
    const cleanText = rawText.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
    const baseId = slugifyHeading(cleanText) || 'section';
    const count = seenIds.get(baseId) ?? 0;
    seenIds.set(baseId, count + 1);
    const id = count === 0 ? baseId : `${baseId}-${count + 1}`;

    headings.push({
      id,
      text: cleanText,
      level,
    });
  }

  return headings;
}

export function parseFrontmatterDocument(
  rawSource: string,
  fallbackSlug: string
): BlogPostSummary {
  const normalized = rawSource.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  const meta: Record<string, string | string[] | boolean> = {};
  const body = match ? match[2].trim() : normalized.trim();

  if (match) {
    const lines = match[1].split('\n');
    let currentArrayKey: string | null = null;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      if (trimmed.startsWith('- ') && currentArrayKey) {
        const existing = Array.isArray(meta[currentArrayKey])
          ? (meta[currentArrayKey] as string[])
          : [];
        existing.push(stripQuotes(trimmed.slice(2)));
        meta[currentArrayKey] = existing;
        continue;
      }

      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) continue;

      const key = trimmed.slice(0, colonIdx).trim();
      const rawVal = trimmed.slice(colonIdx + 1).trim();
      currentArrayKey = null;

      if (!rawVal) {
        meta[key] = [];
        currentArrayKey = key;
        continue;
      }

      if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        meta[key] = rawVal
          .slice(1, -1)
          .split(',')
          .map((item) => stripQuotes(item))
          .filter(Boolean);
        continue;
      }

      if (rawVal === 'true' || rawVal === 'false') {
        meta[key] = rawVal === 'true';
        continue;
      }

      meta[key] = stripQuotes(rawVal);
    }
  }

  const slug =
    typeof meta.slug === 'string' && meta.slug ? meta.slug : fallbackSlug;
  const title =
    typeof meta.title === 'string' && meta.title ? meta.title : fallbackSlug;
  const description =
    typeof meta.description === 'string' ? meta.description : '';
  const date =
    typeof meta.date === 'string' && meta.date
      ? meta.date
      : new Date().toISOString().slice(0, 10);
  const updatedAt =
    typeof meta.updatedAt === 'string' && meta.updatedAt
      ? meta.updatedAt
      : typeof meta.updated === 'string' && meta.updated
        ? meta.updated
        : typeof meta.lastModified === 'string' && meta.lastModified
          ? meta.lastModified
          : date;
  const author =
    typeof meta.author === 'string' && meta.author
      ? meta.author
      : 'SmartLead AI Team';
  const tags = Array.isArray(meta.tags) ? meta.tags : [];
  const image =
    typeof meta.image === 'string' && meta.image.trim()
      ? meta.image.trim()
      : undefined;
  const published = meta.published !== false;

  return {
    slug,
    title,
    description,
    date,
    updatedAt,
    author,
    tags,
    image,
    published,
    readingTimeMinutes: estimateReadingTime(body),
    headings: extractTocHeadings(body),
    content: body,
  };
}

export async function getAllBlogPosts(): Promise<BlogPostSummary[]> {
  let entries: string[];
  try {
    entries = await fs.readdir(BLOG_DIR);
  } catch {
    return [];
  }

  const mdFiles = entries.filter(
    (name) => name.endsWith('.md') || name.endsWith('.mdx')
  );

  const posts = await Promise.all(
    mdFiles.map(async (fileName) => {
      const filePath = path.join(BLOG_DIR, fileName);
      const raw = await fs.readFile(filePath, 'utf8');
      const fallbackSlug = fileName.replace(/\.(md|mdx)$/i, '');
      return parseFrontmatterDocument(raw, fallbackSlug);
    })
  );

  return posts
    .filter((post) => post.published)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export async function getBlogPostBySlug(
  slug: string
): Promise<BlogPostSummary | null> {
  const safeSlug = slug.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeSlug || safeSlug !== slug) return null;

  const posts = await getAllBlogPosts();
  return posts.find((post) => post.slug === safeSlug) ?? null;
}

export async function getAllBlogTags(): Promise<BlogTagSummary[]> {
  const posts = await getAllBlogPosts();
  const tagMap = new Map<string, BlogTagSummary>();

  for (const post of posts) {
    for (const rawTag of post.tags) {
      const slug = slugifyTag(rawTag);
      if (!slug) continue;
      const existing = tagMap.get(slug);
      if (existing) {
        existing.count += 1;
      } else {
        tagMap.set(slug, { name: rawTag, slug, count: 1 });
      }
    }
  }

  return Array.from(tagMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
}

export async function getBlogPostsByTagSlug(tagSlug: string): Promise<{
  tag: BlogTagSummary | null;
  posts: BlogPostSummary[];
}> {
  const safeSlug = slugifyTag(tagSlug);
  const allPosts = await getAllBlogPosts();
  const matched = allPosts.filter((post) =>
    post.tags.some((t) => slugifyTag(t) === safeSlug)
  );
  const displayName =
    matched
      .flatMap((post) => post.tags)
      .find((t) => slugifyTag(t) === safeSlug) ?? null;

  return {
    tag: displayName
      ? { name: displayName, slug: safeSlug, count: matched.length }
      : null,
    posts: matched,
  };
}

export function getRelatedBlogPosts(
  current: BlogPostSummary,
  allPosts: BlogPostSummary[],
  limit = 2
): BlogPostSummary[] {
  const currentTagSlugs = new Set(current.tags.map((t) => slugifyTag(t)));
  return allPosts
    .filter((post) => post.slug !== current.slug)
    .map((post) => {
      const sharedTags = post.tags.filter((t) =>
        currentTagSlugs.has(slugifyTag(t))
      ).length;
      return { post, sharedTags };
    })
    .sort((a, b) => b.sharedTags - a.sharedTags)
    .slice(0, limit)
    .map((entry) => entry.post);
}
