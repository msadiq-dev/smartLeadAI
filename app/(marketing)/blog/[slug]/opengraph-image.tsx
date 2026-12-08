import { ImageResponse } from 'next/og';
import { getBlogPostBySlug } from '@/lib/blog/posts';
import { SITE } from '@/lib/seo/site';

export const runtime = 'nodejs';
export const alt = `${SITE.name} Blog`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

function formatSlugFallback(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export default async function BlogOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await getBlogPostBySlug(slug);
  const title = post?.title || formatSlugFallback(slug) || `${SITE.name} Blog`;
  const description =
    post?.description ||
    'Practical guides on lead capture, WhatsApp follow-ups, and AI replies for service teams.';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          backgroundColor: '#FAF7F2',
          color: '#1C1C1A',
          fontFamily: 'sans-serif',
          borderTop: '12px solid #C4552D',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 24,
            fontWeight: 600,
            color: '#5C6B4E',
          }}
        >
          <span>{SITE.name} · Editorial</span>
          {post?.date ? (
            <span style={{ color: '#575651', fontWeight: 400 }}>{post.date}</span>
          ) : null}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: 54,
              fontWeight: 700,
              lineHeight: 1.15,
              letterSpacing: '-0.02em',
              maxWidth: '1000px',
              color: '#1C1C1A',
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: 26,
              lineHeight: 1.4,
              color: '#4A4945',
              maxWidth: '940px',
            }}
          >
            {description}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid rgba(28, 28, 26, 0.16)',
            paddingTop: '24px',
            fontSize: 20,
            color: '#575651',
          }}
        >
          <span>{post?.author || `${SITE.name} Editorial`}</span>
          <span style={{ color: '#C4552D', fontWeight: 600 }}>smartlead.ai</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
