import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { BlogArticleCard } from '@/components/marketing/BlogArticleCard';
import {
  BLOG_POSTS_PER_PAGE,
  getAllBlogPosts,
  getAllBlogTags,
} from '@/lib/blog/posts';
import { buildMetadata } from '@/lib/seo/metadata';
import type { Metadata } from 'next';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const posts = await getAllBlogPosts();
  const totalPages = Math.max(1, Math.ceil(posts.length / BLOG_POSTS_PER_PAGE));
  return Array.from({ length: totalPages }, (_, idx) => ({
    page: String(idx + 1),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string }>;
}): Promise<Metadata> {
  const { page } = await params;
  const pageNum = Number(page);
  const safePage = Number.isInteger(pageNum) && pageNum > 1 ? pageNum : 2;
  return buildMetadata({
    title: `Blog — Page ${safePage} | SmartLead AI`,
    description:
      'Practical playbooks for Pakistani real estate teams on replying faster, structuring follow-ups, and organizing WhatsApp leads.',
    path: `/blog/page/${safePage}`,
  });
}

export default async function BlogPaginatedPage({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const pageNumber = Number(page);

  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    notFound();
  }

  if (pageNumber === 1) {
    redirect('/blog');
  }

  const [posts, tags] = await Promise.all([
    getAllBlogPosts(),
    getAllBlogTags(),
  ]);

  const totalPages = Math.max(1, Math.ceil(posts.length / BLOG_POSTS_PER_PAGE));
  if (pageNumber > totalPages) {
    notFound();
  }

  const start = (pageNumber - 1) * BLOG_POSTS_PER_PAGE;
  const currentPosts = posts.slice(start, start + BLOG_POSTS_PER_PAGE);
  const prevHref = pageNumber === 2 ? '/blog' : `/blog/page/${pageNumber - 1}`;
  const nextHref =
    pageNumber < totalPages ? `/blog/page/${pageNumber + 1}` : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
          Blog &amp; Guides · Page {pageNumber}
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
          Playbooks for faster inquiry response and higher viewing rates
        </h1>

        {tags.length > 0 && (
          <nav
            aria-label="Filter articles by topic"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 text-sm text-[#4A4945]"
          >
            <Link
              href="/blog"
              className="underline-offset-4 hover:text-[#C4552D] hover:underline"
            >
              All topics
            </Link>
            {tags.map((tag) => (
              <Link
                key={tag.slug}
                href={`/blog/tag/${encodeURIComponent(tag.slug)}`}
                className="underline-offset-4 hover:text-[#C4552D] hover:underline"
              >
                {tag.name} ({tag.count})
              </Link>
            ))}
          </nav>
        )}
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2">
        {currentPosts.map((post) => (
          <BlogArticleCard key={post.slug} post={post} />
        ))}
      </div>

      <nav
        aria-label="Blog pagination"
        className="mt-10 flex items-center justify-between border-t border-[#1C1C1A]/12 pt-6 text-sm"
      >
        <span className="text-[#575651] tabular-nums">
          Page {pageNumber} of {totalPages}
        </span>
        <div className="flex items-center gap-3">
          <Link
            href={prevHref}
            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
          >
            Previous page
          </Link>
          {nextHref && (
            <Link
              href={nextHref}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
            >
              Next page
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}
