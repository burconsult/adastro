import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = (name: string) => readFileSync(resolve(process.cwd(), 'infra/supabase/migrations', name), 'utf8');
const sql = migration('012_atomic_page_saves.sql');

describe('atomic page migration', () => {
  it('installs the same save function and privileges on new and existing sites', () => {
    expect(migration('000_core.sql')).toContain(sql.trim());
    expect(sql).toContain("SECURITY INVOKER\nSET search_path = ''");
    const signature = 'public.save_page_with_sections(UUID, JSONB, JSONB, UUID, UUID, TIMESTAMPTZ)';
    expect(sql).toContain(`REVOKE EXECUTE ON FUNCTION ${signature}\n  FROM PUBLIC, anon, authenticated;`);
    expect(sql).toContain(`GRANT EXECUTE ON FUNCTION ${signature}\n  TO service_role;`);
  });

  it('locks the target before checking ownership, saving its sections and appending history', () => {
    expect(sql).toMatch(/FOR UPDATE;[\s\S]*saved.author_id IS DISTINCT FROM expected_author_id[\s\S]*PT409[\s\S]*UPDATE public.pages SET/);
    expect(sql).toMatch(/IF section_inputs IS NOT NULL THEN[\s\S]*WHERE s.page_id = EXCLUDED.page_id;[\s\S]*PERFORM public.create_page_version/);
  });
});
