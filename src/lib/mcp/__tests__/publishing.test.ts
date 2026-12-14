import { afterEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { AuthorRepository } from '@/lib/database/repositories/author-repository';
import { PageRepository } from '@/lib/database/repositories/page-repository';
import { PostRepository } from '@/lib/database/repositories/post-repository';
import { createAdAstroMcpServer, createDefaultAdAstroMcpToolDeps } from '../server';

vi.mock('@/lib/site-config', () => ({
  getSiteLocaleConfig: async () => ({ defaultLocale: 'nb', locales: ['en', 'nb'] })
}));

const id = 'a10e8400-e29b-41d4-a716-446655440111';
const section = { type: 'hero', content: { heading: 'Front page' } };
const updatedAt = new Date('2026-12-07T12:00:01.000Z');
const page = {
  id, title: 'Home', slug: 'home', status: 'draft', template: 'default', locale: 'nb',
  updatedAt, createdAt: updatedAt
} as const;

describe('MCP publishing', () => {
  afterEach(() => vi.restoreAllMocks());

  it('uses the configured default for slug lookup and targets an explicit translation', async () => {
    const tools = createDefaultAdAstroMcpToolDeps();
    const find = vi.spyOn(PageRepository.prototype, 'findBySlug').mockResolvedValue(page);
    await tools.getPage({ slug: 'home' });
    expect(find).toHaveBeenCalledWith('home', 'nb');
    await tools.getPage({ slug: 'home', locale: 'en' });
    expect(find).toHaveBeenLastCalledWith('home', 'en');
    const post = vi.spyOn(PostRepository.prototype, 'findBySlug').mockResolvedValue(null);
    await expect(tools.getPost({ slug: 'story' })).rejects.toThrow('Post not found');
    expect(post).toHaveBeenCalledWith('story', 'nb');
  });

  it('cannot update a different translation when an ID and locale disagree', async () => {
    const tools = createDefaultAdAstroMcpToolDeps();
    vi.spyOn(PageRepository.prototype, 'findByIdWithRelations').mockResolvedValue(page);
    const save = vi.spyOn(PageRepository.prototype, 'updateWithSections').mockResolvedValue(page);
    await expect(tools.updatePage({ id, locale: 'en', title: 'Wrong page' })).rejects.toThrow('locale');
    expect(save).not.toHaveBeenCalled();
  });

  it('exposes accepted section fields over MCP and prevents invisible or unsupported section saves', async () => {
    vi.spyOn(AuthorRepository.prototype, 'findAll').mockResolvedValue([{ id }] as any);
    const save = vi.spyOn(PageRepository.prototype, 'createWithSections').mockResolvedValue(page);
    const server = await createAdAstroMcpServer(createDefaultAdAstroMcpToolDeps(), {
      resolveFeatureToolSets: async () => []
    });
    const [local, remote] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'editorial-test', version: '1' });
    await server.connect(remote);
    await client.connect(local);
    try {
      const tools = await client.listTools();
      const schema = tools.tools.find((tool) => tool.name === 'page_create')?.inputSchema;
      expect(JSON.stringify(schema)).toContain('primaryCtaHref');
      const create = (fields: Record<string, unknown>) => client.callTool({
        name: 'page_create', arguments: { title: 'My page', ...fields }
      });
      expect((await create({ sections: [section] })).isError).toBeFalsy();
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ template: 'landing', locale: 'nb', status: 'draft' }),
        [{ ...section, orderIndex: 0 }]);
      expect((await create({ sections: [section], template: 'default' })).isError).toBe(true);
      expect((await create({ sections: [{ type: 'unsupported' }] })).isError).toBe(true);
      expect(save).toHaveBeenCalledTimes(1);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('publishes visual options in both page schemas and checks them before saving an edit', async () => {
    vi.spyOn(PageRepository.prototype, 'findByIdWithRelations').mockResolvedValue(page);
    const save = vi.spyOn(PageRepository.prototype, 'updateWithSections').mockResolvedValue(page);
    const server = await createAdAstroMcpServer(createDefaultAdAstroMcpToolDeps(), {
      resolveFeatureToolSets: async () => []
    });
    const [local, remote] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'visual-page-test', version: '1' });
    await server.connect(remote);
    await client.connect(local);
    try {
      const { tools } = await client.listTools();
      for (const name of ['page_create', 'page_update']) {
        const schema = JSON.stringify(tools.find(tool => tool.name === name)?.inputSchema);
        for (const field of ['design', 'spacing', 'surface', 'typography', 'align', 'layout', 'motion', 'focalPoint', 'focalPointY', 'columns', 'treatment', 'article_feed', 'magazine', 'count', 'showImages', 'showExcerpt']) {
          expect(schema).toContain(`"${field}"`);
        }
      }
      const update = (sections: unknown[]) => client.callTool({ name: 'page_update', arguments: { id, sections } });
      const hero = {
        type: 'hero', content: {
          heading: 'In orbit', layout: 'cinematic', motion: 'orbit', focalPoint: 0,
          design: { typography: 'editorial', align: 'left', spacing: 'generous' }
        }
      };
      const grid = {
        type: 'feature_grid', content: { columns: 4, treatment: 'lines', design: { surface: 'tint' } }
      };
      const feed = { type: 'article_feed', content: { layout: 'magazine', count: 3, showImages: false, showExcerpt: true } };
      expect((await update([hero, grid, feed])).isError).toBeFalsy();
      expect((await update([{ type: 'article_feed', content: { count: 20 } }])).isError).toBe(true);
      expect(save).toHaveBeenCalledWith(id, expect.objectContaining({ template: 'landing' }),
        [{ ...hero, orderIndex: 0 }, { ...grid, orderIndex: 1 }, { ...feed, orderIndex: 2 }], expect.anything());
      expect((await update([{ type: 'hero', content: { focalPoint: 101 } }])).isError).toBe(true);
      expect((await update([{ type: 'info_blocks', content: { columns: '3' } }])).isError).toBe(true);
      expect((await update([{ type: 'cta', content: { design: { css: 'color:red' } } }])).isError).toBe(true);
      expect(save).toHaveBeenCalledTimes(1);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('keeps omitted sections, infers a visible layout when adding them, and passes the revision timestamp through', async () => {
    const tools = createDefaultAdAstroMcpToolDeps();
    vi.spyOn(PageRepository.prototype, 'findByIdWithRelations').mockResolvedValue(page);
    const save = vi.spyOn(PageRepository.prototype, 'updateWithSections').mockResolvedValue(page);
    await tools.updatePage({ id, title: 'New title' });
    expect(save).toHaveBeenCalledWith(id, expect.objectContaining({ title: 'New title' }), undefined,
      { expectedUpdatedAt: updatedAt.toISOString() });
    const expectedUpdatedAt = '2026-12-01T10:00:00.000Z';
    await tools.updatePage({ id, sections: [section], expectedUpdatedAt });
    expect(save).toHaveBeenLastCalledWith(id, expect.objectContaining({ template: 'landing' }),
      [{ ...section, orderIndex: 0 }], { expectedUpdatedAt });
  });

  it('keeps metadata and media when only changing the title of a post', async () => {
    const tools = createDefaultAdAstroMcpToolDeps();
    vi.spyOn(PostRepository.prototype, 'findById').mockResolvedValue({ id, locale: 'nb', updatedAt } as any);
    vi.spyOn(PostRepository.prototype, 'findByIdWithRelations').mockResolvedValue(null);
    const save = vi.spyOn(PostRepository.prototype, 'update').mockResolvedValue({ id } as any);
    await tools.updatePost({ id, locale: 'nb', title: 'New' });
    const [, patch, options] = save.mock.calls[0];
    expect(options?.expectedUpdatedAt).toBe(updatedAt.toISOString());
    expect(patch.title).toBe('New');
    for (const key of ['blocks', 'excerpt', 'featuredImageId', 'audioAssetId', 'seoMetadata']) {
      expect(patch).not.toHaveProperty(key);
    }
  });
});
