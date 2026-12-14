import type { APIRoute } from 'astro';
import { requireAdmin } from '@/lib/auth/auth-helpers';
import { supabase } from '@/lib/supabase';

const pageSize = 100;
const json = (payload: unknown, status = 200) => Response.json(payload, {
  status, headers: { 'Cache-Control': 'private, no-store' }
});

export const GET: APIRoute = async ({ request }) => {
  try {
    await requireAdmin(request);
    const rawOffset = new URL(request.url).searchParams.get('offset') ?? '0';
    const offset = Number(rawOffset);
    if (!/^\d+$/.test(rawOffset) || !Number.isSafeInteger(offset + pageSize)) {
      return json({ error: 'Invalid menu page offset' }, 400);
    }

    // Only public page labels are needed. The locale and slug pair is unique.
    const { data, count, error } = await supabase.from('pages')
      .select('slug,title,locale', { count: 'exact' })
      .eq('status', 'published')
      .order('slug')
      .order('locale')
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const pages = data ?? [];
    const next = offset + pages.length;
    const nextOffset = pages.length && (count === null || next < count) ? next : null;
    return json({ pages, nextOffset });
  } catch (error) {
    if (error instanceof Error && error.message === 'Authentication required') return json({ error: error.message }, 401);
    if (error instanceof Error && error.message === 'Admin access required') return json({ error: error.message }, 403);
    return json({ error: 'Failed to load published pages' }, 500);
  }
};
