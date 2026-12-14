import { supabase } from '../supabase.js';
import type { SitemapPost } from '../seo/sitemap-generator.js';

type PageRow = { slug: string; updated_at: string };
type PostRow = PageRow & {
  created_at: string;
  published_at: string | null;
  post_categories: { categories: { slug: string } | null }[];
  post_tags: { tags: { slug: string } | null }[];
};

// Don't depend on the project's API row cap. Read only the fields used by
// the sitemap and advance by the number actually returned, in a stable order.
async function readAll<T>(table: 'posts' | 'pages', columns: string, locale: string): Promise<T[]> {
  const rows: T[] = [];
  let total: number | null = null;
  do {
    const { data, count, error } = await supabase.from(table)
      .select(columns, total === null ? { count: 'exact' } : {})
      .eq('status', 'published')
      .eq('locale', locale)
      .order('id')
      .range(rows.length, rows.length + 499);
    if (error) throw error;
    if (!data?.length) break;
    rows.push(...(data as unknown as T[]));
    total ??= count;
  } while (total === null || rows.length < total);
  return rows;
}

export async function getSitemapContent(locale: string) {
  const [postRows, pageRows] = await Promise.all([
    readAll<PostRow>('posts', 'slug,created_at,published_at,updated_at,post_categories(categories(slug)),post_tags(tags(slug))', locale),
    readAll<PageRow>('pages', 'slug,updated_at', locale)
  ]);

  const posts: SitemapPost[] = postRows.map((row) => ({
    slug: row.slug,
    status: 'published',
    publishedAt: row.published_at ? new Date(row.published_at) : undefined,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    categories: row.post_categories.flatMap(({ categories }) => categories ? [categories] : []),
    tags: row.post_tags.flatMap(({ tags }) => tags ? [tags] : [])
  }));
  const pages = pageRows.map((row) => ({ slug: row.slug, updatedAt: new Date(row.updated_at) }));
  return { posts, pages };
}
