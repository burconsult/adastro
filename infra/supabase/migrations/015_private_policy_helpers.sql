-- Upgrade sites through 014. Run the complete file in a single transaction.
-- Keep this schema outside the Data API. Policies bind functions by OID, so
-- callers need EXECUTE for the policy expression but no direct schema access.
CREATE SCHEMA IF NOT EXISTS adastro_private;
REVOKE ALL ON SCHEMA adastro_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA adastro_private TO service_role;

-- Preserve policy bindings, including storage policies left by a local reset.
-- An unexpected second copy in the destination must abort the transaction.
DO $$
BEGIN
  IF to_regprocedure('public.media_storage_bucket()') IS NOT NULL THEN
    ALTER FUNCTION public.media_storage_bucket() SET SCHEMA adastro_private;
  END IF;
  IF to_regprocedure('public.migration_uploads_bucket()') IS NOT NULL THEN
    ALTER FUNCTION public.migration_uploads_bucket() SET SCHEMA adastro_private;
  END IF;
  IF to_regprocedure('public.current_author_id()') IS NOT NULL THEN
    ALTER FUNCTION public.current_author_id() SET SCHEMA adastro_private;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION adastro_private.current_author_id() FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION adastro_private.media_storage_bucket() FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION adastro_private.migration_uploads_bucket() FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION adastro_private.current_author_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION adastro_private.media_storage_bucket() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION adastro_private.migration_uploads_bucket() TO service_role;
