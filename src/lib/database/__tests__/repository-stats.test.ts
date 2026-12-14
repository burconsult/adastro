// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TagRepository } from '../repositories/tag-repository.js';
import { AnalyticsRepository } from '../repositories/analytics-repository.js';
import { MigrationRepository } from '../repositories/migration-repository.js';
import { ScheduledPostsRepository } from '../repositories/scheduled-posts-repository.js';
import { SystemLogsRepository } from '../repositories/system-logs-repository.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../supabase.js', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient('https://test.supabase.co', 'test-key', { global: { fetch: request } });
  return { supabase: client, supabaseAdmin: client };
});

const respond = (rows: unknown[], total = rows.length) =>
  Response.json(rows, { headers: { 'Content-Range': '0-' + (rows.length - 1) + '/' + total } });
const params = (index = 0) => new URL(request.mock.calls[index][0]).searchParams;

beforeEach(() => {
  request.mockReset();
});

describe('repository statistics', () => {
  it('ranks entities after counting every page even when the server caps the response', async () => {
    request.mockResolvedValueOnce(respond([{ entity_id: 'a' }, { entity_id: 'b' }], 4));
    request.mockResolvedValueOnce(Response.json([{ entity_id: 'b' }, { entity_id: 'b' }]));
    const start = new Date('2026-01-01T00:00:00Z');
    const result = await new AnalyticsRepository().getTopEntities('post', 1, start);

    expect(result).toEqual([{ entityId: 'b', count: 3 }]);
    expect(request).toHaveBeenCalledTimes(2);
    for (const index of [0, 1]) {
      expect(Object.fromEntries(params(index))).toMatchObject({
        entity_type: 'eq.post', entity_id: 'not.is.null', select: 'entity_id',
        created_at: 'gte.' + start.toISOString(), order: 'id.asc', offset: String(index * 2)
      });
    }
    expect(new Headers(request.mock.calls[0][1].headers).get('prefer')).toContain('count=exact');
    expect(new Headers(request.mock.calls[1][1].headers).get('prefer')).toBeNull();
  });

  it('ranks tags across page boundaries and uses the same tie-breaker for statistics', async () => {
    const tag = (id: string, name: string, count: number) => ({
      id, name, slug: name.toLowerCase(), created_at: '2026-01-01T00:00:00Z', post_tags: [{ count }]
    });
    const first = [tag('1', 'Zulu', 5), tag('2', 'Unused', 0)];
    const second = [tag('3', 'Alpha', 5), tag('4', 'Beta', 2)];
    for (let call = 0; call < 2; call++) {
      request.mockResolvedValueOnce(respond(first, 4)).mockResolvedValueOnce(Response.json(second));
    }
    const tags = new TagRepository(true);
    expect(await tags.findMostUsed(2)).toMatchObject([
      { name: 'Alpha', postCount: 5 }, { name: 'Zulu', postCount: 5 }
    ]);
    expect(await tags.getTagStats()).toMatchObject({
      totalTags: 4, usedTags: 3, unusedTags: 1, averagePostsPerTag: 4,
      mostUsedTag: { name: 'Alpha', postCount: 5 }
    });
    expect(request).toHaveBeenCalledTimes(4);
    for (const index of [0, 1, 2, 3]) {
      expect(Object.fromEntries(params(index))).toMatchObject({
        select: '*,post_tags(count)', order: 'id.asc', offset: index % 2 ? '2' : '0'
      });
    }
  });

  it('filters unused tags before applying the requested page in PostgREST', async () => {
    request.mockResolvedValueOnce(respond([
      { id: '4', name: 'Unused', slug: 'unused', created_at: '2026-01-01T00:00:00Z' }
    ]));
    expect(await new TagRepository(true).findUnused(2, 4)).toMatchObject([{ id: '4', postCount: 0 }]);
    expect(Object.fromEntries(params())).toMatchObject({
      select: '*,post_tags()', post_tags: 'is.null', order: 'name.asc,id.asc', limit: '2', offset: '4'
    });
  });

  it('groups equivalent timestamps in UTC and returns buckets in time order', async () => {
    const rows = [
      { created_at: '2026-01-02T01:05:00Z' },
      { created_at: '2026-01-02T00:30:00+01:00' },
      { created_at: '2026-01-01T23:45:00Z' }
    ];
    request.mockResolvedValueOnce(respond(rows)).mockResolvedValueOnce(respond(rows));
    expect(await new AnalyticsRepository().getDailyStats('view')).toEqual([
      { date: '2026-01-01', count: 2 }, { date: '2026-01-02', count: 1 }
    ]);
    expect(params().get('event_type')).toBe('eq.view');
    expect(await new SystemLogsRepository().getHourlyStats()).toEqual([
      { hour: '2026-01-01T23:00:00.000Z', count: 2 }, { hour: '2026-01-02T01:00:00.000Z', count: 1 }
    ]);
  });

  it('includes cancelled jobs in the total and reports zero for missing statuses', async () => {
    request.mockResolvedValueOnce(respond([{ status: 'cancelled' }, { status: 'completed' }]));
    expect(await new MigrationRepository().getJobStats()).toEqual({
      total: 2, completed: 1, failed: 0, pending: 0, processing: 0
    });
    request.mockResolvedValueOnce(respond([{ status: 'published' }]));
    expect(await new ScheduledPostsRepository().getScheduleStats()).toEqual({
      pending: 0, processing: 0, published: 1, failed: 0, cancelled: 0
    });
  });

  it('creates migration jobs with the required initial status', async () => {
    request.mockResolvedValueOnce(Response.json({ id: 'job', status: 'pending', created_at: '2026-01-01T00:00:00Z' }));
    const job = await new MigrationRepository().createJob('import.xml', 3);
    expect(job.status).toBe('pending');
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
      filename: 'import.xml', status: 'pending', total_items: 3
    });
  });

  it.each([0, 7])('returns the affected row count for a cleanup deleting %i records', async (count) => {
    request.mockResolvedValueOnce(new Response(null, { status: 204, headers: { 'Content-Range': '*/' + count } }));
    expect(await new SystemLogsRepository().cleanupByLevel('debug')).toBe(count);
    const options = request.mock.calls[0][1];
    expect(options.method).toBe('DELETE');
    expect(new Headers(options.headers).get('prefer')).toContain('count=exact');
    expect(params().get('level')).toBe('eq.debug');
    expect(params().get('created_at')).toMatch(/^lt\./);
  });
});
