-- Run against the isolated database after setup. Check actual privileges as
-- well as the policy expression, which PostgreSQL resolves by function OID.
BEGIN;
DO $$
DECLARE
  client text;
BEGIN
  ASSERT to_regprocedure('public.media_storage_bucket()') IS NULL;
  ASSERT to_regprocedure('public.migration_uploads_bucket()') IS NULL;
  ASSERT to_regprocedure('public.current_author_id()') IS NULL;
  FOREACH client IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    ASSERT NOT has_schema_privilege(client, 'adastro_private', 'USAGE,CREATE');
    ASSERT NOT has_function_privilege(client, 'adastro_private.migration_uploads_bucket()', 'EXECUTE');
    ASSERT has_function_privilege(client, 'adastro_private.media_storage_bucket()', 'EXECUTE');
    ASSERT has_function_privilege(client, 'adastro_private.current_author_id()', 'EXECUTE') = (client = 'authenticated');
  END LOOP;
  ASSERT has_schema_privilege('service_role', 'adastro_private', 'USAGE');
  ASSERT has_function_privilege('service_role', 'adastro_private.migration_uploads_bucket()', 'EXECUTE');
END;
$$;

INSERT INTO auth.users (id, email, raw_app_meta_data)
VALUES ('00000000-0000-4000-8000-000000000011', 'policy-test@example.invalid', '{"role":"author"}');
INSERT INTO public.authors (id, auth_user_id, name, slug, email)
VALUES ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000011',
        'Policy Test', 'policy-test', 'policy-test@example.invalid');
INSERT INTO public.pages (title, slug, status, author_id) VALUES
  ('Own draft', 'policy-own', 'draft', '00000000-0000-4000-8000-000000000012'),
  ('Other draft', 'policy-other', 'draft', NULL);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000011","role":"authenticated","app_metadata":{"role":"author"}}';
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM public.pages WHERE slug = 'policy-other');
  UPDATE public.pages SET title = 'Edited' WHERE slug = 'policy-own';
  ASSERT FOUND, 'An author should still be able to edit their draft';
  UPDATE public.pages SET title = 'Denied' WHERE slug = 'policy-other';
  ASSERT NOT FOUND, 'An author must not be able to edit an unrelated draft';
END;
$$;
ROLLBACK;
