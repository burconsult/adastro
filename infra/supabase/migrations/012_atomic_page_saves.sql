-- Migration: Atomic page saves
-- Null section_inputs preserves existing rows. An empty array clears them.
CREATE OR REPLACE FUNCTION public.save_page_with_sections(
  target_page_id UUID,
  page_patch JSONB,
  section_inputs JSONB DEFAULT NULL,
  actor_author_id UUID DEFAULT NULL,
  expected_author_id UUID DEFAULT NULL,
  expected_updated_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  saved public.pages;
  fields public.pages;
  section_rows JSONB;
  snapshot_sections JSONB;
  written INTEGER;
BEGIN
  IF jsonb_typeof(page_patch) IS DISTINCT FROM 'object'
      OR (section_inputs IS NOT NULL AND jsonb_typeof(section_inputs) <> 'array') THEN
    RAISE EXCEPTION 'Invalid page or section payload.';
  END IF;

  IF target_page_id IS NULL THEN
    fields := jsonb_populate_record(NULL::public.pages, page_patch);
    INSERT INTO public.pages (
      title, slug, locale, status, template, content_blocks, content_html,
      excerpt, author_id, seo_metadata, published_at
    ) VALUES (
      fields.title, fields.slug, COALESCE(fields.locale, 'en'), COALESCE(fields.status, 'draft'),
      COALESCE(fields.template, 'default'), COALESCE(fields.content_blocks, '{"blocks": []}'::jsonb),
      fields.content_html, fields.excerpt, fields.author_id, fields.seo_metadata, fields.published_at
    ) RETURNING * INTO saved;
  ELSE
    -- Serialize saves on the parent before merging a patch or touching its sections.
    SELECT * INTO saved FROM public.pages WHERE id = target_page_id FOR UPDATE;
    IF NOT FOUND OR (expected_author_id IS NOT NULL AND saved.author_id IS DISTINCT FROM expected_author_id) THEN
      RAISE EXCEPTION 'Page no longer available.' USING ERRCODE = 'P0002';
    END IF;
    -- JS Date round trips only milliseconds.
    IF expected_updated_at IS NOT NULL AND
        date_trunc('milliseconds', saved.updated_at) IS DISTINCT FROM date_trunc('milliseconds', expected_updated_at) THEN
      RAISE EXCEPTION 'Page changed since it was loaded.' USING ERRCODE = 'PT409';
    END IF;

    fields := jsonb_populate_record(saved, page_patch);
    UPDATE public.pages SET
      title = fields.title, slug = fields.slug, locale = fields.locale, status = fields.status,
      template = fields.template, content_blocks = fields.content_blocks, content_html = fields.content_html,
      excerpt = fields.excerpt, author_id = fields.author_id, seo_metadata = fields.seo_metadata,
      published_at = fields.published_at
    WHERE id = target_page_id RETURNING * INTO saved;
  END IF;

  IF section_inputs IS NOT NULL THEN
    DELETE FROM public.page_sections s
    WHERE s.page_id = saved.id AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(section_inputs) AS input
      WHERE (input->>'id')::uuid = s.id
    );

    -- Preserve IDs when reordering, including restores. Never move a row between pages.
    INSERT INTO public.page_sections AS s (id, page_id, type, content, order_index)
    SELECT CASE WHEN target_page_id IS NULL THEN gen_random_uuid()
                ELSE COALESCE((item->>'id')::uuid, gen_random_uuid()) END,
           saved.id, item->>'type', COALESCE(item->'content', '{}'::jsonb),
           COALESCE((item->>'orderIndex')::integer, (ordinality - 1)::integer)
    FROM jsonb_array_elements(section_inputs) WITH ORDINALITY AS input(item, ordinality)
    ON CONFLICT (id) DO UPDATE SET
      type = EXCLUDED.type, content = EXCLUDED.content, order_index = EXCLUDED.order_index
    WHERE s.page_id = EXCLUDED.page_id;

    GET DIAGNOSTICS written = ROW_COUNT;
    IF written <> jsonb_array_length(section_inputs) THEN
      RAISE EXCEPTION 'Invalid section reference.' USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.order_index, s.id), '[]'::jsonb),
         COALESCE(jsonb_agg(jsonb_build_object(
           'id', s.id, 'type', s.type, 'content', s.content, 'orderIndex', s.order_index
         ) ORDER BY s.order_index, s.id), '[]'::jsonb)
  INTO section_rows, snapshot_sections
  FROM public.page_sections s WHERE s.page_id = saved.id;

  PERFORM public.create_page_version(saved.id, jsonb_build_object(
    'schemaVersion', 1, 'title', saved.title, 'slug', saved.slug, 'locale', saved.locale,
    'status', saved.status, 'template', saved.template, 'contentBlocks', saved.content_blocks,
    'contentHtml', saved.content_html, 'excerpt', saved.excerpt, 'authorId', saved.author_id,
    'seoMetadata', saved.seo_metadata, 'publishedAt', saved.published_at, 'sections', snapshot_sections
  ), actor_author_id);

  RETURN to_jsonb(saved) || jsonb_build_object('sections', section_rows);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_page_with_sections(UUID, JSONB, JSONB, UUID, UUID, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_page_with_sections(UUID, JSONB, JSONB, UUID, UUID, TIMESTAMPTZ)
  TO service_role;
