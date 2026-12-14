-- Run with psql -v ON_ERROR_STOP=1 against a disposable, migrated local database.
BEGIN;

DO $$
DECLARE
  actor UUID := gen_random_uuid();
  owner_id UUID := gen_random_uuid();
  target UUID := gen_random_uuid();
  term UUID := gen_random_uuid();
  original_time TIMESTAMPTZ := now() - interval '1 year';
  original_update TIMESTAMPTZ := now() - interval '1 day';
  base TIMESTAMPTZ := date_trunc('milliseconds', original_update);
  due TIMESTAMPTZ := now() + interval '1 hour';
  draft JSONB;
  token UUID;
  replacement UUID;
  signature TEXT := 'public.save_post_revision(uuid,uuid,timestamptz,timestamptz,jsonb,uuid,text,text)';
BEGIN
  ASSERT NOT has_table_privilege('anon', 'public.scheduled_post_revisions', 'select');
  ASSERT NOT has_table_privilege('authenticated', 'public.scheduled_post_revisions', 'select');
  ASSERT NOT has_function_privilege('anon', signature, 'execute');
  ASSERT NOT has_function_privilege('authenticated', signature, 'execute');
  ASSERT has_function_privilege('service_role', signature, 'execute');
  ASSERT NOT has_function_privilege('service_role','public.process_scheduled_post_revisions()', 'execute');
  ASSERT (SELECT count(*) = 1 FROM cron.job WHERE jobname = 'adastro-publish-scheduled-revisions');

  INSERT INTO auth.users (id, email, raw_app_meta_data)
    VALUES (actor, actor || '@example.test', '{"role":"author"}');
  INSERT INTO public.authors (id, auth_user_id, name, slug, email)
    VALUES (owner_id, actor, 'Example', owner_id::text, owner_id || '@example.test');
  INSERT INTO public.tags (id, name, slug) VALUES (term, term::text, term::text);
  INSERT INTO public.posts (id, title, slug, author_id, content, status, published_at, updated_at, custom_fields)
    VALUES (target, 'Live', target::text, owner_id, 'Original', 'published', original_time, original_update, '{"keep":true}');
  draft := jsonb_build_object('title', 'Revised', 'slug', target, 'locale', 'en', 'authorId', owner_id,
    'content', 'Second', 'blocks', '{"blocks":[]}'::jsonb, 'categoryIds', '[]'::jsonb, 'tagIds', jsonb_build_array(term));

  SET LOCAL ROLE service_role;
  token := public.save_post_revision(target, NULL, base, due, draft, actor, 'Example', 'author');
  replacement := public.save_post_revision(target, token, base, due, draft, actor, 'Example', 'author');
  ASSERT replacement <> token;
  BEGIN
    PERFORM public.save_post_revision(target, token, base, NULL, NULL, actor, 'Example', 'author');
    ASSERT false, 'Cancellation with an old token succeeded';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;
  RESET ROLE;

  PERFORM public.process_scheduled_post_revisions();
  ASSERT (SELECT title = 'Live' AND status = 'published' AND updated_at = original_update FROM public.posts WHERE id = target);
  ASSERT (SELECT count(*) = 0 FROM public.post_versions WHERE post_id = target);
  UPDATE public.scheduled_post_revisions SET scheduled_for = now() WHERE id = replacement;
  PERFORM public.process_scheduled_post_revisions();
  ASSERT (SELECT count(*) = 0 FROM public.scheduled_post_revisions WHERE post_id = target), 'Due update failed';
  ASSERT (SELECT title = 'Revised' AND content = 'Second' AND status = 'published' AND published_at = original_time
    AND custom_fields = '{"keep":true}'::jsonb FROM public.posts WHERE id = target);
  ASSERT (SELECT count(*) = 1 FROM public.post_tags WHERE post_id = target AND tag_id = term);
  PERFORM public.process_scheduled_post_revisions();
  ASSERT (SELECT count(*) = 1 FROM public.post_versions WHERE post_id = target AND created_by = owner_id
    AND snapshot->>'title' = 'Revised' AND snapshot->>'status' = 'published');
  ASSERT (SELECT count(*) = 1 FROM public.audit_events WHERE entity_id = target::text AND action = 'post.revision.publish');

  base := date_trunc('milliseconds', now());
  draft := draft || jsonb_build_object('title', 'Must never go live', 'tagIds', jsonb_build_array(gen_random_uuid()));
  token := public.save_post_revision(target, NULL, base, due, draft, actor, 'Example', 'author');
  UPDATE public.scheduled_post_revisions SET scheduled_for = now(), base_updated_at = original_update WHERE id = token;
  PERFORM public.process_scheduled_post_revisions();
  ASSERT (SELECT error_message LIKE 'The live post changed%' FROM public.scheduled_post_revisions WHERE id = token);

  token := public.save_post_revision(target, token, base, due, draft, actor, 'Example', 'author');
  UPDATE auth.users SET raw_app_meta_data = '{"role":"reader"}' WHERE id = actor;
  UPDATE public.scheduled_post_revisions SET scheduled_for = now() WHERE id = token;
  PERFORM public.process_scheduled_post_revisions();
  ASSERT (SELECT error_message LIKE 'Publishing access changed%' FROM public.scheduled_post_revisions WHERE id = token);

  UPDATE auth.users SET raw_app_meta_data = '{"role":"author"}' WHERE id = actor;
  token := public.save_post_revision(target, token, base, due, draft, actor, 'Example', 'author');
  UPDATE public.scheduled_post_revisions SET scheduled_for = now() WHERE id = token;
  PERFORM public.process_scheduled_post_revisions();
  ASSERT (SELECT error_message LIKE 'Publication failed%' FROM public.scheduled_post_revisions WHERE id = token);
  ASSERT (SELECT title = 'Revised' FROM public.posts WHERE id = target);
  ASSERT (SELECT count(*) = 1 FROM public.post_versions WHERE post_id = target);
  ASSERT (SELECT count(*) = 1 FROM public.post_tags WHERE post_id = target AND tag_id = term);
  PERFORM public.save_post_revision(target, token, base, NULL, NULL, actor, 'Example', 'author');
  ASSERT (SELECT count(*) = 0 FROM public.scheduled_post_revisions WHERE post_id = target);
END;
$$;

ROLLBACK;
