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
    plugins: [tailwindcss()],
    // Bundle the CommonJS sanitizer with its ESM parser. Some Node 22
    // serverless runtimes disable synchronous require() of ESM.
    // Resolve the sanitizer's nested dependencies before Vercel flattens
    // the bundle, especially escape-string-regexp v4 and entities v8.
    ssr: { noExternal: ['sanitize-html', 'htmlparser2', 'escape-string-regexp', 'entities'] },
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
