import { ImageResponse } from 'next/og';
import { SITE } from '@/lib/seo/site';

export const alt = `${SITE.name} — AI Lead Qualification & Follow-Up`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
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
            fontSize: 26,
            fontWeight: 700,
            color: '#1C1C1A',
          }}
        >
          <span>{SITE.name}</span>
          <span
            style={{
              fontSize: 18,
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#5C6B4E',
            }}
          >
            Pakistan Real Estate
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: 60,
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: '-0.02em',
              maxWidth: '960px',
              color: '#1C1C1A',
            }}
          >
            Qualify leads faster in English, Urdu &amp; Roman Urdu
          </div>
          <div
            style={{
              fontSize: 28,
              lineHeight: 1.4,
              color: '#4A4945',
              maxWidth: '900px',
            }}
          >
            Capture inquiries, draft grounded replies with Gemini AI, and send
            with human approval.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid rgba(28, 28, 26, 0.16)',
            paddingTop: '24px',
            fontSize: 22,
            color: '#575651',
          }}
        >
          <span>Built for Pakistani agencies &amp; service teams</span>
          <span style={{ color: '#C4552D', fontWeight: 600 }}>
            WhatsApp · Email · Hosted Forms
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
