import { supabaseAdmin } from '../supabase.js';
import { isMissingRelationError } from './runtime.js';

const required = ['site_settings', 'authors', 'posts', 'pages', 'page_sections', 'scheduled_post_revisions'];

// Resolve function signatures without invoking any writer. The probe is fixed,
// never assembled from a request or editable settings.
const functions = `SELECT
  'public.save_page_with_sections(uuid,jsonb,jsonb,uuid,uuid,timestamptz)'::regprocedure,
  'public.save_post_revision(uuid,uuid,timestamptz,timestamptz,jsonb,uuid,text,text)'::regprocedure,
  'public.process_scheduled_post_revisions()'::regprocedure,
  'adastro_private.current_author_id()'::regprocedure,
  'adastro_private.media_storage_bucket()'::regprocedure,
  'adastro_private.migration_uploads_bucket()'::regprocedure`;

export async function probeCoreSchema() {
  const [tableResults, helpers] = await Promise.all([
    Promise.all(required.map(async table => {
      const { error } = await supabaseAdmin.from(table).select('*', { head: true }).limit(1);
      if (!error) return null;
      return isMissingRelationError(error.message) ? 'Missing table ' + table : 'Could not verify ' + table;
    })),
    supabaseAdmin.rpc('exec_sql', { sql: functions })
  ]);
  const problems = tableResults.filter(Boolean);
  if (helpers.error) problems.push('Could not verify the SQL, editorial and policy functions');
  return {
    ready: problems.length === 0,
    detail: problems.length ? problems.join('. ') + '.' : 'Core tables and helper functions are available.',
    action: problems.length
      ? 'Run Core Schema SQL for a fresh install. On an existing site apply pending numbered migrations through 015.'
      : undefined
  };
}
