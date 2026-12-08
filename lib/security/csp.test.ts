import { describe, expect, it } from 'vitest';
import { GET as getHealth } from '../../app/api/health/route';
import { stripHeaderControlChars } from '../validation/contact';
import { buildCspHeader } from './csp.mjs';

describe('CSP header builder', () => {
  it('allows self, configured Supabase origin, Turnstile, and self-hosted fonts', () => {
    const csp = buildCspHeader({
      supabaseUrl: 'https://demo-project.supabase.co',
      isDev: false,
      allowIframeEmbed: false,
    });

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-src 'self' https://challenges.cloudflare.com");
    expect(csp).toContain(
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://demo-project.supabase.co wss://demo-project.supabase.co https://challenges.cloudflare.com"
    );
    expect(csp).toContain("font-src 'self' data:");
    expect(csp).toContain("frame-ancestors 'self'");
  });

  it('allows customer iframe embedding on /f/ routes while locking down standard pages', () => {
    const embedCsp = buildCspHeader({
      supabaseUrl: '',
      isDev: false,
      allowIframeEmbed: true,
    });

    expect(embedCsp).toContain(
      "frame-ancestors 'self' https: http://localhost:* http://127.0.0.1:*"
    );
  });
});

describe('/api/health route', () => {
  it('returns { ok: true } with no-store caching and no secret or version leakage', async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({ ok: true });
  });
});

describe('stripHeaderControlChars', () => {
  it('strips CR/LF, NUL, quotes, and angle brackets from email header fields', () => {
    const cleaned = stripHeaderControlChars(
      'Ali <ali@evil.com>\r\nBcc: victim@example.com"'
    );
    expect(cleaned).toBe('Ali  ali@evil.com Bcc: victim@example.com');
    expect(cleaned).not.toMatch(/[\r\n\0<>"]/);
  });
});
