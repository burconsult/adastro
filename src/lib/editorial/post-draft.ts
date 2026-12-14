import * as z from 'zod/v4';
import { normalizeEditorJsData, editorJsToHtml } from '@/lib/editorjs';
import { AuthorRepository } from '@/lib/database/repositories/author-repository';
import { CategoryRepository } from '@/lib/database/repositories/category-repository';
import { TagRepository } from '@/lib/database/repositories/tag-repository';
import { MediaRepository } from '@/lib/database/repositories/media-repository';
import { supabase } from '@/lib/supabase';
import type { BlogPost } from '@/lib/types';

const ids = z.array(z.string().uuid()).max(100).transform(values => [...new Set(values.map(id => id.toLowerCase()))]);
export const postDraftSchema = z.object({
  title: z.string(), slug: z.string(), locale: z.string(), authorId: z.string().uuid(),
  content: z.string(), blocks: z.unknown(), excerpt: z.string().optional(),
  categoryIds: ids, tagIds: ids,
  featuredImageId: z.string().uuid().nullish(), audioAssetId: z.string().uuid().nullish(),
  seoMetadata: z.record(z.string(), z.unknown()).optional(),
  editorMode: z.enum(['source', 'editorjs']).optional()
}).transform(({ blocks, content, ...rest }) => {
  const normalized = normalizeEditorJsData(blocks);
  return {
    ...rest, blocks: normalized,
    content: content.trim() ? content : editorJsToHtml(normalized)
  };
});
export type PostDraft = z.output<typeof postDraftSchema>;

async function resolveTerms<T>(
  table: 'categories' | 'tags', ids: string[], map: (row: any) => T, recover: boolean
): Promise<T[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.from(table).select('*').in('id', ids);
  if (error || (!recover && data.length !== ids.length)) throw new Error('Invalid taxonomy');
  const byId = new Map(data.map(row => [row.id, row]));
  return ids.flatMap(id => byId.has(id) ? [map(byId.get(id))] : []);
}

// Resolve IDs from the editor, never render client-supplied media or author records.
export async function hydratePostDraft(draft: PostDraft, existing?: BlogPost, recover = false): Promise<BlogPost> {
  const categories = new CategoryRepository();
  const tags = new TagRepository();
  const media = new MediaRepository();
  const asset = async (id?: string | null) => {
    if (!id) return undefined;
    const result = await media.findById(id);
    if (!result && !recover) throw new Error('Invalid media');
    return result ?? undefined;
  };
  const [author, categoryRows, tagRows, image, audio] = await Promise.all([
    new AuthorRepository().findByIdOrThrow(draft.authorId),
    resolveTerms('categories', draft.categoryIds, row => categories.mapFromDatabase(row), recover),
    resolveTerms('tags', draft.tagIds, row => tags.mapFromDatabase(row), recover),
    asset(draft.featuredImageId), asset(draft.audioAssetId)
  ]);
  const now = new Date();
  return {
    ...draft, id: existing?.id || '', status: existing?.status || 'draft',
    createdAt: existing?.createdAt ?? now, updatedAt: now, publishedAt: existing?.publishedAt ?? now,
    author, categories: categoryRows, tags: tagRows,
    featuredImageId: image?.id, featuredImage: image, audioAssetId: audio?.id, audioAsset: audio
  };
}
