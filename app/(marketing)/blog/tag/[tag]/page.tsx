import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { BlogArticleCard } from '@/components/marketing/BlogArticleCard';
import {
  getAllBlogTags,
  getBlogPostsByTagSlug,
} from '@/lib/blog/posts';
import { breadcrumbJsonLd, JsonLd } from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const tags = await getAllBlogTags();
  return tags.map((tag) => ({ tag: tag.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tag: string }>;
}): Promise<Metadata> {
  const { tag: rawTag } = await params;
  const { tag, posts } = await getBlogPostsByTagSlug(rawTag);
  if (!tag || posts.length === 0) {
    return buildMetadata({
      title: 'Topic Not Found | SmartLead AI',
      description: 'Requested blog topic could not be found.',
      path: `/blog/tag/${rawTag}`,
      noindex: true,
    });
  }

  return buildMetadata({
    title: `${tag.name} Articles | SmartLead AI Blog`,
    description: `Read ${posts.length} guide${posts.length === 1 ? '' : 's'} tagged ${tag.name} for real estate and service teams.`,
    path: `/blog/tag/${tag.slug}`,
  });
}

export default async function BlogTagPage({
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const { tag: rawTag } = await params;
  const [{ tag, posts }, allTags] = await Promise.all([
    getBlogPostsByTagSlug(rawTag),
    getAllBlogTags(),
  ]);

  if (!tag || posts.length === 0) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Blog', path: '/blog' },
          { name: tag.name, path: `/blog/tag/${tag.slug}` },
        ])}
      />

      <div className="max-w-3xl space-y-3">
        <p className="text-sm text-[#575651]">
          <Link href="/blog" className="hover:text-[#C4552D] hover:underline">
            Blog
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <span className="font-semibold text-[#5C6B4E]">{tag.name}</span>
        </p>

        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] sm:text-4xl">
          Articles tagged {tag.name}
        </h1>
        <p className="text-base text-[#4A4945] tabular-nums">
          {posts.length} article{posts.length === 1 ? '' : 's'} in this topic.
        </p>

        <nav
          aria-label="Filter articles by topic"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-sm text-[#4A4945]"
        >
          <Link
            href="/blog"
            className="underline-offset-4 hover:text-[#C4552D] hover:underline"
          >
            All topics
          </Link>
          {allTags.map((item) => (
            <Link
              key={item.slug}
              href={`/blog/tag/${encodeURIComponent(item.slug)}`}
              className={
                item.slug === tag.slug
                  ? 'font-semibold text-[#C4552D] underline underline-offset-4'
                  : 'underline-offset-4 hover:text-[#C4552D] hover:underline'
              }
            >
              {item.name} ({item.count})
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2">
        {posts.map((post) => (
          <BlogArticleCard key={post.slug} post={post} />
        ))}
      </div>
    </div>
  );
}
