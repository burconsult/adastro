import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublishedPosts } from '@/lib/astro-helpers';
import { getSiteContentPreferences } from '@/lib/site-config';
import { articleFeedCount, loadArticleFeed } from '../article-feed';

vi.mock('@/lib/astro-helpers', () => ({ getPublishedPosts: vi.fn(async () => []) }));
vi.mock('@/lib/site-config', () => ({
  getSiteContentPreferences: vi.fn(async () => ({ excerptLength: 180, postsPerPage: 10 }))
}));

beforeEach(() => vi.clearAllMocks());

describe('page article feeds', () => {
  it('skips all article and preference lookups on existing pages', async () => {
    expect(await loadArticleFeed([{ type: 'feature_grid', content: {} }], 'en')).toBeNull();
    expect(getPublishedPosts).not.toHaveBeenCalled();
    expect(getSiteContentPreferences).not.toHaveBeenCalled();
  });

  it('shares one localized published window across different layouts and sizes', async () => {
    const feed = await loadArticleFeed([
      { type: 'article_feed', content: { layout: 'magazine', count: 2 } },
      { type: 'article_feed', content: { layout: 'grid', count: 5, showExcerpt: false } },
      { type: 'article_feed', content: { layout: 'list', count: 1 } }
    ], 'nb');
    expect(getPublishedPosts).toHaveBeenCalledExactlyOnceWith(5, 0, 'nb');
    expect(getSiteContentPreferences).toHaveBeenCalledOnce();
    expect(feed?.excerptLength).toBe(180);
  });

  it('keeps the empty feed distinct from a missing section and skips unused preferences', async () => {
    const feed = await loadArticleFeed([{ type: 'article_feed', content: { showExcerpt: false } }], 'es');
    expect(getPublishedPosts).toHaveBeenCalledExactlyOnceWith(3, 0, 'es');
    expect(getSiteContentPreferences).not.toHaveBeenCalled();
    expect(feed?.posts).toEqual([]);
  });

  it('bounds saved counts even if an old record bypassed current write validation', () => {
    expect([undefined, null, 0, -1, 2.5, '5', 4, 200, Infinity].map(articleFeedCount))
      .toEqual([3, 3, 1, 1, 3, 3, 4, 6, 3]);
  });
});
