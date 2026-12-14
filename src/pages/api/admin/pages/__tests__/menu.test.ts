// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../menu';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), request: vi.fn() }));
vi.mock('@/lib/auth/auth-helpers', () => ({ requireAdmin: mocks.auth }));
vi.mock('@/lib/supabase', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return { supabase: createClient('https://test.supabase.co', 'test-key', { global: { fetch: mocks.request } }) };
});

const get = (query: string) => GET({
  request: new Request(`https://example.org/api/admin/pages/menu?${query}`)
} as Parameters<typeof GET>[0]);

describe('published menu pages', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue({ role: 'admin' });
  });

  it.each([['Authentication required', 401], ['Admin access required', 403]] as const)(
    'enforces admin access before querying pages (%s)', async (message, status) => {
      mocks.auth.mockRejectedValueOnce(new Error(message));
      expect((await get('')).status).toBe(status);
      expect(mocks.request).not.toHaveBeenCalled();
    }
  );

  it('selects just published menu fields and uses the actual row count when the server caps results', async () => {
    const en = { slug: 'about', title: 'About', locale: 'en' };
    const nb = { slug: 'about', title: 'Om', locale: 'nb' };
    mocks.request.mockResolvedValueOnce(Response.json([en], { headers: { 'Content-Range': '0-0/2' } }));
    mocks.request.mockResolvedValueOnce(Response.json([nb], { headers: { 'Content-Range': '1-1/2' } }));
    const first = await get('status=draft&limit=200');
    expect(first.headers.get('cache-control')).toContain('no-store');
    expect(await first.json()).toEqual({ pages: [en], nextOffset: 1 });
    expect(await (await get('offset=1')).json()).toEqual({ pages: [nb], nextOffset: null });
    for (const [index, [url]] of mocks.request.mock.calls.entries()) {
      expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
        select: 'slug,title,locale', status: 'eq.published', order: 'slug.asc,locale.asc',
        limit: '100', offset: String(index)
      });
    }
  });

  it('rejects invalid offsets without querying pages', async () => {
    expect((await get('offset=-5')).status).toBe(400);
    expect((await get('offset=1.1')).status).toBe(400);
    expect(mocks.request).not.toHaveBeenCalled();
  });
});
