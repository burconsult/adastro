import { getPublishedPosts } from '@/lib/astro-helpers';
import { getSiteContentPreferences } from '@/lib/site-config';
import type { PageSection } from '@/lib/types';

// Stored sections may predate the current validators. Never pass an undefined
// limit to getPublishedPosts, which would request the entire archive.
export function articleFeedCount(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) ? Math.max(1, Math.min(6, value)) : 3;
}

export async function loadArticleFeed(sections: Pick<PageSection, 'type' | 'content'>[], locale: string) {
  let limit = 0;
  let needsExcerpt = false;
  for (const section of sections) {
    if (section.type !== 'article_feed') continue;
    limit = Math.max(limit, articleFeedCount(section.content?.count));
    if (section.content?.showExcerpt !== false) needsExcerpt = true;
  }
  if (!limit) return null;

  // Share the largest requested window and let each layout take its own slice.
  const [posts, preferences] = await Promise.all([
    getPublishedPosts(limit, 0, locale),
    needsExcerpt ? getSiteContentPreferences() : null
  ]);
  return { posts, excerptLength: preferences?.excerptLength ?? 0 };
}
