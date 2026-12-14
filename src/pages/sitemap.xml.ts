import type { APIRoute } from 'astro';
import { SitemapGenerator } from '../lib/seo/sitemap-generator.js';
import { getSitemapContent } from '../lib/database/sitemap.js';
import { getSiteContentRouting, getSiteLocaleConfig } from '../lib/site-config.js';
import { buildLocalizedPagePath } from '../lib/routing/articles.js';
import { resolveSiteUrl } from '../lib/url/site-url.js';

export const GET: APIRoute = async ({ request }) => {
  try {
    const siteUrl = resolveSiteUrl(request, import.meta.env.SITE);
    const [contentRouting, localeConfig] = await Promise.all([
      getSiteContentRouting(),
      getSiteLocaleConfig()
    ]);

    const allEntries = [];
    for (const locale of localeConfig.locales) {
      const { posts, pages } = await getSitemapContent(locale);

      const localeGenerator = new SitemapGenerator(siteUrl, {
        articleBasePath: contentRouting.articleBasePath,
        articlePermalinkStyle: contentRouting.articlePermalinkStyle,
        localePrefix: locale
      });

      const pageEntries = pages.map((page) => ({
        url: `${siteUrl}${buildLocalizedPagePath(page.slug, {
          basePath: contentRouting.articleBasePath,
          permalinkStyle: contentRouting.articlePermalinkStyle,
          localePrefix: locale
        })}`,
        lastmod: page.updatedAt.toISOString().split('T')[0],
        changefreq: 'weekly' as const,
        priority: page.slug === 'home' ? 1.0 : 0.7
      }));

      for (const entry of localeGenerator.collectEntries(posts, pageEntries)) allEntries.push(entry);
    }

    const dedupedByUrl = new Map<string, (typeof allEntries)[number]>();
    allEntries.forEach((entry) => {
      if (!dedupedByUrl.has(entry.url)) {
        dedupedByUrl.set(entry.url, entry);
      }
    });

    const sitemapGenerator = new SitemapGenerator(siteUrl, {
      articleBasePath: contentRouting.articleBasePath,
      articlePermalinkStyle: contentRouting.articlePermalinkStyle
    });
    const sitemapXml = sitemapGenerator.generateXML(Array.from(dedupedByUrl.values()));

    return new Response(sitemapXml, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml',
        'Cache-Control': 'public, max-age=3600' // Cache for 1 hour
      }
    });
  } catch (error) {
    console.error('Error generating sitemap:', error);
    return new Response('Error generating sitemap', { status: 500 });
  }
};
