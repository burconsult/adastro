import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictError } from '@/lib/database/connection';
import { PUT } from '../../[id].ts';

const mocks = vi.hoisted(() => ({
  requireAuthor: vi.fn(),
  findById: vi.fn(),
  update: vi.fn(),
  recordAuditEvent: vi.fn()
}));

vi.mock('@/lib/auth/auth-helpers', () => ({ requireAuthor: mocks.requireAuthor }));
vi.mock('@/lib/audit', () => ({ recordAuditEvent: mocks.recordAuditEvent }));
vi.mock('@/lib/database/repositories/post-repository', () => ({
  PostRepository: vi.fn(class {
    findById = mocks.findById;
    update = mocks.update;
  })
}));

const save = (payload: Record<string, unknown>) => PUT({
  request: new Request('http://localhost/api/admin/posts/post-1', {
    method: 'PUT', body: JSON.stringify(payload)
  }),
  params: { id: 'post-1' }
} as any);

describe('editing a post', () => {
  const updatedAt = '2026-09-01T00:00:00.123Z';
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireAuthor.mockResolvedValue({ role: 'author', authorId: 'author-1' });
    mocks.findById.mockResolvedValue({
      author: { id: 'author-1' }, status: 'published', content: '<p>Legacy</p>', updatedAt: new Date(updatedAt)
    });
  });

  it.each(['draft', 'published'])('saves %s edits with the owner and baseline timestamp', async (status) => {
    const saved = { id: 'post-1', status, title: 'Updated', updatedAt: '2026-09-02T00:00:00.123Z' };
    mocks.update.mockResolvedValueOnce(saved);
    const response = await save({ status, title: 'Updated', blocks: { blocks: [] } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(saved);
    expect(mocks.update).toHaveBeenCalledWith('post-1', expect.objectContaining({
      authorId: 'author-1', content: '<p>Legacy</p>', status
    }), { actorAuthorId: 'author-1', expectedAuthorId: 'author-1', expectedUpdatedAt: updatedAt });
    expect(mocks.update.mock.calls[0][1]).not.toHaveProperty('featuredImageId');
    expect(mocks.recordAuditEvent).toHaveBeenCalledOnce();
  });

  it('returns the repository conflict and never audits a rejected edit', async () => {
    const expectedUpdatedAt = '2026-01-01T00:00:00Z';
    mocks.update.mockRejectedValueOnce(new ConflictError('Reload this post.'));
    const response = await save({ title: 'Old', expectedUpdatedAt });
    expect(mocks.update.mock.calls[0][2].expectedUpdatedAt).toBe(expectedUpdatedAt);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ message: 'Reload this post.' });
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it.each([null, 'invalid', 123])('rejects malformed timestamps (%s) without writing', async (expectedUpdatedAt) => {
    expect((await save({ expectedUpdatedAt })).status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
