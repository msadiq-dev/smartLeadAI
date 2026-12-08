import type { Metadata, Viewport } from 'next';
import { getSiteMetadataBase, SITE } from './site';

export const baseRootMetadata: Metadata = {
  metadataBase: getSiteMetadataBase(),
  title: {
    template: `%s | ${SITE.name}`,
    default: SITE.name,
  },
  description: SITE.defaultDescription,
};

export const baseRootViewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};
