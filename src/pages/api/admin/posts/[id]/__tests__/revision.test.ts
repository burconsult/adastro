import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, PUT } from '../revision.ts';

const mocks = vi.hoisted(() => ({
  requireAuthor: vi.fn(),
  findById: vi.fn(),
  hydrate: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn()
}));

vi.mock('@/lib/auth/auth-helpers', () => ({ requireAuthor: mocks.requireAuthor }));
vi.mock('@/lib/database/repositories/post-repository', () => ({
  PostRepository: vi.fn(class {
    findById = mocks.findById;
  })
}));
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  supabaseAdmin: { from: mocks.from, rpc: mocks.rpc }
}));
vi.mock('@/lib/editorial/post-draft', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/editorial/post-draft')>(),
  hydratePostDraft: mocks.hydrate
}));

const postId = '550e8400-e29b-41d4-a716-446655440100';
const authorId = '550e8400-e29b-41d4-a716-446655440101';
const revisionId = '550e8400-e29b-41d4-a716-446655440102';
const otherId = '550e8400-e29b-41d4-a716-446655440103';
const actor = { role: 'author', authorId, id: 'user', email: 'ed@example.org' };
const updatedAt = '2026-01-01T09:00:00.123Z';
const scheduledFor = '2099-01-01T12:00:00.000Z';
const live = {
  id: postId, author: { id: authorId }, locale: 'en', slug: 'news', status: 'published',
  title: 'Live', updatedAt: new Date(updatedAt)
};
const payload = {
  authorId, locale: live.locale, slug: live.slug, updatedAt,
  title: 'Next', content: '<p>Next</p>', blocks: { blocks: [] }, categoryIds: [], tagIds: []
};
const schedule = { scheduledFor, expectedRevisionId: null, payload };
const row = {
  id: revisionId, base_updated_at: updatedAt, scheduled_for: scheduledFor,
  error_message: null, snapshot: payload
};

function call(method: 'GET' | 'PUT' | 'DELETE', body?: unknown, query = '', id = postId) {
  const request = new Request(`http://localhost/api/admin/posts/${id}/revision${query}`, {
    method, body: JSON.stringify(body)
  });
  return { GET, PUT, DELETE }[method]({ request, params: { id } } as any);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAuthor.mockResolvedValue(actor);
  mocks.findById.mockResolvedValue(live);
  mocks.hydrate.mockImplementation(async draft => ({ ...draft, id: postId }));
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
  mocks.maybeSingle.mockResolvedValue({ data: row, error: null });
  mocks.rpc.mockResolvedValue({ data: revisionId, error: null });
});

describe('scheduled post revision access and recovery', () => {
  it('requires an editor profile before looking up a post', async () => {
    mocks.requireAuthor.mockRejectedValueOnce(new Error('Sign in required'));
    expect((await call('GET')).status).toBe(403);
    mocks.requireAuthor.mockResolvedValueOnce({ ...actor, authorId: undefined });
    expect((await call('PUT', schedule)).status).toBe(403);
    expect(mocks.findById).not.toHaveBeenCalled();
  });

  it('does not read or mutate another author’s queue', async () => {
    mocks.requireAuthor.mockResolvedValue({ ...actor, authorId: otherId });
    expect((await call('GET', undefined, '?load=1')).status).toBe(403);
    expect((await call('PUT', schedule)).status).toBe(403);
    expect((await call('DELETE', { expectedRevisionId: revisionId })).status).toBe(403);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects an invalid or missing post', async () => {
    expect((await call('GET', undefined, '', 'bad-id')).status).toBe(400);
    mocks.findById.mockResolvedValueOnce(null);
    expect((await call('GET')).status).toBe(404);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('returns private status metadata without selecting the draft body', async () => {
    const response = await call('GET');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toEqual({ revision: { id: revisionId, scheduledFor, error: null } });
    expect(mocks.from).toHaveBeenCalledWith('scheduled_post_revisions');
    expect(mocks.select.mock.calls[0][0]).not.toContain('snapshot');
    expect(mocks.eq).toHaveBeenCalledWith('post_id', postId);
    expect(mocks.hydrate).not.toHaveBeenCalled();
  });

  it('distinguishes an empty queue from a replaced or removed revision', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null });
    expect(await (await call('GET')).json()).toEqual({ revision: null });
    const query = '?load=1&expectedRevisionId=' + otherId;
    expect((await call('GET', undefined, query)).status).toBe(409);
    mocks.maybeSingle.mockResolvedValueOnce({ data: null });
    expect((await call('GET', undefined, query)).status).toBe(409);
    expect(mocks.hydrate).not.toHaveBeenCalled();
  });

  it('loads paused content explicitly with current ownership, locale and slug', async () => {
    mocks.requireAuthor.mockResolvedValueOnce({ ...actor, role: 'admin', authorId: otherId });
    mocks.maybeSingle.mockResolvedValueOnce({ data: {
      ...row, base_updated_at: '2025-01-01T00:00:00Z',
      snapshot: { ...payload, authorId: otherId, locale: 'nb', slug: 'previous' }
    } });
    const response = await call('GET', undefined, '?load=1&expectedRevisionId=' + revisionId);
    expect(mocks.select.mock.calls[0][0]).toContain('snapshot');
    expect(mocks.hydrate).toHaveBeenCalledWith(expect.objectContaining({ authorId, locale: 'en', slug: 'news' }), live, true);
    expect(await response.json()).toMatchObject({
      revision: { error: expect.stringMatching(/changed/i) },
      post: { id: postId, title: 'Next', authorId, locale: 'en', slug: 'news' }
    });
  });

  it('preserves a stored worker error for review', async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: { ...row, error_message: 'Missing image' } });
    expect(await (await call('GET')).json()).toMatchObject({ revision: { error: 'Missing image' } });
  });
});

describe('scheduling and cancelling a published post revision', () => {
  it('schedules validated content with server-side actor details and no live status fields', async () => {
    const response = await call('PUT', {
      ...schedule, payload: { ...payload, status: 'draft', actor_id: otherId, tagIds: [otherId, otherId.toUpperCase()] }
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ revision: { id: revisionId, scheduledFor, error: null } });
    expect(mocks.hydrate).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith('save_post_revision', {
      target_post_id: postId, actor_id: actor.id, actor_name: actor.email, editor_role: actor.role,
      expected_revision_id: null, expected_updated_at: updatedAt, scheduled_time: scheduledFor,
      draft: expect.objectContaining({ title: 'Next', content: payload.content, tagIds: [otherId] })
    });
    expect(mocks.rpc.mock.calls[0][1].draft).not.toHaveProperty('status');
    expect(mocks.rpc.mock.calls[0][1].draft).not.toHaveProperty('actor_id');
  });

  it('requires a current published post and a future schedule', async () => {
    expect((await call('PUT', { ...schedule, scheduledFor: '2000-01-01T00:00:00Z' })).status).toBe(400);
    expect((await call('PUT', { ...schedule, payload: { ...payload, updatedAt: '2000-01-01T00:00:00Z' } })).status).toBe(409);
    mocks.findById.mockResolvedValueOnce({ ...live, status: 'draft' });
    expect((await call('PUT', schedule)).status).toBe(409);
    expect(mocks.hydrate).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([{ title: ' ' }, { content: '' }, { authorId: otherId }, { locale: 'nb' }, { slug: 'other' }])(
    'rejects incomplete content or identity changes before scheduling %j', async (changes) => {
      expect((await call('PUT', { ...schedule, payload: { ...payload, ...changes } })).status).toBe(400);
      expect(mocks.rpc).not.toHaveBeenCalled();
    }
  );

  it('does not schedule content with invalid media or taxonomy references', async () => {
    mocks.hydrate.mockRejectedValueOnce(new Error('Missing asset'));
    expect((await call('PUT', schedule)).status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([['P0001', 409], ['42501', 403], ['unknown', 500]] as const)(
    'handles a rejected replacement (%s) without exposing database errors', async (code, status) => {
      mocks.rpc.mockResolvedValueOnce({ error: { code, message: 'internal detail' } });
      const response = await call('PUT', { ...schedule, expectedRevisionId: revisionId });
      expect(response.status).toBe(status);
      expect(await response.text()).not.toContain('internal detail');
      expect(mocks.rpc.mock.calls[0][1].expected_revision_id).toBe(revisionId);
    }
  );

  it('requires the exact revision ID for cancellation and submits no draft', async () => {
    expect((await call('DELETE', { expectedRevisionId: null })).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.rpc.mockResolvedValueOnce({ data: null });
    const response = await call('DELETE', { expectedRevisionId: revisionId });
    expect(await response.json()).toEqual({ revision: null });
    expect(mocks.rpc).toHaveBeenCalledWith('save_post_revision', expect.objectContaining({
      target_post_id: postId, expected_revision_id: revisionId, scheduled_time: null, draft: null
    }));
  });
});
