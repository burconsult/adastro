// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublishedPostPage, getPublishedPosts, normalizeSearchQuery } from '../../astro-helpers.js';
import { PostRepository } from '../repositories/post-repository.js';
import type { BlogPost } from '../../types/index.js';
import { getNavigationPageTitles } from '../navigation.js';
import { getSitemapContent } from '../sitemap.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../supabase.js', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('https://test.supabase.co', 'test-key', { global: { fetch: request } });
  return { supabase: client, supabaseAdmin: client };
});
vi.mock('../../site-config.js', () => ({}));
vi.mock('../../services/settings-service.js', () => ({
  SettingsService: class {
    async getSettings() {
      return { 'content.tagLabelsByLocale': { travel: { nb: 'Reise' } } };
    }
  }
}));

const created = '2026-01-01T00:00:00Z';
const row = {
  id: 'id', slug: 'post', title: 'Article', locale: 'nb', status: 'published',
  created_at: created, updated_at: created, published_at: created,
  author: { id: 'author', name: 'Ada', slug: 'ada', created_at: created, updated_at: created },
  image: { storage_path: '/cover.webp', created_at: created },
  post_tags: [{ tags: { name: 'Travel', slug: 'travel', created_at: created } }],
  post_categories: [{ categories: { name: 'News', slug: 'news', created_at: created } }]
};
const respond = (rows: unknown[], total = rows.length) =>
  Response.json(rows, { headers: { 'Content-Range': `0-${rows.length - 1}/${total}` } });
const params = (index = 0) => new URL(request.mock.calls[index][0]).searchParams;

beforeEach(() => {
  request.mockReset();
});

describe('content counts', () => {
  it('reads exact HEAD counts including zero without hydrating post rows', async () => {
    request.mockResolvedValueOnce(new Response(null, { headers: { 'Content-Range': '*/2075' } }));
    request.mockResolvedValueOnce(new Response(null, { headers: { 'Content-Range': '*/0' } }));
    const repo = new PostRepository(true);
    expect(await repo.count()).toBe(2075);
    expect(await repo.countByStatus('scheduled')).toBe(0);
    expect(params().has('status')).toBe(false);
    expect(params(1).get('status')).toBe('eq.scheduled');
    for (const [, options] of request.mock.calls) {
      expect(options.method).toBe('HEAD');
      expect(new Headers(options.headers).get('prefer')).toContain('count=exact');
    }
  });
});

describe('published archives', () => {
  it('requests only page 3 of 25 posts with stable publication order, public relations, and localized labels', async () => {
    request.mockResolvedValueOnce(respond([row], 25));
    const archive = await getPublishedPostPage({ locale: 'nb', perPage: 10, page: '3' });
    expect(archive?.pagination).toMatchObject({ currentPage: 3, totalPages: 3, hasNextPage: false, prevPage: 2 });
    expect(archive?.posts[0]).toMatchObject({
      tags: [{ name: 'Reise' }],
      author: { name: 'Ada' },
      featuredImage: { url: '/cover.webp' }
    });
    expect(request).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(params())).toMatchObject({
      status: 'eq.published', locale: 'eq.nb', limit: '10', offset: '20',
      order: 'published_at.desc.nullslast,created_at.desc,id.desc'
    });
    expect(params().get('select')).not.toMatch(/email|original_|uploaded_by/);
    expect(new Headers(request.mock.calls[0][1].headers).get('prefer')).toContain('count=exact');
  });

  it('filters taxonomy before paginating and reports out-of-range pages as missing', async () => {
    const tagId = '750e8400-e29b-41d4-a716-446655440020';
    request.mockResolvedValueOnce(respond([], 8));
    expect(await getPublishedPostPage({ locale: 'nb', perPage: 10, tagId, page: '2' })).toBeNull();
    expect(params().get('select')).toContain('post_tags!inner');
    expect(params().get('post_tags.tag_id')).toBe('eq.' + tagId);
  });

  it('does not query when a search is too short or the page is malformed', async () => {
    const options = { locale: 'nb', perPage: 10 };
    for (const page of ['-1', '2x', '0', '1.5', '999999999999999999999']) {
      expect(await getPublishedPostPage({ ...options, page })).toBeNull();
    }
    expect((await getPublishedPostPage({ ...options, search: 'x' }))?.posts).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it('bounds search and passes punctuation as literal text to every search field', async () => {
    expect(normalizeSearchQuery('  abc\nxyz ')).toBe('abc xyz');
    expect(normalizeSearchQuery('a'.repeat(101))).toHaveLength(100);
    const search = 'A.*%_"),status.eq.draft';
    request.mockResolvedValueOnce(respond([row], 41));
    const result = await getPublishedPostPage({ locale: 'nb', perPage: 12, search });
    expect(result?.total).toBe(41);
    const value = JSON.stringify('A\\.\\*%_"\\),status\\.eq\\.draft');
    expect(params().get('or')).toBe(`(title.imatch.${value},excerpt.imatch.${value},content.imatch.${value})`);
    expect(params().get('status')).toBe('eq.published');
  });

  it('continues static path enumeration beyond the first response', async () => {
    request.mockResolvedValueOnce(respond([row, row], 3)).mockResolvedValueOnce(respond([row], 3));
    expect(await getPublishedPosts(undefined, 0, 'nb')).toHaveLength(3);
    expect(params(1).get('offset')).toBe('2');
  });
});

describe('post edits', () => {
  it.each([undefined, new Date('2001-01-01'), new Date('invalid')])(
    'requires a valid future publication date when entering the schedule (%s)', async (publishedAt) => {
      const repo = new PostRepository(true);
      const schedule = { status: 'scheduled', publishedAt } as const;
      await expect(repo.create({
        title: 'Post', slug: 'post', authorId: 'author', content: 'Content', ...schedule
      })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(request).not.toHaveBeenCalled();

      request.mockResolvedValueOnce(Response.json({ ...row, status: 'draft' }));
      await expect(repo.update('id', schedule)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(request).toHaveBeenCalledTimes(1);
    }
  );

  it.each(['draft', 'published'] as const)('resets the queued date when switching to %s', async (status) => {
    request.mockResolvedValueOnce(Response.json({ ...row, published_at: '2099-01-01T00:00:00Z', status: 'scheduled' }))
      .mockResolvedValueOnce(Response.json([]));
    await expect(new PostRepository(true).update('id', { status })).rejects.toThrow('Reload');
    const patch = JSON.parse(request.mock.calls[1][1].body);
    if (status === 'draft') {
      expect(patch.published_at).toBeNull();
    } else {
      expect(Date.parse(patch.published_at)).toBeLessThanOrEqual(Date.now());
    }
  });

  it('deduplicates taxonomy links before validation and replacement', async () => {
    const repo = new PostRepository(true);
    const term = '750e8400-e29b-41d4-a716-446655440020';
    const duplicates = [term, term.toUpperCase(), term];
    const validate = vi.spyOn(repo, 'validateUpdate').mockResolvedValue();
    request.mockResolvedValueOnce(Response.json(row)).mockResolvedValueOnce(Response.json([row]))
      .mockResolvedValueOnce(respond([])).mockResolvedValueOnce(respond([{ post_id: 'id' }]))
      .mockResolvedValueOnce(respond([])).mockResolvedValueOnce(respond([{ post_id: 'id' }]));
    vi.spyOn(repo as any, 'populateRelations').mockResolvedValue(row);
    await repo.update('id', { categoryIds: duplicates, tagIds: duplicates }, { skipVersion: true });
    expect(validate.mock.calls[0][0]).toMatchObject({ categoryIds: [term], tagIds: [term] });
    expect(JSON.parse(request.mock.calls[3][1].body)).toEqual([{ post_id: 'id', category_id: term }]);
    expect(JSON.parse(request.mock.calls[5][1].body)).toEqual([{ post_id: 'id', tag_id: term }]);
  });

  it('does not unpublish a live post when a caller tries to schedule it directly', async () => {
    request.mockResolvedValueOnce(Response.json(row));
    await expect(new PostRepository(true).update('id', { status: 'scheduled' })).rejects.toMatchObject({
      code: 'CONFLICT', message: expect.stringContaining('Schedule a revision')
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('checks status again if a scheduled post went live mid-save', async () => {
    request.mockResolvedValueOnce(Response.json({ ...row, status: 'scheduled' })).mockResolvedValueOnce(Response.json([]));
    await expect(new PostRepository(true).update('id', { status: 'scheduled' })).rejects.toThrow('Reload');
    expect(params(1).get('status')).toBe('eq.scheduled');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('rejects a stale token before changing categories, tags, or history', async () => {
    request.mockResolvedValueOnce(Response.json(row));
    const patch = { title: 'Stale title', categoryIds: [], tagIds: [] };
    const options = { expectedUpdatedAt: '2025-12-31T23:59:59.999Z' };
    await expect(new PostRepository(true).update('id', patch, options)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('uses the original microsecond value and author as write conditions after validating a JS timestamp', async () => {
    const updated_at = '2026-01-01T00:00:00.123456+00:00';
    request.mockResolvedValueOnce(Response.json({ ...row, updated_at, author_id: 'author' }))
      .mockResolvedValueOnce(Response.json([]));
    await expect(new PostRepository(true).update('id', { title: 'Change' }, {
      expectedUpdatedAt: '2026-01-01T00:00:00.123Z', expectedAuthorId: 'author'
    })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(params(1).get('updated_at')).toBe('eq.' + updated_at);
    expect(params(1).get('author_id')).toBe('eq.author');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('forwards the edit condition and restores snapshot content and blocks together', async () => {
    const snapshot = { title: 'Version', content: '<p>Original</p>', blocks: { blocks: [{ type: 'paragraph' }] } };
    request.mockResolvedValueOnce(Response.json({ id: 'version', post_id: 'id', snapshot, created_at: created }));
    const repo = new PostRepository(true);
    const update = vi.spyOn(repo, 'update').mockResolvedValue({} as BlogPost);
    const conditions = { expectedUpdatedAt: created, expectedAuthorId: 'author' };
    await repo.restoreVersion('id', 'version', { ...conditions, preserveAuthorId: true });
    expect(update).toHaveBeenCalledWith('id', expect.objectContaining({ ...snapshot, authorId: undefined }),
      expect.objectContaining(conditions));
  });
});

describe('navigation and sitemap projections', () => {
  it('resolves only linked titles in both locales in one request, preferring current locale', async () => {
    request.mockResolvedValueOnce(respond([
      { slug: 'about', locale: 'nb', title: 'Om' },
      { slug: 'about', locale: 'en', title: 'About' },
      { slug: 'contact', locale: 'en', title: 'Contact' }
    ]));
    const { localizedPageTitlesBySlug, defaultLocalePageTitlesBySlug } = await getNavigationPageTitles(
      ['about', 'about', 'contact'].map((pageSlug) => ({ pageSlug, href: '/' + pageSlug, label: '' })), 'nb', 'en'
    );
    expect(request).toHaveBeenCalledTimes(1);
    expect(Object.fromEntries(params())).toMatchObject({
      status: 'eq.published', select: 'slug,title,locale', locale: 'in.(nb,en)', slug: 'in.(about,contact)'
    });
    expect(Object.fromEntries(localizedPageTitlesBySlug)).toEqual({ about: 'Om', contact: 'Contact' });
    expect(defaultLocalePageTitlesBySlug.get('about')).toBe('About');
  });

  it('reads complete sitemap projections even when the API caps response rows below the batch size', async () => {
    request.mockImplementation(async (input: string) => {
      const url = new URL(input);
      const total = url.pathname.endsWith('/posts') ? 25 : 12;
      const offset = Number(url.searchParams.get('offset'));
      return respond(Array.from({ length: Math.min(10, total - offset) }, (_, i) => ({
        ...row, slug: 'entry-' + (i + offset)
      })), total);
    });
    const { posts, pages } = await getSitemapContent('nb');
    expect(posts).toHaveLength(25);
    expect(posts.at(-1)?.slug).toBe('entry-24');
    expect(pages).toHaveLength(12);
    expect(request).toHaveBeenCalledTimes(5);
    for (const [input] of request.mock.calls) {
      const query = new URL(input).searchParams;
      expect(Object.fromEntries(query)).toMatchObject({ status: 'eq.published', locale: 'eq.nb', order: 'id.asc' });
      expect(query.get('select')).not.toMatch(/\*|blocks|content|author/);
    }
  });
});
