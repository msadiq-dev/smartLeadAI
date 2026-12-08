import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { MDXRemote } from 'next-mdx-remote/rsc';
import { BlogArticleCard } from '@/components/marketing/BlogArticleCard';
import { createMdxComponents } from '@/components/marketing/mdx-components';
import {
  getAllBlogPosts,
  getBlogPostBySlug,
  getRelatedBlogPosts,
  slugifyTag,
} from '@/lib/blog/posts';
import {
  articleJsonLd,
  breadcrumbJsonLd,
  JsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-static';

export async function generateStaticParams() {
  const posts = await getAllBlogPosts();
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPostBySlug(slug);

  if (!post) {
    return buildMetadata({
      title: 'Article Not Found | SmartLead AI',
      description: 'Requested blog article could not be found.',
      path: `/blog/${slug}`,
      noindex: true,
    });
  }

  return buildMetadata({
    title: post.title,
    description: post.description,
    path: `/blog/${post.slug}`,
    image: post.image || `/blog/${post.slug}/opengraph-image`,
    type: 'article',
    publishedTime: post.date,
    modifiedTime: post.updatedAt,
  });
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [post, allPosts] = await Promise.all([
    getBlogPostBySlug(slug),
    getAllBlogPosts(),
  ]);

  if (!post) {
    notFound();
  }

  const relatedPosts = getRelatedBlogPosts(post, allPosts, 2);
  const mdxComponents = createMdxComponents();
  const heroImageSrc =
    post.image || `/blog/${encodeURIComponent(post.slug)}/opengraph-image`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <JsonLd
        data={[
          articleJsonLd({
            title: post.title,
            description: post.description,
            slug: post.slug,
            date: post.date,
            updatedAt: post.updatedAt,
            author: post.author,
            image: post.image,
          }),
          breadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Blog', path: '/blog' },
            { name: post.title, path: `/blog/${post.slug}` },
          ]),
        ]}
      />

      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-[#575651]">
        <Link href="/" className="hover:text-[#C4552D] hover:underline">
          Home
        </Link>{' '}
        <span aria-hidden="true">/</span>{' '}
        <Link href="/blog" className="hover:text-[#C4552D] hover:underline">
          Blog
        </Link>{' '}
        <span aria-hidden="true">/</span>{' '}
        <span className="text-[#1C1C1A]">{post.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <article className="rounded-xl border border-[#1C1C1A]/15 bg-white p-6 sm:p-10 lg:col-span-8">
          <header className="space-y-4 border-b border-[#1C1C1A]/12 pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#575651]">
              <span>{post.author}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={post.date}>Published {post.date}</time>
              {post.updatedAt && post.updatedAt !== post.date ? (
                <>
                  <span aria-hidden="true">·</span>
                  <time dateTime={post.updatedAt}>
                    Updated {post.updatedAt}
                  </time>
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {post.readingTimeMinutes} min read
              </span>
            </div>

            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1C1A] text-balance sm:text-4xl">
              {post.title}
            </h1>

            <p className="text-base leading-relaxed text-[#4A4945]">
              {post.description}
            </p>

            {post.tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[#5C6B4E]">
                <span className="font-medium text-[#575651]">Topics:</span>
                {post.tags.map((tag) => (
                  <Link
                    key={tag}
                    href={`/blog/tag/${encodeURIComponent(slugifyTag(tag))}`}
                    className="rounded font-medium hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
                  >
                    {tag}
                  </Link>
                ))}
              </div>
            )}
          </header>

          <div className="mt-6 overflow-hidden rounded-xl border border-[#1C1C1A]/12 bg-[#FAF7F2]">
            <Image
              src={heroImageSrc}
              alt={post.title}
              width={1376}
              height={768}
              sizes="(min-width: 1024px) 66vw, 100vw"
              priority
              fetchPriority="high"
              className="aspect-video w-full object-cover"
            />
          </div>

          <div className="mt-6">
            <MDXRemote source={post.content} components={mdxComponents} />
          </div>

          {/* Article CTA Box */}
          <aside className="mt-10 rounded-xl border border-[#1C1C1A]/15 bg-[#F4EFE6] p-6 sm:p-8">
            <h2 className="font-display text-xl font-semibold text-[#1C1C1A]">
              Put this workflow into practice with SmartLead AI
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4A4945]">
              Capture inquiries from hosted forms and CSV imports, generate
              grounded drafts in English, Urdu, and Roman Urdu, and approve
              every message before sending.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#C4552D] px-5 py-2.5 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white"
              >
                Create free workspace
              </Link>
              <Link
                href="/features"
                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2.5 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#FAF7F2]"
              >
                Explore features
              </Link>
            </div>
          </aside>
        </article>

        {/* Sidebar: Table of Contents & Quick Links */}
        <aside className="space-y-6 lg:col-span-4">
          {post.headings.length > 0 && (
            <div className="rounded-xl border border-[#1C1C1A]/15 bg-white p-6">
              <h2 className="font-display text-sm font-semibold text-[#1C1C1A]">
                Table of contents
              </h2>
              <nav aria-label="Table of contents" className="mt-3">
                <ul className="space-y-2 text-sm text-[#4A4945]">
                  {post.headings.map((heading) => (
                    <li
                      key={heading.id}
                      className={heading.level === 3 ? 'pl-4 text-xs' : ''}
                    >
                      <a
                        href={`#${heading.id}`}
                        className="block leading-snug underline-offset-4 hover:text-[#C4552D] hover:underline"
                      >
                        {heading.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-[#1C1C1A]/15 bg-white p-6">
            <h2 className="font-display text-sm font-semibold text-[#1C1C1A]">
              Need help onboarding your brokerage?
            </h2>
            <p className="text-sm leading-relaxed text-[#4A4945]">
              Review our monthly quotas or message our team for pilot guidance.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <Link
                href="/pricing"
                className="inline-flex min-h-[40px] items-center justify-center rounded-md border border-[#1C1C1A]/25 bg-white px-4 py-2 text-sm font-medium text-[#1C1C1A] whitespace-nowrap transition-colors hover:bg-[#F4EFE6]"
              >
                Compare plans
              </Link>
              <Link
                href="/contact"
                className="inline-flex min-h-[40px] items-center justify-center rounded-md bg-[#C4552D] px-4 py-2 text-sm font-semibold text-[#FAF7F2] whitespace-nowrap transition-colors hover:bg-[#A64320] hover:text-white"
              >
                Contact us
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {relatedPosts.length > 0 && (
        <section className="mt-14 border-t border-[#1C1C1A]/12 pt-10">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1C1C1A]">
            Related articles
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-2">
            {relatedPosts.map((related) => (
              <BlogArticleCard key={related.slug} post={related} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
