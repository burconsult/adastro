import { describe, expect, it, vi } from 'vitest';
import { probeCoreSchema } from '../core-schema';

const rpc = vi.hoisted(() => vi.fn());
const lookup = vi.hoisted(() => vi.fn());
vi.mock('../../supabase.js', () => ({
  supabaseAdmin: { rpc, from: (name: string) => ({ select: () => ({ limit: () => lookup(name) }) }) }
}));

describe('editorial schema readiness', () => {
  it('checks the revision table and function signatures without running writers', async () => {
    lookup.mockReturnValue({ error: null });
    rpc.mockResolvedValue({ error: null });
    expect(await probeCoreSchema()).toMatchObject({ ready: true });
    expect(lookup).toHaveBeenCalledWith('scheduled_post_revisions');
    expect(rpc).toHaveBeenCalledWith('exec_sql', { sql: expect.stringMatching(/save_page_with_sections.*regprocedure,[\s\S]*save_post_revision.*regprocedure/) });
    for (const name of ['current_author_id', 'media_storage_bucket', 'migration_uploads_bucket']) {
      expect(rpc).toHaveBeenCalledWith('exec_sql', { sql: expect.stringContaining(`'adastro_private.${name}()'::regprocedure`) });
    }
  });

  it('fails closed with upgrade instructions when a table or function is unavailable', async () => {
    lookup.mockImplementation((table: string) => ({
      error: table === 'scheduled_post_revisions' ? { message: 'relation does not exist' } : null
    }));
    rpc.mockResolvedValue({ error: null });
    expect(await probeCoreSchema()).toMatchObject({ ready: false, detail: expect.stringContaining('scheduled_post_revisions') });
    lookup.mockReturnValue({ error: null });
    rpc.mockResolvedValue({ error: { message: 'private database details' } });
    const result = await probeCoreSchema();
    expect(result).toMatchObject({ ready: false, action: expect.stringContaining('015') });
    expect(result.detail).not.toContain('private');
  });
});
