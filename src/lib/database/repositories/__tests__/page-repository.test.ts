import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabaseAdmin } from '@/lib/supabase';
import { ConflictError, NotFoundError } from '../../connection.js';
import { PageRepository } from '../page-repository.js';

const pageId = 'a10e8400-e29b-41d4-a716-446655440111';
const sectionId = 'b20e8400-e29b-41d4-a716-446655440101';
const updatedAt = '2026-12-08T08:15:00.000Z';
const section = { id: sectionId, type: 'hero', content: { heading: 'First' }, orderIndex: 0 };
const row = {
  id: pageId, title: 'Home', slug: 'home', locale: 'en', template: 'home', status: 'draft',
  updated_at: updatedAt, created_at: updatedAt,
  sections: [{ ...section, page_id: pageId, order_index: 0, created_at: updatedAt, updated_at: updatedAt }]
};
const page = {
  id: pageId, title: 'Home', slug: 'home', locale: 'en', status: 'draft', template: 'home',
  updatedAt: new Date(updatedAt), createdAt: new Date(updatedAt)
} as const;

describe('PageRepository atomic writes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('creates a page and its ordered sections in a single versioned RPC', async () => {
    const repo = new PageRepository(true);
    vi.spyOn(repo, 'findBySlug').mockResolvedValue(null);
    const rpc = vi.spyOn(supabaseAdmin, 'rpc').mockResolvedValue({ data: row, error: null } as any);
    const result = await repo.createWithSections({ title: 'Home', slug: 'home', template: 'home' }, [section], {
      actorAuthorId: 'editor'
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('save_page_with_sections', expect.objectContaining({
      target_page_id: null,
      page_patch: { title: 'Home', slug: 'home', template: 'home', locale: 'en' },
      section_inputs: [section],
      actor_author_id: 'editor'
    }));
    expect(result.sections?.[0]).toMatchObject({ ...section, pageId });
  });

  it('round-trips section design through the save RPC and version restore', async () => {
    const repo = new PageRepository(true);
    vi.spyOn(repo, 'findById').mockResolvedValue(page);
    const sections = [
      {
        ...section,
        content: {
          heading: 'New look', layout: 'centered', motion: 'still', focalPoint: 65,
          design: { spacing: 'standard', typography: 'editorial', align: 'center', surface: 'plain' }
        }
      },
      {
        id: 'b20e8400-e29b-41d4-a716-446655440102', type: 'feature_grid', orderIndex: 1,
        content: { columns: 2, treatment: 'numbered', items: [{ title: 'Welcome' }], design: { surface: 'ink' } }
      }
    ];
    const rpc = vi.spyOn(supabaseAdmin, 'rpc').mockResolvedValue({
      data: {
        ...row,
        sections: sections.map(({ id, type, content, orderIndex }) => ({
          id, type, content, order_index: orderIndex, page_id: pageId, created_at: updatedAt, updated_at: updatedAt
        }))
      }, error: null
    } as any);
    const saved = await repo.updateWithSections(pageId, {}, sections);
    expect(rpc).toHaveBeenCalledWith('save_page_with_sections', expect.objectContaining({ section_inputs: sections }));
    expect(saved.sections).toMatchObject(sections);

    const snapshot = JSON.parse(JSON.stringify({ ...page, sections: saved.sections }));
    vi.spyOn(supabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({ data: { page_id: pageId, snapshot }, error: null })
    } as any);
    const restored = await repo.restoreVersion(pageId, 'version');
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith('save_page_with_sections', expect.objectContaining({ section_inputs: sections }));
    expect(restored.sections).toMatchObject(sections);
  });

  it('preserves omitted metadata and sections, and allows an explicit clear', async () => {
    const repo = new PageRepository(true);
    vi.spyOn(repo, 'findById').mockResolvedValue(page);
    const rpc = vi.spyOn(supabaseAdmin, 'rpc').mockResolvedValue({ data: row, error: null } as any);
    await repo.update(pageId, { title: 'Change', excerpt: undefined, authorId: undefined, publishedAt: undefined });
    expect(rpc).toHaveBeenCalledWith('save_page_with_sections', expect.objectContaining({
      target_page_id: pageId, page_patch: { title: 'Change' }, section_inputs: null
    }));
    await repo.updateWithSections(pageId, { excerpt: '', contentHtml: '' }, []);
    expect(rpc).toHaveBeenLastCalledWith('save_page_with_sections', expect.objectContaining({
      page_patch: { excerpt: null, content_html: null }, section_inputs: []
    }));
  });

  it('restores a legacy snapshot without clearing the owning author or retaining newer metadata', async () => {
    const repo = new PageRepository(true);
    vi.spyOn(repo, 'findById').mockResolvedValue(page);
    vi.spyOn(repo, 'findBySlug').mockResolvedValue(page);
    const snapshot = {
      title: 'Older', slug: 'home', template: 'home', status: 'draft', authorId: 'former',
      contentBlocks: { blocks: [] }, sections: [{ type: 'hero', content: { heading: 'Older' } }]
    };
    const from = vi.spyOn(supabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({ data: { page_id: pageId, snapshot }, error: null })
    } as any);
    const rpc = vi.spyOn(supabaseAdmin, 'rpc').mockResolvedValue({ data: row, error: null } as any);
    await repo.restoreVersion(pageId, 'version', {
      actorAuthorId: 'owner', preserveAuthorId: true, expectedUpdatedAt: updatedAt
    });
    expect(from).toHaveBeenCalledWith('page_versions');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('save_page_with_sections', {
      target_page_id: pageId,
      actor_author_id: 'owner', expected_author_id: 'owner', expected_updated_at: updatedAt,
      page_patch: {
        title: 'Older', slug: 'home', template: 'home', status: 'draft',
        excerpt: null, content_html: null, content_blocks: { blocks: [] }, published_at: null, seo_metadata: null
      },
      section_inputs: [{ ...snapshot.sections[0], orderIndex: 0 }]
    });
  });

  it.each([['PT409', ConflictError], ['P0002', NotFoundError]] as const)(
    'does not retry or perform partial writes after %s', async (code, expected) => {
      const repo = new PageRepository(true);
      vi.spyOn(repo, 'findById').mockResolvedValue(page);
      const rpc = vi.spyOn(supabaseAdmin, 'rpc').mockResolvedValue({ data: null, error: { code } } as any);
      await expect(repo.updateWithSections(pageId, {}, [section])).rejects.toBeInstanceOf(expected);
      expect(rpc).toHaveBeenCalledTimes(1);
    }
  );
});
