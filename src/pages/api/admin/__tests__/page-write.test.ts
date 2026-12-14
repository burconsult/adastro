import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictError } from '@/lib/database/connection';
import { POST } from '../pages';
import { PUT } from '../pages/[id]';

const mocks = vi.hoisted(() => ({
  requireAuthor: vi.fn(),
  createWithSections: vi.fn(),
  findByIdWithRelations: vi.fn(),
  updateWithSections: vi.fn(),
  recordAuditEvent: vi.fn()
}));

vi.mock('@/lib/auth/auth-helpers', () => ({ requireAuthor: mocks.requireAuthor }));
vi.mock('@/lib/audit', () => ({ recordAuditEvent: mocks.recordAuditEvent }));
vi.mock('@/lib/database/repositories/page-repository', () => ({
  PageRepository: vi.fn(function () { return mocks; })
}));

const page = {
  id: 'page', title: 'Home', slug: 'home', author: { id: 'owner' }, template: 'default', locale: 'en',
  status: 'draft', updatedAt: new Date('2026-12-08T08:15:00Z'), contentHtml: '<p>Previously</p>'
};
const context = (data: unknown, method = 'PUT') => ({
  request: new Request('http://localhost/api/admin/pages/page', { method, body: JSON.stringify(data) }),
  params: { id: page.id }
}) as any;

describe('admin page writes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuthor.mockResolvedValue({ id: 'editor', role: 'author', authorId: 'owner' });
    mocks.findByIdWithRelations.mockResolvedValue(page);
    mocks.updateWithSections.mockResolvedValue(page);
    mocks.createWithSections.mockResolvedValue(page);
  });

  it('selects a section template on create and retains extra media metadata', async () => {
    const content = { imageUrl: '/image.webp', caption: 'New', mediaId: 'asset' };
    const response = await POST(context({ title: 'New', slug: 'new', sections: [{ type: 'image', content }] }, 'POST'));
    expect(response.status).toBe(201);
    expect(mocks.createWithSections).toHaveBeenCalledWith(
      expect.objectContaining({ template: 'landing', authorId: 'owner' }),
      [{ type: 'image', orderIndex: 0, content }], { actorAuthorId: 'owner' }
    );
  });

  it('preserves visual fields and media metadata on admin create and update', async () => {
    const design = { spacing: 'compact', surface: 'ink', typography: 'theme', align: 'center' };
    const sections = [
      { type: 'hero', content: { layout: 'split', motion: 'still', focalPoint: 100, focalPointY: 0, mediaId: 'asset', design } },
      { type: 'info_blocks', content: { treatment: 'numbered', columns: 2, items: [{ title: 'Intro' }], design } },
      { type: 'feature_grid', content: { treatment: 'cards', columns: 3, design } },
      { type: 'article_feed', content: { heading: 'Stories', layout: 'list', count: 6, showExcerpt: false, showImages: true, design } },
      { type: 'rich_text', content: { bodyHtml: '<p>Hello</p>', design } },
      { type: 'image', content: { imageUrl: '/lake.webp', design } },
      { type: 'video', content: { sourceType: 'file', sourceUrl: '/lake.mp4', design } },
      { type: 'cta', content: { heading: 'Read more', design } }
    ];
    const expected = sections.map((section, orderIndex) => ({ ...section, orderIndex }));
    const response = await POST(context({ title: 'Lake', slug: 'lake', sections }, 'POST'));
    expect(response.status).toBe(201);
    expect(mocks.createWithSections.mock.calls[0][1]).toEqual(expected);
    const update = await PUT(context({ sections }));
    expect(update.status).toBe(200);
    expect(mocks.updateWithSections.mock.calls[0][2]).toEqual(expected);
  });

  it('rejects the retired content template before creating a page', async () => {
    const response = await POST(context({
      title: 'About', slug: 'about', template: 'content', sections: [{ type: 'hero' }]
    }, 'POST'));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: expect.stringMatching(/page template/i) });
    expect(mocks.createWithSections).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it.each([
    { sections: null },
    { sections: [{ type: 'made_up' }] },
    { sections: [{ type: 'hero', content: { focalPointY: 101 } }] },
    { sections: [{ type: 'article_feed', content: { count: 7 } }] },
    { sections: [{ type: 'article_feed', content: { count: 0 } }] },
    { sections: [{ type: 'article_feed', content: { count: 2.5 } }] },
    { sections: [{ type: 'article_feed', content: { layout: 'split' } }] },
    { sections: [{ type: 'article_feed', content: { showImages: 'false' } }] },
    { sections: [{ type: 'feature_grid', content: { items: 'not an array' } }] },
    { sections: [{ type: 'hero', content: { primaryCtaHref: 'javascript:invalid' } }] },
    { sections: [{ type: 'hero', content: { layout: 'not-a-layout' } }] },
    { sections: [{ type: 'hero', content: { motion: 'autoplay' } }] },
    { sections: [{ type: 'hero', content: { focalPoint: -1 } }] },
    { sections: [{ type: 'hero', content: { focalPoint: 50.5 } }] },
    { sections: [{ type: 'info_blocks', content: { treatment: 'tiles' } }] },
    { sections: [{ type: 'feature_grid', content: { columns: 5 } }] },
    { sections: [{ type: 'rich_text', content: { design: { typography: 'custom' } } }] },
    { sections: [{ type: 'image', content: { design: { spacing: '10px' } } }] },
    { sections: [{ type: 'video', content: { design: { surface: '#fff' } } }] },
    { sections: [{ type: 'cta', content: { design: { align: 'justify' } } }] },
    { sections: [{ type: 'cta', content: { design: { style: 'display:none' } } }] },
    { blocks: {} },
    { expectedUpdatedAt: 'yesterday' }
  ])('rejects malformed input without an audit entry: %o', async (data) => {
    const response = await PUT(context(data));
    expect(response.status).toBe(400);
    expect(mocks.updateWithSections).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('retains HTML-only legacy content and leaves omitted sections untouched', async () => {
    await PUT(context({ blocks: { blocks: [] } }));
    expect(mocks.updateWithSections).toHaveBeenCalledWith(
      page.id, expect.objectContaining({ contentHtml: page.contentHtml }), undefined,
      { actorAuthorId: 'owner', expectedAuthorId: 'owner', expectedUpdatedAt: page.updatedAt.toISOString() }
    );
  });

  it('clears stale rendered HTML when the last real block is deleted', async () => {
    mocks.findByIdWithRelations.mockResolvedValue({ ...page, contentBlocks: { blocks: [{ type: 'paragraph' }] } });
    await PUT(context({ blocks: { blocks: [] }, sections: [] }));
    expect(mocks.updateWithSections).toHaveBeenCalledWith(
      page.id, expect.objectContaining({ contentHtml: '' }), [], expect.anything()
    );
  });

  it('returns a conflict when the editor is saving a stale revision', async () => {
    const expectedUpdatedAt = '2026-12-07T08:15:00.000Z';
    mocks.updateWithSections.mockRejectedValueOnce(new ConflictError('Reload the page.'));
    const response = await PUT(context({ expectedUpdatedAt, title: 'Changed' }));
    expect(response.status).toBe(409);
    expect(mocks.updateWithSections.mock.calls[0][3].expectedUpdatedAt).toBe(expectedUpdatedAt);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('denies another author before invoking the save', async () => {
    mocks.requireAuthor.mockResolvedValue({ role: 'author', authorId: 'other' });
    const response = await PUT(context({ title: 'Changed' }));
    expect(response.status).toBe(403);
    expect(mocks.updateWithSections).not.toHaveBeenCalled();
  });
});
