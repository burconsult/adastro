import type { APIRoute } from 'astro';
import * as z from 'zod/v4';
import { requireAuthor } from '@/lib/auth/auth-helpers';
import { PostRepository } from '@/lib/database/repositories/post-repository';
import { hydratePostDraft, postDraftSchema } from '@/lib/editorial/post-draft';
import { supabaseAdmin } from '@/lib/supabase';

type RevisionRow = {
  id: string;
  scheduled_for: string;
  base_updated_at: string;
  error_message: string | null;
  snapshot?: unknown;
};

const uuid = z.string().uuid();
const time = z.iso.datetime({ offset: true });
const schedule = z.object({
  expectedRevisionId: uuid.nullable(), scheduledFor: time,
  payload: z.object({ updatedAt: time }).passthrough()
});
const cancel = z.object({ expectedRevisionId: uuid });
const json = (body: object, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store' }
});
const conflict = () => json({ error: 'The post or scheduled update changed. Reload and review before continuing.' }, 409);

const revisionRoute: APIRoute = async ({ request, params }) => {
  const user = await requireAuthor(request).catch(() => null);
  if (!user || (user.role === 'author' && !user.authorId)) return json({ error: 'Editor access required.' }, 403);
  const id = params.id;
  if (!id || !uuid.safeParse(id).success) return json({ error: 'Invalid post ID.' }, 400);

  try {
    const post = await new PostRepository(true).findById(id);
    if (!post) return json({ error: 'Post not found.' }, 404);
    if (user.role === 'author' && post.author.id !== user.authorId) return json({ error: 'Forbidden.' }, 403);

    if (request.method === 'GET') {
      const query = new URL(request.url).searchParams;
      const load = query.get('load') === '1';
      const columns = 'id, scheduled_for, base_updated_at, error_message';
      const { data: row, error } = await supabaseAdmin.from('scheduled_post_revisions')
        .select(load ? columns + ', snapshot' : columns).eq('post_id', id).maybeSingle<RevisionRow>();
      if (error) throw error;
      const expected = query.get('expectedRevisionId');
      if (expected && row?.id !== expected) return conflict();
      if (!row) return json({ revision: null });
      const stale = post.status !== 'published' || Date.parse(row.base_updated_at) !== post.updatedAt.getTime();
      const revision = {
        id: row.id, scheduledFor: row.scheduled_for,
        error: row.error_message || (stale ? 'The live post changed. Review and reschedule.' : null)
      };
      if (!load) return json({ revision });

      const snapshot = postDraftSchema.parse(row.snapshot);
      // Preserve the current owner and permalink even when recovering a paused update.
      const draft = { ...snapshot, authorId: post.author.id, slug: post.slug, locale: post.locale ?? snapshot.locale };
      return json({ revision, post: await hydratePostDraft(draft, post, true) });
    }

    const body = await request.json().catch(() => null);
    const actor = {
      target_post_id: id, actor_id: user.id, actor_name: user.email || 'Editor', editor_role: user.role
    };
    const mutate = async (expected: string | null, scheduledFor: string | null, draft: object | null) => {
      const { data, error } = await supabaseAdmin.rpc('save_post_revision', {
        ...actor, expected_revision_id: expected, expected_updated_at: post.updatedAt.toISOString(),
        scheduled_time: scheduledFor, draft
      });
      if (error?.code === 'P0001') return conflict();
      if (error?.code === '42501') return json({ error: 'Forbidden.' }, 403);
      if (error) throw error;
      return json({ revision: data ? { id: data, scheduledFor, error: null } : null });
    };

    if (request.method === 'DELETE') {
      const result = cancel.safeParse(body);
      if (!result.success) return json({ error: 'Select the scheduled update to cancel.' }, 400);
      return await mutate(result.data.expectedRevisionId, null, null);
    }

    const result = schedule.safeParse(body);
    if (!result.success || Date.parse(result.data.scheduledFor) <= Date.now()) {
      return json({ error: 'Select a future date and time and check the post version.' }, 400);
    }
    const { payload, scheduledFor, expectedRevisionId } = result.data;
    if (post.status !== 'published' || post.updatedAt.getTime() !== Date.parse(payload.updatedAt)) return conflict();

    const parsed = postDraftSchema.safeParse(payload);
    if (!parsed.success || !parsed.data.title.trim() || !parsed.data.content.trim()) {
      return json({ error: 'A title, content and valid references are required.' }, 400);
    }
    const draft = parsed.data;
    if (draft.slug !== post.slug || draft.authorId !== post.author.id || draft.locale !== post.locale) {
      return json({ error: 'Save author, language or slug changes separately before scheduling an update.' }, 400);
    }
    try {
      await hydratePostDraft(draft, post);
    } catch {
      return json({ error: 'Check the selected author, categories, tags and media.' }, 422);
    }
    return await mutate(expectedRevisionId, scheduledFor, draft);
  } catch {
    return json({ error: 'Scheduled updates are unavailable. Check that the database is up to date.' }, 500);
  }
};

export const GET = revisionRoute;
export const PUT = revisionRoute;
export const DELETE = revisionRoute;
