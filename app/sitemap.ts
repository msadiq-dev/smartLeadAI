import type { MetadataRoute } from 'next';
import { getAllBlogPosts, getAllBlogTags } from '@/lib/blog/posts';
import { resolveAbsoluteUrl } from '@/lib/seo/metadata';
import { createAnonClient } from '@/lib/supabase/anon';

export const dynamic = 'force-dynamic';

const STATIC_PUBLIC_PATHS = [
  '/',
  '/features',
  '/pricing',
  '/faq',
  '/contact',
  '/agencies',
  '/blog',
  '/privacy',
  '/terms',
] as const;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = STATIC_PUBLIC_PATHS.map((routePath) => ({
    url: resolveAbsoluteUrl(routePath),
    changeFrequency:
      routePath === '/' || routePath === '/blog' || routePath === '/agencies'
        ? 'weekly'
        : 'monthly',
    priority:
      routePath === '/'
        ? 1.0
        : routePath === '/privacy' || routePath === '/terms'
          ? 0.4
          : 0.8,
  }));

  // Include published blog posts with lastModified from frontmatter.
  const [posts, tags] = await Promise.all([
    getAllBlogPosts(),
    getAllBlogTags(),
  ]);

  for (const post of posts) {
    const parsedDate = new Date(post.updatedAt || post.date);
    entries.push({
      url: resolveAbsoluteUrl(`/blog/${encodeURIComponent(post.slug)}`),
      lastModified: Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate,
      changeFrequency: 'monthly',
      priority: 0.7,
    });
  }

  for (const tag of tags) {
    entries.push({
      url: resolveAbsoluteUrl(`/blog/tag/${encodeURIComponent(tag.slug)}`),
      changeFrequency: 'weekly',
      priority: 0.5,
    });
  }

  // Include published agency profiles queried through the anon client.
  const anon = createAnonClient();
  if (anon) {
    try {
      const { data: profiles } = await anon
        .from('public_profiles')
        .select('slug, updated_at')
        .eq('published', true)
        .limit(1000);

      for (const profile of profiles ?? []) {
        if (!profile.slug) continue;
        const updatedAt = profile.updated_at
          ? new Date(profile.updated_at)
          : undefined;
        entries.push({
          url: resolveAbsoluteUrl(
            `/agencies/${encodeURIComponent(profile.slug)}`
          ),
          ...(updatedAt && !Number.isNaN(updatedAt.getTime())
            ? { lastModified: updatedAt }
            : {}),
          changeFrequency: 'weekly',
          priority: 0.6,
        });
      }
    } catch {
      // Skip dynamic profile entries if Supabase is unreachable during build/offline checks.
    }
  }

  return entries;
}
