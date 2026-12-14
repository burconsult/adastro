import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readPreview } from '../preview';

const auth = vi.hoisted(() => vi.fn());
const existing = vi.hoisted(() => vi.fn());
const image = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth/auth-helpers', () => ({ requireAuthor: auth }));
vi.mock('@/lib/site-config', () => ({ getSiteLocaleConfig: async () => ({ locales: ['en', 'nb'] }) }));
vi.mock('@/lib/database/repositories/post-repository', () => ({
  PostRepository: class { findById = existing; }
}));
vi.mock('@/lib/database/repositories/author-repository', () => ({
  AuthorRepository: class { async findByIdOrThrow(id: string) { return { id, name: 'Author' }; } }
}));
vi.mock('@/lib/database/repositories/media-repository', () => ({
  MediaRepository: class { findById = image; }
}));
vi.mock('@/lib/i18n/content-localizations', () => ({ localizeBlogPost: async (value: unknown) => value }));

const authorId = '550e8400-e29b-41d4-a716-446655440101';
const id = '950e8400-e29b-41d4-a716-446655440030';
const mediaId = '850e8400-e29b-41d4-a716-446655440001';
const post = {
  id, authorId, title: 'Draft', slug: 'draft', locale: 'en', categoryIds: [], tagIds: [],
  blocks: { blocks: [{ type: 'paragraph', data: { text: 'Unsaved' } }] }, content: ''
};
const page = {
  title: 'Page', slug: 'about', locale: 'nb',
  sections: [{ type: 'hero', content: { heading: 'New header' } }, { type: 'cta' }]
};

function preview(kind: string, payload: object, method = 'POST', type = 'application/json', headers: Record<string, string> = {}) {
  return readPreview(new Request('http://localhost/api/admin/preview', {
    method, headers: { 'content-type': type, ...headers },
    body: method === 'GET' ? undefined : JSON.stringify({ kind, payload })
  }));
}

beforeEach(() => {
  auth.mockResolvedValue({ role: 'author', authorId });
  existing.mockResolvedValue({ id, author: { id: authorId }, status: 'published' });
  image.mockResolvedValue({ id: mediaId, url: '/cover.jpg' });
});

describe('private draft preview', () => {
  it('accepts only signed-in editors posting JSON', async () => {
    expect(await preview('post', post, 'GET')).toMatchObject({ status: 405 });
    expect(await preview('post', post, 'POST', 'text/plain')).toMatchObject({ status: 415 });
    auth.mockRejectedValueOnce(new Error('No session'));
    const result = await preview('post', post);
    expect(result).toMatchObject({ status: 403 });
    expect((result as Response).headers.get('cache-control')).toBe('no-store');
  });

  it('limits authors to their own existing or new posts', async () => {
    expect(await preview('page', page)).toMatchObject({ status: 403 });
    expect(await preview('post', { ...post, id: undefined, authorId: id })).toMatchObject({ status: 403 });
    existing.mockResolvedValueOnce({ author: { id } });
    expect(await preview('post', post)).toMatchObject({ status: 403 });
    existing.mockResolvedValueOnce(null);
    expect(await preview('post', post)).toMatchObject({ status: 404 });
  });

  it('renders unsaved blocks with actual media, ignoring client-supplied author and asset records', async () => {
    const result = await preview('post', {
      ...post, author: { name: 'Fake' }, featuredImageId: mediaId, featuredImage: { url: '/other' }
    });
    expect(result).toMatchObject({ kind: 'post', post: {
      author: { name: 'Author' }, content: expect.stringContaining('Unsaved'),
      featuredImage: { url: '/cover.jpg' }
    } });
    image.mockResolvedValueOnce(null);
    expect(await preview('post', { ...post, featuredImageId: mediaId })).toMatchObject({ status: 422 });
  });

  it('selects only installed themes and explicit display modes for private previews', async () => {
    const headers = { 'X-AdAstro-Preview-Theme': 'nordic-modern', 'X-AdAstro-Preview-Mode': 'dark' };
    const theme = { preset: 'nordic-modern', mode: 'dark' };
    expect(await preview('post', post, 'POST', 'application/json', headers)).toMatchObject({ theme });
    expect(await preview('page', page, 'POST', 'application/json', headers)).toMatchObject({ status: 403 });
    auth.mockResolvedValue({ role: 'admin' });
    expect(await preview('page', page, 'POST', 'application/json', headers)).toMatchObject({ theme });
    const bad = await preview('page', page, 'POST', 'application/json', {
      'X-AdAstro-Preview-Theme': 'https://example.com/theme.css', 'X-AdAstro-Preview-Mode': 'dark inject'
    });
    if (bad instanceof Response) throw new Error('Expected a preview');
    expect(bad.theme).toEqual({});
  });

  it('uses the section and locale rules from publishing', async () => {
    auth.mockResolvedValue({ role: 'admin' });
    expect(await preview('page', page)).toMatchObject({
      kind: 'page', locale: 'nb', page: { template: 'landing', sections: [
        { type: 'hero', orderIndex: 0, content: { heading: 'New header' } }, { type: 'cta', orderIndex: 1 }
      ] }
    });
    expect(await preview('page', { ...page, locale: 'fr' })).toMatchObject({ status: 400 });
    expect(await preview('page', { ...page, sections: [{ type: 'unknown' }] })).toMatchObject({ status: 400 });
    expect(await preview('page', { ...page, blocks: 'broken' })).toMatchObject({ status: 400 });
  });
});
