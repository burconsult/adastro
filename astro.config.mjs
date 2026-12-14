// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';
import react from '@astrojs/react';
import vercel from '@astrojs/vercel';
import netlify from '@astrojs/netlify';
import { FALLBACK_SITE_URL, normalizeCanonicalSiteUrl } from './src/lib/url/canonical-site.js';

const normalizedAdapter = process.env.ASTRO_ADAPTER?.trim().toLowerCase();
const platformAdapter = process.env.NETLIFY
  ? 'netlify'
  : 'vercel';
const resolvedAdapter = normalizedAdapter === 'netlify' || normalizedAdapter === 'vercel'
  ? normalizedAdapter
  : platformAdapter;

const NETLIFY_EXCLUDE_FILES = [
  './.git/**',
  './.netlify/v1/**',
  './.netlify/functions/**',
  './.netlify/functions-internal/**',
  './.vercel/**',
  './docs/**',
  './external_docs/**',
  './release/**',
  './tests/**',
  './**/.DS_Store'
];

const adapter = resolvedAdapter === 'netlify'
  ? netlify({ excludeFiles: NETLIFY_EXCLUDE_FILES })
  : vercel({ imageService: true });

const resolvedSiteUrl = normalizeCanonicalSiteUrl(process.env.SITE_URL) || FALLBACK_SITE_URL;

// https://astro.build/config
export default defineConfig({
  site: resolvedSiteUrl,
  output: 'server', // Enable server-side rendering for API routes
  adapter,
  prefetch: {
    prefetchAll: false,
    defaultStrategy: 'viewport'
  },
  vite: {
    plugins: [
      tailwindcss(),
      {
        // Serverless runtimes may disable synchronous require() of ESM.
        // Bundle the sanitizer and its parser for deploys. During dev the
        // CommonJS entry needs Node's native loader, not Vite's ESM runner.
        name: 'bundle-server-sanitizer',
        apply: 'build',
        config: () => ({
          ssr: {
            noExternal: [
              'sanitize-html', 'htmlparser2', 'entities', 'escape-string-regexp',
              'is-plain-object', 'parse-srcset', 'launder', 'dayjs',
              'postcss', 'nanoid', 'picocolors', 'source-map-js'
            ]
          }
        })
      }
    ],
    build: {
      // Keep script assets as file URLs (never inline as data: URIs),
      // so strict CSP script-src 'self' continues to work.
      assetsInlineLimit: 0
    }
  },

  integrations: [
    react({
      include: ['**/react/*', '**/components/**/*.tsx', '**/components/**/*.jsx']
    })
  ],
  image: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co'
      }
    ]
  }
});
