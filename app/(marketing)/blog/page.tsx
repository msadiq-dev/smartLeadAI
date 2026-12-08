import Link from 'next/link';
import { BlogArticleCard } from '@/components/marketing/BlogArticleCard';
import {
  BLOG_POSTS_PER_PAGE,
  getAllBlogPosts,
  getAllBlogTags,
} from '@/lib/blog/posts';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export const metadata = buildMetadata({
  title: 'Real Estate Lead Guides & Blog | SmartLead AI',
  description:
    'Practical playbooks for Pakistani real estate teams on replying faster, structuring follow-ups, and organizing WhatsApp leads.',
  path: '/blog',
});

export default async function BlogIndexPage() {
  const [posts, tags] = await Promise.all([
    getAllBlogPosts(),
    getAllBlogTags(),
  ]);

  const totalPages = Math.max(1, Math.ceil(posts.length / BLOG_POSTS_PER_PAGE));
  const currentPosts = posts.slice(0, BLOG_POSTS_PER_PAGE);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold tracking-widest text-[#5C6B4E] uppercase">
          Blog &amp; Guides
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
          Playbooks for faster inquiry response and higher viewing rates
        </h1>
        <p className="text-base leading-relaxed text-[#4A4945]">
          Field-tested checklists and response templates for Pakistani real
          estate agencies and service teams.
        </p>

        {tags.length > 0 && (
          <nav
            aria-label="Filter articles by topic"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 text-sm text-[#4A4945]"
          >
            <span className="font-semibold text-[#1C1C1A]">All topics</span>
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

      {currentPosts.length === 0 ? (
        <div className="mt-10 rounded-xl border border-[#1C1C1A]/15 bg-white p-8 text-sm text-[#4A4945]">
          No articles have been published yet.
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2">
          {currentPosts.map((post) => (
            <BlogArticleCard key={post.slug} post={post} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav
          aria-label="Blog pagination"
          className="mt-10 flex items-center justify-between border-t border-[#1C1C1A]/12 pt-6 text-sm"
        >
          <span className="text-[#575651] tabular-nums">
            Page 1 of {totalPages}
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/blog/page/2"
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2]"
            >
              Next page
            </Link>
          </div>
        </nav>
      )}

      <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1C1C1A]/15 bg-[#F4EFE6] p-6 sm:p-8">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-semibold text-[#1C1C1A]">
            Ready to organize incoming property leads?
          </h2>
          <p className="text-sm text-[#4A4945]">
            Create a free workspace or explore features built for Pakistani teams.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/signup"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4EFE6]"
          >
            Create free workspace
          </Link>
          <Link
            href="/features"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-5 py-2.5 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#FAF7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4EFE6]"
          >
            Explore features
          </Link>
        </div>
      </div>
    </div>
  );
}
