import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSitemapContent: vi.fn(),
  getSiteContentRouting: vi.fn(),
  getSiteLocaleConfig: vi.fn(),
  resolveSiteUrl: vi.fn()
}));

vi.mock('../../lib/database/sitemap.js', () => ({
  getSitemapContent: mocks.getSitemapContent
}));

vi.mock('../../lib/site-config.js', () => ({
  getSiteContentRouting: mocks.getSiteContentRouting,
  getSiteLocaleConfig: mocks.getSiteLocaleConfig
}));

vi.mock('../../lib/url/site-url.js', () => ({
  resolveSiteUrl: mocks.resolveSiteUrl
}));

import { GET } from '../sitemap.xml.ts';

describe('sitemap route', () => {
  beforeEach(() => {
    mocks.getSitemapContent.mockReset();
    mocks.getSiteContentRouting.mockReset();
    mocks.getSiteLocaleConfig.mockReset();
    mocks.resolveSiteUrl.mockReset();
  });

  it('maps the legacy article index page slug to the configured article base path', async () => {
    mocks.resolveSiteUrl.mockReturnValue('https://www.adastro.no');
    mocks.getSiteContentRouting.mockResolvedValue({
      articleBasePath: 'articles',
      articlePermalinkStyle: 'segment'
    });
    mocks.getSiteLocaleConfig.mockResolvedValue({
      defaultLocale: 'en',
      locales: ['en']
    });
    mocks.getSitemapContent.mockResolvedValue({
      posts: [],
      pages: [{ slug: 'blog', updatedAt: new Date('2026-03-11T08:26:41.356Z') }]
    });

    const response = await GET({
      request: new Request('https://www.adastro.no/sitemap.xml')
    } as any);

    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('<loc>https://www.adastro.no/en/articles</loc>');
    expect(body).not.toContain('<loc>https://www.adastro.no/en/blog</loc>');
  });

  it('includes all published articles and deduplicates taxonomy URLs per locale', async () => {
    mocks.resolveSiteUrl.mockReturnValue('https://example.com');
    mocks.getSiteContentRouting.mockResolvedValue({ articleBasePath: 'stories', articlePermalinkStyle: 'segment' });
    mocks.getSiteLocaleConfig.mockResolvedValue({ defaultLocale: 'en', locales: ['en', 'nb'] });
    mocks.getSitemapContent.mockImplementation(async (locale) => ({
      posts: Array.from({ length: 26 }, (_, index) => ({
        slug: `${locale}-${index}`,
        status: 'published',
        createdAt: new Date('2026-01-01'),
        updatedAt: new Date('2026-02-01'),
        tags: [{ slug: 'technical' }],
        categories: [{ slug: 'music' }]
      })),
      pages: []
    }));

    const response = await GET({ request: new Request('https://example.com/sitemap.xml') } as any);
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(xml.match(/<loc>/g)).toHaveLength(56);
    expect(xml).toContain('/en/stories/en-25</loc>');
    expect(xml).toContain('/nb/stories/nb-25</loc>');
    expect(xml).not.toContain('/nb/stories/en-');
  });
});
