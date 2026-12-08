import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  computeEmailIdempotencyKey,
  escapeHtml,
  renderReplyEmailHtml,
  sanitizeEmailHeaderText,
} from './html';
import {
  createUnsubscribeToken,
  verifyUnsubscribeToken,
} from './unsubscribe';

describe('unsubscribe HMAC tokens', () => {
  const originalSecret = process.env.UNSUBSCRIBE_SECRET;

  beforeEach(() => {
    process.env.UNSUBSCRIBE_SECRET = 'test-unsubscribe-secret-32-chars-ok';
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.UNSUBSCRIBE_SECRET;
    } else {
      process.env.UNSUBSCRIBE_SECRET = originalSecret;
    }
  });

  it('creates and verifies base64url tokens including emails with dots', () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const email = 'Jane.Doe+lead@Example.COM';

    const token = createUnsubscribeToken(tenantId, email);
    expect(token).not.toContain('=');
    expect(token).not.toContain('+');

    const verified = verifyUnsubscribeToken(token);
    expect(verified).toEqual({
      tenantId,
      email: 'jane.doe+lead@example.com',
    });
  });

  it('rejects tampered tokens, malformed inputs, and wrong secrets', () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const token = createUnsubscribeToken(tenantId, 'lead@example.com');

    const lastChar = token.slice(-1);
    const tampered = `${token.slice(0, -1)}${lastChar === 'a' ? 'b' : 'a'}`;
    expect(verifyUnsubscribeToken(tampered)).toBeNull();
    expect(verifyUnsubscribeToken('')).toBeNull();
    expect(verifyUnsubscribeToken('not-a-valid-token')).toBeNull();
    expect(verifyUnsubscribeToken(token.slice(0, Math.floor(token.length / 2)))).toBeNull();

    process.env.UNSUBSCRIBE_SECRET = 'completely-different-secret-value-123';
    expect(verifyUnsubscribeToken(token)).toBeNull();
  });
});

describe('email HTML escaping and idempotency', () => {
  it('escapes HTML tags and unsafe quotes in body and business name', () => {
    const html = renderReplyEmailHtml({
      bodyText: 'Hello <script>alert(1)</script>\n\nLine 2',
      businessName: 'Crescent <Estates> & Co',
      unsubscribeUrl: 'https://example.com/api/email/unsubscribe?t=abc',
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Crescent &lt;Estates&gt; &amp; Co');
    expect(html).toContain('unsubscribe here');
    expect(html).toContain('dir="ltr"');
  });

  it('sets dir="rtl" and lang="ur" on email body when replyLanguage is ur', () => {
    const html = renderReplyEmailHtml({
      bodyText: 'DHA Phase 6 details attached.',
      businessName: 'Crescent Estates',
      unsubscribeUrl: 'https://example.com/api/email/unsubscribe?t=abc',
      replyLanguage: 'ur',
    });

    expect(html).toContain('<html lang="ur">');
    expect(html).toContain('<div dir="rtl" lang="ur"');
    expect(html).toContain('<p dir="rtl"');
    expect(html).toContain('<p dir="ltr"');
  });

  it('strips header injection newlines and generates deterministic minute-bucket idempotency keys', () => {
    expect(sanitizeEmailHeaderText('Re: inquiry\r\nBcc: evil@test.com')).toBe(
      'Re: inquiry Bcc: evil@test.com'
    );

    const t1 = 1_700_000_040_000;
    const t2 = 1_700_000_050_000;
    const t3 = 1_700_000_120_000;
    const leadId = '11111111-1111-4111-8111-111111111111';

    expect(computeEmailIdempotencyKey(leadId, 'Re: Hi', 'Body', t1)).toBe(
      computeEmailIdempotencyKey(leadId, 'Re: Hi', 'Body', t2)
    );
    expect(computeEmailIdempotencyKey(leadId, 'Re: Hi', 'Body', t1)).not.toBe(
      computeEmailIdempotencyKey(leadId, 'Re: Hi', 'Body', t3)
    );
    expect(escapeHtml(`"test"`)).toBe('&quot;test&quot;');
  });
});
