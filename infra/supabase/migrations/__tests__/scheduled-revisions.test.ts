import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('scheduled post revisions', () => {
  it('ships identical workers, permissions and cron registration for new and upgrading sites', () => {
    const load = (file: string) => readFileSync('infra/supabase/migrations/' + file, 'utf8');
    expect(load('000_core.sql')).toContain(load('013_scheduled_post_revisions.sql').trim());
  });
});
