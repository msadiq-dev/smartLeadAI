import { describe, expect, it } from 'vitest';
import {
  buildCorsHeaders,
  evaluateCors,
  getRequestSiteOrigins,
  normalizeOrigin,
} from './cors';

describe('public intake CORS helper', () => {
  const sameOrigins = getRequestSiteOrigins({
    nextUrlOrigin: 'https://app.smartlead.pk',
    siteUrl: 'https://smartlead.pk',
  });

  it('normalizes valid http/https origins and rejects invalid schemes', () => {
    expect(normalizeOrigin('https://Agency.PK/contact')).toBe(
      'https://agency.pk'
    );
    expect(normalizeOrigin('javascript:alert(1)')).toBeNull();
    expect(normalizeOrigin('')).toBeNull();
  });

  it('allows same-origin and non-browser requests without origin', () => {
    expect(evaluateCors(null, sameOrigins, null)).toEqual({
      allowed: true,
      isCrossOrigin: false,
      allowOriginHeader: null,
    });

    expect(evaluateCors('https://app.smartlead.pk', sameOrigins, null)).toEqual(
      {
        allowed: true,
        isCrossOrigin: false,
        allowOriginHeader: 'https://app.smartlead.pk',
      }
    );
  });

  it('blocks unknown cross-origin requests by default and allows configured allowed_origins', () => {
    expect(
      evaluateCors('https://untrusted.example', sameOrigins, null).allowed
    ).toBe(false);

    expect(
      evaluateCors('https://untrusted.example', sameOrigins, [
        'https://partner-agency.pk',
      ]).allowed
    ).toBe(false);

    expect(
      evaluateCors('https://partner-agency.pk', sameOrigins, [
        'https://partner-agency.pk/embed',
      ])
    ).toEqual({
      allowed: true,
      isCrossOrigin: true,
      allowOriginHeader: 'https://partner-agency.pk',
    });
  });

  it('never emits wildcard Access-Control-Allow-Origin headers', () => {
    const headers = buildCorsHeaders('https://partner-agency.pk');
    expect(headers['Access-Control-Allow-Origin']).toBe(
      'https://partner-agency.pk'
    );
    expect(headers['Access-Control-Allow-Origin']).not.toBe('*');
    expect(headers.Vary).toBe('Origin');
  });
});
