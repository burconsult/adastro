-- A pending revision never changes the live post's status or publication date.
CREATE TABLE IF NOT EXISTS public.scheduled_post_revisions (
  post_id UUID PRIMARY KEY REFERENCES public.posts(id) ON DELETE CASCADE,
  id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  base_updated_at TIMESTAMPTZ NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS idx_revision_due ON public.scheduled_post_revisions(scheduled_for)
  WHERE error_message IS NULL;
CREATE INDEX IF NOT EXISTS idx_revision_actor ON public.scheduled_post_revisions(actor_user_id);
ALTER TABLE public.scheduled_post_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_post_revisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.scheduled_post_revisions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduled_post_revisions TO service_role;

-- The server authenticates the actor. Lock the live post first, then compare the
-- queue token so two editors cannot replace or cancel each other's work silently.
CREATE OR REPLACE FUNCTION public.save_post_revision(
  target_post_id UUID, expected_revision_id UUID, expected_updated_at TIMESTAMPTZ,
  scheduled_time TIMESTAMPTZ, draft JSONB, actor_id UUID, actor_name TEXT, editor_role TEXT
) RETURNS UUID LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  live public.posts;
  previous_id UUID;
  saved_id UUID;
BEGIN
  SELECT * INTO live FROM public.posts WHERE id = target_post_id FOR UPDATE;
  IF NOT FOUND OR NOT COALESCE(editor_role = 'admin' OR (editor_role = 'author' AND EXISTS (
    SELECT 1 FROM public.authors WHERE id = live.author_id AND auth_user_id = actor_id
  )), false) THEN
    RAISE insufficient_privilege;
  END IF;
  SELECT id INTO previous_id FROM public.scheduled_post_revisions
    WHERE post_id = target_post_id FOR UPDATE;
  IF previous_id IS DISTINCT FROM expected_revision_id THEN
    RAISE EXCEPTION 'Scheduled update changed' USING ERRCODE = 'P0001';
  END IF;

  IF draft IS NULL THEN
    IF previous_id IS NULL THEN RAISE EXCEPTION 'No scheduled update'; END IF;
    DELETE FROM public.scheduled_post_revisions WHERE post_id = target_post_id;
  ELSE
    IF live.status IS DISTINCT FROM 'published'
      OR date_trunc('milliseconds', live.updated_at) IS DISTINCT FROM expected_updated_at
      OR live.author_id::text IS DISTINCT FROM draft->>'authorId'
      OR live.slug IS DISTINCT FROM draft->>'slug'
      OR live.locale IS DISTINCT FROM draft->>'locale'
      OR scheduled_time IS NULL OR scheduled_time <= statement_timestamp() THEN
      RAISE EXCEPTION 'Post changed or schedule expired';
    END IF;
    INSERT INTO public.scheduled_post_revisions (post_id, actor_user_id, base_updated_at, scheduled_for, snapshot)
      VALUES (target_post_id, actor_id, live.updated_at, scheduled_time, draft)
      ON CONFLICT (post_id) DO UPDATE SET id = EXCLUDED.id, actor_user_id = EXCLUDED.actor_user_id,
        base_updated_at = EXCLUDED.base_updated_at, scheduled_for = EXCLUDED.scheduled_for,
        snapshot = EXCLUDED.snapshot, error_message = NULL
      RETURNING id INTO saved_id;
  END IF;

  INSERT INTO public.audit_events (actor_user_id, actor_label, actor_role, action, entity_type, entity_id, entity_label, metadata)
    VALUES (actor_id, actor_name, editor_role,
      CASE WHEN draft IS NULL THEN 'post.revision.cancel' ELSE 'post.revision.schedule' END,
      'post', live.id::text, live.title, jsonb_build_object('revisionId', COALESCE(saved_id, previous_id), 'scheduledFor', scheduled_time));
  RETURN saved_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_post_revision(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_post_revision(UUID, UUID, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, UUID, TEXT, TEXT)
  TO service_role;

-- Cron runs as the migration owner. No client grants are needed to read Auth.
CREATE OR REPLACE FUNCTION public.process_scheduled_post_revisions()
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  item RECORD;
  draft JSONB;
  author_ref UUID;
BEGIN
  FOR item IN
    SELECT r.*, p.updated_at, p.author_id, p.published_at, p.status, p.custom_fields
    FROM public.posts p JOIN public.scheduled_post_revisions r ON r.post_id = p.id
    WHERE r.error_message IS NULL AND r.scheduled_for <= statement_timestamp()
    ORDER BY r.scheduled_for, r.id LIMIT 100 FOR UPDATE OF p, r SKIP LOCKED
  LOOP
    BEGIN
      IF item.status IS DISTINCT FROM 'published' OR item.updated_at IS DISTINCT FROM item.base_updated_at THEN
        UPDATE public.scheduled_post_revisions SET error_message = 'The live post changed. Review and reschedule.'
          WHERE id = item.id;
        CONTINUE;
      END IF;

      SELECT a.id INTO author_ref FROM public.authors a WHERE a.auth_user_id = item.actor_user_id;
      IF NOT EXISTS (
        SELECT 1 FROM auth.users u WHERE u.id = item.actor_user_id
          AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until <= statement_timestamp())
          AND (u.raw_app_meta_data->>'role' = 'admin'
            OR (u.raw_app_meta_data->>'role' = 'author' AND author_ref = item.author_id))
      ) THEN
        UPDATE public.scheduled_post_revisions SET error_message = 'Publishing access changed. Review and reschedule.'
          WHERE id = item.id;
        CONTINUE;
      END IF;

      draft := item.snapshot;
      UPDATE public.posts SET title = draft->>'title', content = draft->>'content',
        blocks = draft->'blocks', excerpt = draft->>'excerpt',
        featured_image_id = (draft->>'featuredImageId')::uuid,
        audio_asset_id = (draft->>'audioAssetId')::uuid, seo_metadata = draft->'seoMetadata'
        WHERE id = item.post_id;
      DELETE FROM public.post_categories WHERE post_id = item.post_id;
      INSERT INTO public.post_categories (post_id, category_id)
        SELECT item.post_id, value::uuid FROM jsonb_array_elements_text(draft->'categoryIds');
      DELETE FROM public.post_tags WHERE post_id = item.post_id;
      INSERT INTO public.post_tags (post_id, tag_id)
        SELECT item.post_id, value::uuid FROM jsonb_array_elements_text(draft->'tagIds');

      PERFORM public.create_post_version(item.post_id, draft || jsonb_build_object(
        'schemaVersion', 1, 'status', 'published', 'publishedAt', item.published_at,
        'customFields', item.custom_fields), author_ref);
      INSERT INTO public.audit_events (actor_label, actor_role, action, entity_type, entity_id, entity_label, source, metadata)
        VALUES ('Scheduled publisher', 'system', 'post.revision.publish', 'post', item.post_id::text,
          draft->>'title', 'system', jsonb_build_object('revisionId', item.id, 'scheduledBy', item.actor_user_id));
      DELETE FROM public.scheduled_post_revisions WHERE id = item.id;
    EXCEPTION WHEN OTHERS THEN
      -- A deleted asset or taxonomy entry must also roll back the content and version.
      UPDATE public.scheduled_post_revisions
        SET error_message = 'Publication failed. Check linked media and taxonomy, then reschedule.'
        WHERE id = item.id;
    END;
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.process_scheduled_post_revisions() FROM PUBLIC, anon, authenticated, service_role;

DO $$
BEGIN
  PERFORM cron.schedule('adastro-publish-scheduled-revisions', '* * * * *',
    'SELECT public.process_scheduled_post_revisions();');
END;
$$;
