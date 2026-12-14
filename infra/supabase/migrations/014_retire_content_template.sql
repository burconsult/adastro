-- Retire the old section layout without changing page bodies or section rows.
-- Convert snapshots too so restoring a version cannot bring the old name back.
DO $$
DECLARE
  archive_slug text;
BEGIN
  SELECT lower(btrim(value #>> '{}', ' /')) INTO archive_slug
  FROM public.site_settings WHERE key = 'content.articleBasePath';

  UPDATE public.pages p
  SET template = CASE
    WHEN NOT EXISTS (SELECT 1 FROM public.page_sections s WHERE s.page_id = p.id) THEN 'default'
    WHEN slug = 'home' THEN 'home'
    WHEN slug IN ('blog', archive_slug) THEN 'blog'
    ELSE 'landing'
  END
  WHERE template = 'content';

  UPDATE public.page_versions
  SET snapshot = jsonb_set(snapshot, '{template}', to_jsonb(CASE
    WHEN jsonb_typeof(snapshot->'sections') IS DISTINCT FROM 'array'
      OR snapshot->'sections' = '[]'::jsonb THEN 'default'
    WHEN snapshot->>'slug' = 'home' THEN 'home'
    WHEN snapshot->>'slug' IN ('blog', archive_slug) THEN 'blog'
    ELSE 'landing'
  END))
  WHERE snapshot->>'template' = 'content';
END;
$$;
