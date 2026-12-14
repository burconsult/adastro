-- Run against an isolated, seeded local database with psql -v ON_ERROR_STOP=1.
BEGIN;
DO $$
DECLARE
  signature text := 'public.save_page_with_sections(uuid,jsonb,jsonb,uuid,uuid,timestamptz)';
BEGIN
  IF has_function_privilege('anon', signature, 'EXECUTE')
     OR has_function_privilege('authenticated', signature, 'EXECUTE')
     OR NOT has_function_privilege('service_role', signature, 'EXECUTE') THEN
    RAISE EXCEPTION 'Page saves must be service-only';
  END IF;
END;
$$;

SET LOCAL ROLE service_role;
DO $$
DECLARE
  owner_id uuid := (SELECT id FROM public.authors LIMIT 1);
  page_id_under_test uuid;
  first_id uuid;
  second_id uuid;
  other_id uuid;
  saved jsonb;
  expected_time timestamptz;
  snapshot_saved jsonb;
  original_sections jsonb;
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'An author is required for this test'; END IF;
  saved := public.save_page_with_sections(NULL,
    jsonb_build_object('slug', gen_random_uuid(), 'title', 'Original', 'author_id', owner_id, 'template', 'landing'),
    '[{"type":"hero","content":{"heading":"A"}},{"type":"cta","content":{"heading":"B"}}]', owner_id);
  page_id_under_test := (saved->>'id')::uuid;
  first_id := (saved#>>'{sections,0,id}')::uuid;
  second_id := (saved#>>'{sections,1,id}')::uuid;
  expected_time := date_trunc('milliseconds', (saved->>'updated_at')::timestamptz);
  IF first_id IS NULL OR second_id IS NULL OR first_id = second_id THEN
    RAISE EXCEPTION 'New sections missing or sharing identifiers';
  END IF;

  SELECT snapshot INTO STRICT snapshot_saved FROM public.page_versions
    WHERE page_id = page_id_under_test AND created_by = owner_id AND version_number = 1;
  original_sections := snapshot_saved->'sections';
  IF original_sections#>>'{0,id}' IS DISTINCT FROM first_id::text
     OR original_sections#>>'{1,orderIndex}' IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'Incorrect version snapshot';
  END IF;

  saved := public.save_page_with_sections(page_id_under_test, '{"title":"Reordered"}',
    jsonb_build_array(original_sections->1 || '{"orderIndex":0}'::jsonb,
                      original_sections->0 || '{"orderIndex":1}'::jsonb),
    owner_id, owner_id, expected_time);
  IF saved#>>'{sections,0,id}' IS DISTINCT FROM second_id::text
     OR saved#>>'{sections,1,id}' IS DISTINCT FROM first_id::text
     OR saved->>'author_id' IS DISTINCT FROM owner_id::text THEN
    RAISE EXCEPTION 'Reorder changed identity or lost page fields';
  END IF;

  saved := public.save_page_with_sections(page_id_under_test, '{"excerpt":"Retained"}', NULL, owner_id);
  IF saved#>>'{sections,0,id}' IS DISTINCT FROM second_id::text THEN
    RAISE EXCEPTION 'Partial save replaced existing sections';
  END IF;

  BEGIN
    PERFORM public.save_page_with_sections(page_id_under_test, '{"title":"Stale"}', '[]', owner_id,
      owner_id, expected_time - interval '1 day');
    RAISE EXCEPTION 'Stale save succeeded';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;

  BEGIN
    PERFORM public.save_page_with_sections(page_id_under_test, '{"title":"Wrong owner"}', '[]', owner_id, gen_random_uuid());
    RAISE EXCEPTION 'Changed owner was ignored';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL;
  END;

  -- A failure at the last step must undo the page update and section deletion.
  BEGIN
    PERFORM public.save_page_with_sections(page_id_under_test, '{"title":"Rejected"}', '[]', gen_random_uuid());
    RAISE EXCEPTION 'Invalid version author accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  saved := public.save_page_with_sections(NULL,
    jsonb_build_object('slug', gen_random_uuid(), 'title', 'Other'), '[{"type":"image"}]', owner_id);
  other_id := (saved#>>'{sections,0,id}')::uuid;
  BEGIN
    PERFORM public.save_page_with_sections(page_id_under_test, '{"title":"Conflict"}',
      jsonb_build_array(jsonb_build_object('id', other_id, 'type', 'hero')), owner_id);
    RAISE EXCEPTION 'Cross-page section ID accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  IF NOT EXISTS (SELECT 1 FROM public.pages WHERE id = page_id_under_test AND title = 'Reordered' AND excerpt = 'Retained')
     OR NOT EXISTS (SELECT 1 FROM public.page_sections WHERE id = second_id AND page_id = page_id_under_test AND order_index = 0)
     OR NOT EXISTS (SELECT 1 FROM public.page_sections WHERE id = other_id AND type = 'image')
     OR (SELECT count(*) FROM public.page_versions WHERE page_id = page_id_under_test) <> 3 THEN
    RAISE EXCEPTION 'A failed write left a partial page, section, or version';
  END IF;

  saved := public.save_page_with_sections(page_id_under_test, '{}', '[]', owner_id);
  IF saved->'sections' IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'Explicit clear failed'; END IF;
  saved := public.save_page_with_sections(page_id_under_test, '{"title":"Original","excerpt":null}', original_sections, owner_id);
  IF saved#>>'{sections,0,id}' IS DISTINCT FROM first_id::text
     OR saved->>'excerpt' IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM public.page_versions WHERE page_id = page_id_under_test
       AND version_number = 5 AND snapshot->'sections' = original_sections) THEN
    RAISE EXCEPTION 'Restoring the snapshot did not recreate section identities and append history';
  END IF;
END;
$$;
ROLLBACK;
