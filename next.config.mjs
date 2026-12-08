import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCspHeader } from './lib/security/csp.mjs';

// Folder that contains this config file (the project root).
const projectRoot = path.dirname(fileURLToPath(import.meta.url));

// Basic security headers used by more than one route rule.
const baseSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

// Tells search engines not to index a page.
const noIndexHeader = { key: 'X-Robots-Tag', value: 'noindex, nofollow' };

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Fixes the "inferred your workspace root" warning.
  outputFileTracingRoot: projectRoot,

  // Hides the "N" logo shown during development.
  devIndicators: false,

  images: {
    formats: ['image/avif', 'image/webp'],
  },

  // Support 2 MB CSV uploads parsed inside Server Actions.
  experimental: {
    globalNotFound: true,
    serverActions: {
      bodySizeLimit: '3mb',
    },
  },

  // Redirect removed /ur marketing routes permanently to /.
  async redirects() {
    return [
      { source: '/ur', destination: '/', permanent: true },
      { source: '/ur/:path*', destination: '/', permanent: true },
    ];
  },

  // Noindex on private routes and preview deployments, plus security headers.
  async headers() {
    const isNonProdVercel =
      Boolean(process.env.VERCEL_ENV) && process.env.VERCEL_ENV !== 'production';

    const standardCsp = buildCspHeader({ allowIframeEmbed: false });
    const embedCsp = buildCspHeader({ allowIframeEmbed: true });

    return [
      // Public lead forms (can be embedded in an iframe).
      {
        source: '/f/:path*',
        headers: [
          noIndexHeader,
          { key: 'Content-Security-Policy-Report-Only', value: embedCsp },
        ],
      },
      // Private pages.
      { source: '/unsubscribe', headers: [noIndexHeader] },
      { source: '/app/:path*', headers: [noIndexHeader] },
      { source: '/admin/:path*', headers: [noIndexHeader] },
      // Every route except the public forms.
      {
        source: '/((?!f(?:/|$)).*)',
        headers: [
          ...(isNonProdVercel ? [noIndexHeader] : []),
          { key: 'Content-Security-Policy-Report-Only', value: standardCsp },
        ],
      },
      // Security headers for all routes.
      { source: '/(.*)', headers: baseSecurityHeaders },
    ];
  },
};

export default nextConfig;