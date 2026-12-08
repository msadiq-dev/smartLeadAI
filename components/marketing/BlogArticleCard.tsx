import Image from 'next/image';
import Link from 'next/link';
import { slugifyTag, type BlogPostSummary } from '@/lib/blog/posts';

interface BlogArticleCardProps {
  post: BlogPostSummary;
}

export function BlogArticleCard({ post }: BlogArticleCardProps) {
  const imageSrc =
    post.image || `/blog/${encodeURIComponent(post.slug)}/opengraph-image`;

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-[#1C1C1A]/15 bg-white">
      <Link
        href={`/blog/${encodeURIComponent(post.slug)}`}
        className="block overflow-hidden border-b border-[#1C1C1A]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#C4552D]"
      >
        <Image
          src={imageSrc}
          alt={post.title}
          width={1376}
          height={768}
          sizes="(min-width: 768px) 50vw, 100vw"
          className="aspect-video w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
        />
      </Link>

      <div className="flex flex-1 flex-col justify-between p-6">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#575651]">
            <time dateTime={post.date}>{post.date}</time>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{post.readingTimeMinutes} min read</span>
            <span aria-hidden="true">·</span>
            <span>{post.author}</span>
          </div>

          <h2 className="font-display text-xl font-semibold tracking-tight text-[#1C1C1A]">
            <Link
              href={`/blog/${encodeURIComponent(post.slug)}`}
              className="rounded hover:text-[#C4552D] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            >
              {post.title}
            </Link>
          </h2>

          <p className="text-sm leading-relaxed text-[#4A4945]">
            {post.description}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#1C1C1A]/10 pt-4 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-[#5C6B4E]">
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

          <Link
            href={`/blog/${encodeURIComponent(post.slug)}`}
            className="rounded font-semibold text-[#C4552D] whitespace-nowrap hover:text-[#A64320] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4552D] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
          >
            Read article
          </Link>
        </div>
      </div>
    </article>
  );
}
