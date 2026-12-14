import { afterEach, expect, it, vi } from 'vitest';
import { GET } from '../status';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('reports missing setup credentials without fetching site settings or calling Supabase', async () => {
  for (const key of ['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']) {
    vi.stubEnv(key, '');
  }
  const fetchSpy = vi.fn().mockRejectedValue(new Error('Unexpected network access'));
  vi.stubGlobal('fetch', fetchSpy);
  const request = new Request('https://example.org/api/setup/status');
  const response = await GET({ request } as Parameters<typeof GET>[0]);
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  const payload = await response.json();
  expect(payload.setupCompleted).toBe(false);
  expect(payload.contentRouting.articleBasePath).toBe('blog');
  expect(payload.checks).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'env.supabaseUrl', status: 'fail' }),
    expect.objectContaining({ id: 'env.supabasePublishableKey', status: 'fail' }),
    expect.objectContaining({ id: 'env.supabaseSecretKey', status: 'fail' })
  ]));
  expect(fetchSpy).not.toHaveBeenCalled();
});
