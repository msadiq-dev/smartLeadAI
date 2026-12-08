import {
  isValidElement,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import type { MDXRemoteProps } from 'next-mdx-remote/rsc';
import { slugifyHeading } from '@/lib/blog/posts';

function extractText(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(extractText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(children)) {
    return extractText(children.props.children);
  }
  return '';
}

function isSafeHref(href: string | undefined): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function createMdxComponents(): NonNullable<MDXRemoteProps['components']> {
  const seenIds = new Map<string, number>();

  const nextHeadingId = (children: ReactNode) => {
    const text = extractText(children).trim();
    const baseId = slugifyHeading(text) || 'section';
    const count = seenIds.get(baseId) ?? 0;
    seenIds.set(baseId, count + 1);
    return count === 0 ? baseId : `${baseId}-${count + 1}`;
  };

  return {
    h2: ({ children, id: existingId, ...props }: ComponentPropsWithoutRef<'h2'>) => {
      const id = existingId || nextHeadingId(children);
      return (
        <h2
          id={id}
          {...props}
          className="mt-10 scroll-mt-8 font-display text-2xl font-semibold tracking-tight text-[#1C1C1A]"
        >
          {children}
        </h2>
      );
    },
    h3: ({ children, id: existingId, ...props }: ComponentPropsWithoutRef<'h3'>) => {
      const id = existingId || nextHeadingId(children);
      return (
        <h3
          id={id}
          {...props}
          className="mt-7 scroll-mt-8 font-display text-lg font-semibold text-[#1C1C1A]"
        >
          {children}
        </h3>
      );
    },
    p: ({ children }: ComponentPropsWithoutRef<'p'>) => (
      <p className="mt-4 text-base leading-relaxed text-[#4A4945]">
        {children}
      </p>
    ),
    ul: ({ children }: ComponentPropsWithoutRef<'ul'>) => (
      <ul className="mt-4 list-disc space-y-2 pl-6 text-base leading-relaxed text-[#4A4945]">
        {children}
      </ul>
    ),
    ol: ({ children }: ComponentPropsWithoutRef<'ol'>) => (
      <ol className="mt-4 list-decimal space-y-2 pl-6 text-base leading-relaxed text-[#4A4945]">
        {children}
      </ol>
    ),
    li: ({ children }: ComponentPropsWithoutRef<'li'>) => (
      <li className="pl-1">{children}</li>
    ),
    strong: ({ children }: ComponentPropsWithoutRef<'strong'>) => (
      <strong className="font-semibold text-[#1C1C1A]">{children}</strong>
    ),
    blockquote: ({ children }: ComponentPropsWithoutRef<'blockquote'>) => (
      <blockquote className="mt-6 rounded-xl border border-[#1C1C1A]/15 bg-[#FAF7F2] px-5 py-4 text-sm leading-relaxed text-[#4A4945] italic">
        {children}
      </blockquote>
    ),
    code: ({ children }: ComponentPropsWithoutRef<'code'>) => (
      <code className="rounded bg-[#F4EFE6] px-1.5 py-0.5 font-mono text-xs text-[#1C1C1A]">
        {children}
      </code>
    ),
    hr: () => <hr className="my-8 border-[#1C1C1A]/12" />,
    a: ({ href, children }: ComponentPropsWithoutRef<'a'>) => {
      const safeHref = isSafeHref(href) ? href! : '#';
      if (safeHref.startsWith('/') || safeHref.startsWith('#')) {
        return (
          <Link
            href={safeHref}
            className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
          >
            {children}
          </Link>
        );
      }
      return (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[#C4552D] underline underline-offset-4 hover:text-[#A64320]"
        >
          {children}
        </a>
      );
    },
  };
}
