import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../routing';
import { POST as automate } from '../automate';

const db = vi.hoisted(() => ({ read: vi.fn(), upsert: vi.fn(), reset: vi.fn(), provision: vi.fn(), updates: vi.fn() }));
vi.mock('@/lib/setup/gate', () => ({ assertSetupApiAccess: vi.fn(), SetupAccessError: Error }));
vi.mock('@/lib/setup/core-schema', () => ({ probeCoreSchema: async () => ({ ready: true }) }));
vi.mock('@/lib/setup/runtime', () => ({
  hasRequiredSetupEnv: () => true,
  sanitizeBaseUrl: (value: string) => value,
  isMissingRelationError: () => false
}));
vi.mock('@/lib/services/settings-service', () => ({
  SettingsService: class {
    initializeDefaultSettings = vi.fn();
    getSettings = async () => ({ 'content.defaultLocale': 'nb', 'content.locales': ['nb', 'en'] });
    updateSettings = db.updates;
  }
}));
vi.mock('@/lib/storage/buckets', () => ({
  getStorageBucketConfig: async () => ({ media: 'media', migrationUploads: 'imports' }),
  upsertStorageBucketConfig: vi.fn()
}));
vi.mock('@/lib/site-config', () => ({
  resetAllSiteConfigCaches: db.reset,
  getSiteContentRouting: async () => ({ articleBasePath: 'articles' }),
  getSiteLocaleConfig: async () => ({ defaultLocale: 'nb', locales: ['nb', 'en'] })
}));
vi.mock('@/lib/services/system-pages', () => ({ ensureLocalizedSystemPages: db.provision }));
vi.mock('@/lib/supabase', () => ({
  isSupabaseAdminConfigured: true,
  supabaseAdmin: {
    from: () => ({ select: () => ({ in: db.read }), upsert: db.upsert }),
    storage: { listBuckets: async () => ({ data: [{ id: 'media' }, { id: 'imports' }] }) }
  }
}));

const post = (payload: unknown) => POST({
  request: new Request('https://example.org/api/setup/routing', {
    method: 'POST', body: JSON.stringify(payload)
  })
} as Parameters<typeof POST>[0]);

describe('setup article routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.read.mockResolvedValue({ data: [
      { key: 'content.articleBasePath', value: 'articles' },
      { key: 'content.articlePermalinkStyle', value: 'wordpress' },
      { key: 'content.defaultLocale', value: 'nb' },
      { key: 'content.locales', value: ['nb', 'en'] }
    ] });
    db.upsert.mockResolvedValue({ error: null });
  });

  it('reruns setup without replacing existing article routes, menus or enabled locales', async () => {
    db.provision.mockResolvedValue({ createdSlugs: [] });
    const response = await automate({
      request: new Request('https://example.org/api/setup/automate', {
        method: 'POST',
        body: JSON.stringify({ siteUrl: 'https://example.org', forceFeatureDefaultsDisabled: false })
      })
    } as Parameters<typeof automate>[0]);
    expect(response.status).toBe(200);
    expect(db.updates).toHaveBeenCalledWith({ 'site.url': 'https://example.org' });
    expect(db.provision).toHaveBeenCalledTimes(2);
    expect(db.provision).toHaveBeenCalledWith(expect.objectContaining({ articleBasePath: 'articles', targetLocale: 'nb' }));
  });

  it('leaves stored article settings alone when only activating a locale', async () => {
    const response = await post({ activeLocales: ['nb', 'en', 'es'] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ articleBasePath: 'articles', articlePermalinkStyle: 'wordpress', defaultLocale: 'nb' });
    expect(db.upsert.mock.calls[0][0]).toHaveLength(2);
    expect(db.provision).toHaveBeenCalledWith(expect.objectContaining({ articleBasePath: 'articles', targetLocale: 'es' }));
    expect(db.reset).toHaveBeenCalled();
  });

  it('writes a custom slug without switching the permalink style or losing locales', async () => {
    const result = await post({ articleBasePath: '/Field-Notes/' });
    expect(await result.json()).toMatchObject({ articleBasePath: 'field-notes', articlePermalinkStyle: 'wordpress', activeLocales: ['nb', 'en'] });
    expect(db.upsert.mock.calls[0][0]).toContainEqual(expect.objectContaining({ key: 'content.articleBasePath', value: 'field-notes' }));
  });

  it('initializes both missing routing settings on a fresh install', async () => {
    db.read.mockResolvedValueOnce({ data: [] });
    const response = await post({});
    expect(await response.json()).toMatchObject({ articleBasePath: 'blog', articlePermalinkStyle: 'segment' });
    expect(db.upsert.mock.calls[0][0]).toHaveLength(4);
  });

  it('does not write on invalid requests or read failures', async () => {
    expect((await post({ articleBasePath: 'admin' })).status).toBe(400);
    expect((await post({ articlePermalinkStyle: 'unsupported' })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    db.read.mockResolvedValueOnce({ error: { message: 'timed out' } });
    expect((await post({})).status).toBe(500);
    expect(db.upsert).not.toHaveBeenCalled();
  });
});
