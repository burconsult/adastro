-- Migration: Core Schema (v1.0.0)
-- Created: 2025-02-12
-- Description: Consolidated schema for initial installs

-- Migration: Initial Schema (v1.0.0)
-- Created: 2025-01-19
-- Description: Fresh schema using Supabase Auth roles (admin/author/reader)

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Core tables
CREATE TABLE IF NOT EXISTS authors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  bio TEXT,
  avatar_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  parent_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  filename TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  alt_text TEXT,
  caption TEXT,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  dimensions JSONB,
  uploaded_by UUID REFERENCES authors(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS original_filename TEXT,
  ADD COLUMN IF NOT EXISTS original_storage_path TEXT,
  ADD COLUMN IF NOT EXISTS original_mime_type TEXT,
  ADD COLUMN IF NOT EXISTS original_file_size INTEGER,
  ADD COLUMN IF NOT EXISTS original_dimensions JSONB;

CREATE TABLE IF NOT EXISTS posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale ~ '^[a-z]{2}(-[a-z]{2})?$'),
  content TEXT NOT NULL,
  blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  excerpt TEXT,
  author_id UUID REFERENCES authors(id) ON DELETE CASCADE NOT NULL,
  featured_image_id UUID REFERENCES media_assets(id) ON DELETE SET NULL,
  status TEXT CHECK (status IN ('draft', 'published', 'scheduled')) DEFAULT 'draft',
  published_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  seo_metadata JSONB,
  custom_fields JSONB,
  CONSTRAINT posts_locale_slug_unique UNIQUE (locale, slug)
);

CREATE TABLE IF NOT EXISTS post_categories (
  post_id UUID REFERENCES posts(id) ON DELETE CASCADE,
  category_id UUID REFERENCES categories(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, category_id)
);

CREATE TABLE IF NOT EXISTS post_tags (
  post_id UUID REFERENCES posts(id) ON DELETE CASCADE,
  tag_id UUID REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

CREATE TABLE IF NOT EXISTS post_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES posts(id) ON DELETE CASCADE NOT NULL,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  created_by UUID REFERENCES authors(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT post_versions_post_version_unique UNIQUE (post_id, version_number)
);

-- Admin feature tables
CREATE TABLE IF NOT EXISTS site_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(255) UNIQUE NOT NULL,
  value JSONB NOT NULL,
  category VARCHAR(100) NOT NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id UUID,
  data JSONB NOT NULL,
  user_agent TEXT,
  ip_address INET,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS migration_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  filename VARCHAR(255) NOT NULL,
  status VARCHAR(50) NOT NULL CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'cancelled', 'rolled_back')),
  progress INTEGER DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  total_items INTEGER DEFAULT 0,
  processed_items INTEGER DEFAULT 0,
  options JSONB,
  rollback_safe BOOLEAN DEFAULT true,
  results JSONB,
  error_log TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  started_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS migration_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID REFERENCES migration_jobs(id) ON DELETE CASCADE NOT NULL,
  entity_type VARCHAR(50) NOT NULL CHECK (entity_type IN ('author', 'category', 'tag', 'media', 'post')),
  entity_id UUID NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scheduled_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES posts(id) ON DELETE CASCADE NOT NULL,
  scheduled_for TIMESTAMP WITH TIME ZONE NOT NULL,
  status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'published', 'failed', 'cancelled')),
  retry_count INTEGER DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  level VARCHAR(20) NOT NULL CHECK (level IN ('debug', 'info', 'warn', 'error', 'critical')),
  category VARCHAR(100) NOT NULL,
  message TEXT NOT NULL,
  data JSONB,
  source VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_posts_author_id ON posts(author_id);
CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);
CREATE INDEX IF NOT EXISTS idx_posts_published_at ON posts(published_at);
CREATE INDEX IF NOT EXISTS idx_posts_locale ON posts(locale);
CREATE INDEX IF NOT EXISTS idx_posts_locale_slug ON posts(locale, slug);
CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at);
CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
CREATE INDEX IF NOT EXISTS idx_tags_slug ON tags(slug);
CREATE INDEX IF NOT EXISTS idx_post_versions_post_id ON post_versions(post_id);
CREATE INDEX IF NOT EXISTS idx_post_versions_post_created_at ON post_versions(post_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_site_settings_key ON site_settings(key);
CREATE INDEX IF NOT EXISTS idx_site_settings_category ON site_settings(category);
CREATE INDEX IF NOT EXISTS idx_site_settings_updated_at ON site_settings(updated_at);

CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON analytics_events(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_entity ON analytics_events(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at ON analytics_events(created_at);

CREATE INDEX IF NOT EXISTS idx_migration_jobs_status ON migration_jobs(status);
CREATE INDEX IF NOT EXISTS idx_migration_jobs_created_at ON migration_jobs(created_at);
CREATE INDEX IF NOT EXISTS idx_migration_artifacts_job_id ON migration_artifacts(job_id);
CREATE INDEX IF NOT EXISTS idx_migration_artifacts_type ON migration_artifacts(entity_type);

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_scheduled_for ON scheduled_posts(scheduled_for);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_status ON scheduled_posts(status);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_post_id ON scheduled_posts(post_id);

CREATE INDEX IF NOT EXISTS idx_system_logs_level ON system_logs(level);
CREATE INDEX IF NOT EXISTS idx_system_logs_category ON system_logs(category);
CREATE INDEX IF NOT EXISTS idx_system_logs_created_at ON system_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_system_logs_level_created_at ON system_logs(level, created_at);

-- Helper function used by feature installers/uninstallers to run DDL safely with service role.
CREATE OR REPLACE FUNCTION public.exec_sql(sql text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  EXECUTE sql;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.exec_sql(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exec_sql(text) TO service_role;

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

-- Storage bucket helpers keep bucket names configurable per installation while
-- exposing only fixed, non-secret settings to storage policies.
CREATE OR REPLACE FUNCTION adastro_private.media_storage_bucket()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN jsonb_typeof(value) = 'string' THEN value #>> '{}'
        ELSE trim(both '"' from value::text)
      END
      FROM public.site_settings
      WHERE key = 'storage.buckets.media'
      LIMIT 1
    ),
    'media-assets'
  );
$$;

CREATE OR REPLACE FUNCTION adastro_private.migration_uploads_bucket()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN jsonb_typeof(value) = 'string' THEN value #>> '{}'
        ELSE trim(both '"' from value::text)
      END
      FROM public.site_settings
      WHERE key = 'storage.buckets.migrationUploads'
      LIMIT 1
    ),
    'migration-uploads'
  );
$$;

-- Updated-at helper
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER update_posts_updated_at
  BEFORE UPDATE ON posts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_authors_updated_at
  BEFORE UPDATE ON authors
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_site_settings_updated_at
  BEFORE UPDATE ON site_settings
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_scheduled_posts_updated_at
  BEFORE UPDATE ON scheduled_posts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Auth helpers
CREATE OR REPLACE FUNCTION adastro_private.current_author_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id
  FROM public.authors
  WHERE auth_user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.role() = 'authenticated' THEN
      COALESCE(NULLIF(auth.jwt() -> 'app_metadata' ->> 'role', ''), 'reader')
    ELSE 'anon'
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.current_role() = 'admin';
$$;

CREATE OR REPLACE FUNCTION public.is_author()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT public.current_role() IN ('admin', 'author');
$$;

REVOKE EXECUTE ON FUNCTION adastro_private.current_author_id() FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION adastro_private.media_storage_bucket() FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION adastro_private.migration_uploads_bucket() FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION adastro_private.current_author_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION adastro_private.media_storage_bucket() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION adastro_private.migration_uploads_bucket() TO service_role;

-- Column-level privacy
REVOKE SELECT ON TABLE public.authors FROM anon, authenticated;
GRANT SELECT (id, name, slug, bio, avatar_url, created_at, updated_at) ON public.authors TO anon, authenticated;
GRANT SELECT ON TABLE public.authors TO service_role;

REVOKE SELECT ON TABLE public.media_assets FROM anon, authenticated;
GRANT SELECT (id, filename, storage_path, alt_text, caption, mime_type, file_size, dimensions, created_at)
  ON public.media_assets TO anon, authenticated;
GRANT SELECT ON TABLE public.media_assets TO service_role;

-- Enable Row Level Security
ALTER TABLE authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE migration_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE migration_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_logs ENABLE ROW LEVEL SECURITY;

-- Public read access
CREATE POLICY "Public can read published posts" ON posts
  FOR SELECT USING (status = 'published');

CREATE POLICY "Public can read categories" ON categories
  FOR SELECT USING (true);

CREATE POLICY "Public can read tags" ON tags
  FOR SELECT USING (true);

CREATE POLICY "Public can read author profiles" ON authors
  FOR SELECT USING (true);

CREATE POLICY "Public can read media assets" ON media_assets
  FOR SELECT USING (true);

CREATE POLICY "Public can read published post categories" ON post_categories
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_categories.post_id
        AND posts.status = 'published'
    )
  );

CREATE POLICY "Public can read published post tags" ON post_tags
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_tags.post_id
        AND posts.status = 'published'
    )
  );

-- Author/admin access
CREATE POLICY "Authors can read own posts" ON posts
  FOR SELECT USING (
    public.is_admin()
    OR author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Authors can insert own posts" ON posts
  FOR INSERT WITH CHECK (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Authors can update own posts" ON posts
  FOR UPDATE USING (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  )
  WITH CHECK (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Authors can delete own posts" ON posts
  FOR DELETE USING (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Admin can manage posts" ON posts
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Authors can update own profile" ON authors
  FOR UPDATE USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

CREATE POLICY "Admin can manage authors" ON authors
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can manage categories" ON categories
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Authors can insert tags" ON tags
  FOR INSERT WITH CHECK (public.is_author());

CREATE POLICY "Admin can manage tags" ON tags
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Authors can insert post categories" ON post_categories
  FOR INSERT WITH CHECK (
    public.is_author()
    AND EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_categories.post_id
        AND posts.author_id = adastro_private.current_author_id()
    )
  );

CREATE POLICY "Authors can delete post categories" ON post_categories
  FOR DELETE USING (
    public.is_author()
    AND EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_categories.post_id
        AND posts.author_id = adastro_private.current_author_id()
    )
  );

CREATE POLICY "Admin can manage post categories" ON post_categories
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Authors can insert post tags" ON post_tags
  FOR INSERT WITH CHECK (
    public.is_author()
    AND EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_tags.post_id
        AND posts.author_id = adastro_private.current_author_id()
    )
  );

CREATE POLICY "Authors can delete post tags" ON post_tags
  FOR DELETE USING (
    public.is_author()
    AND EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_tags.post_id
        AND posts.author_id = adastro_private.current_author_id()
    )
  );

CREATE POLICY "Admin can manage post tags" ON post_tags
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Authors can read own post versions" ON post_versions
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM posts
      WHERE posts.id = post_versions.post_id
        AND posts.author_id = adastro_private.current_author_id()
    )
  );

CREATE POLICY "Admin can delete post versions" ON post_versions
  FOR DELETE USING (public.is_admin());

CREATE POLICY "Authors can manage own media" ON media_assets
  FOR ALL USING (
    public.is_author()
    AND uploaded_by = adastro_private.current_author_id()
  )
  WITH CHECK (
    public.is_author()
    AND uploaded_by = adastro_private.current_author_id()
  );

CREATE POLICY "Admin can manage media" ON media_assets
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Admin-only tables
CREATE POLICY "Admin can manage site settings" ON site_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can read analytics events" ON analytics_events
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Service can insert analytics events" ON analytics_events
  FOR INSERT TO service_role
  WITH CHECK ((select auth.role()) = 'service_role');

CREATE POLICY "Admin can manage migration jobs" ON migration_jobs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can manage migration artifacts" ON migration_artifacts
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can manage scheduled posts" ON scheduled_posts
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can read system logs" ON system_logs
  FOR SELECT USING (public.is_admin());

CREATE POLICY "Service can insert system logs" ON system_logs
  FOR INSERT TO service_role
  WITH CHECK ((select auth.role()) = 'service_role');

-- Storage bucket defaults
INSERT INTO site_settings (key, value, category, description)
VALUES
  (
    'storage.buckets.media',
    to_jsonb('media-assets'::text),
    'system',
    'Supabase Storage bucket for public media uploads'
  ),
  (
    'storage.buckets.migrationUploads',
    to_jsonb('migration-uploads'::text),
    'system',
    'Supabase Storage bucket for migration upload staging files'
  ),
  (
    'analytics.retention',
    '{"retentionDays":180,"warnAtRowCount":250000,"archiveBeforePrune":true}'::jsonb,
    'general',
    'Hidden admin-managed configuration for analytics archive and prune rules.'
  )
ON CONFLICT (key) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, allowed_mime_types)
VALUES (
  adastro_private.media_storage_bucket(),
  adastro_private.media_storage_bucket(),
  true,
  ARRAY[
    'image/jpeg',
    'image/gif',
    'image/png',
    'image/webp',
    'image/avif',
    'image/svg+xml',
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, allowed_mime_types)
VALUES (
  adastro_private.migration_uploads_bucket(),
  adastro_private.migration_uploads_bucket(),
  false,
  ARRAY['text/xml', 'application/xml', 'application/octet-stream']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    allowed_mime_types = EXCLUDED.allowed_mime_types;
-- Migration: User Profiles
-- Created: 2025-02-06
-- Description: Store profile data for authenticated users

CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  bio TEXT,
  avatar_url TEXT,
  avatar_source TEXT CHECK (avatar_source IN ('custom', 'gravatar')) DEFAULT 'gravatar',
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_auth_user_id ON user_profiles(auth_user_id);

CREATE TRIGGER update_user_profiles_updated_at
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
-- Migration: Pages and Page Sections
-- Created: 2025-02-12
-- Description: Pages support with template sections

CREATE TABLE IF NOT EXISTS pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale ~ '^[a-z]{2}(-[a-z]{2})?$'),
  status TEXT CHECK (status IN ('draft', 'published', 'archived')) DEFAULT 'draft',
  template TEXT NOT NULL DEFAULT 'default',
  content_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_html TEXT,
  excerpt TEXT,
  author_id UUID REFERENCES authors(id) ON DELETE SET NULL,
  seo_metadata JSONB,
  published_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT pages_locale_slug_unique UNIQUE (locale, slug)
);

CREATE INDEX IF NOT EXISTS idx_pages_slug ON pages(slug);
CREATE INDEX IF NOT EXISTS idx_pages_locale ON pages(locale);
CREATE INDEX IF NOT EXISTS idx_pages_locale_slug ON pages(locale, slug);
CREATE INDEX IF NOT EXISTS idx_pages_status ON pages(status);

CREATE TABLE IF NOT EXISTS page_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id UUID REFERENCES pages(id) ON DELETE CASCADE NOT NULL,
  type TEXT NOT NULL,
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS page_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id UUID REFERENCES pages(id) ON DELETE CASCADE NOT NULL,
  version_number INTEGER NOT NULL CHECK (version_number > 0),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  created_by UUID REFERENCES authors(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT page_versions_page_version_unique UNIQUE (page_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_page_sections_page_id ON page_sections(page_id);
CREATE INDEX IF NOT EXISTS idx_page_sections_order ON page_sections(page_id, order_index);
CREATE INDEX IF NOT EXISTS idx_page_versions_page_id ON page_versions(page_id);
CREATE INDEX IF NOT EXISTS idx_page_versions_page_created_at ON page_versions(page_id, created_at DESC);

-- Allocate per-content version numbers under a transaction-scoped advisory
-- lock so concurrent saves cannot select the same next version number.
CREATE OR REPLACE FUNCTION public.create_post_version(
  target_post_id UUID,
  version_snapshot JSONB,
  actor_author_id UUID DEFAULT NULL
)
RETURNS public.post_versions
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  inserted_version public.post_versions;
BEGIN
  IF jsonb_typeof(version_snapshot) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Post version snapshot must be a JSON object.';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('post_versions:' || target_post_id::text, 0)
  );

  INSERT INTO public.post_versions (post_id, version_number, snapshot, created_by)
  SELECT target_post_id, COALESCE(MAX(version_number), 0) + 1, version_snapshot, actor_author_id
  FROM public.post_versions
  WHERE post_id = target_post_id
  RETURNING * INTO inserted_version;

  RETURN inserted_version;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_page_version(
  target_page_id UUID,
  version_snapshot JSONB,
  actor_author_id UUID DEFAULT NULL
)
RETURNS public.page_versions
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  inserted_version public.page_versions;
BEGIN
  IF jsonb_typeof(version_snapshot) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Page version snapshot must be a JSON object.';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('page_versions:' || target_page_id::text, 0)
  );

  INSERT INTO public.page_versions (page_id, version_number, snapshot, created_by)
  SELECT target_page_id, COALESCE(MAX(version_number), 0) + 1, version_snapshot, actor_author_id
  FROM public.page_versions
  WHERE page_id = target_page_id
  RETURNING * INTO inserted_version;

  RETURN inserted_version;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_post_version(UUID, JSONB, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_post_version(UUID, JSONB, UUID)
  TO service_role;

REVOKE EXECUTE ON FUNCTION public.create_page_version(UUID, JSONB, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_page_version(UUID, JSONB, UUID)
  TO service_role;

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

REVOKE ALL ON TABLE public.post_versions, public.page_versions
  FROM anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.post_versions, public.page_versions
  TO authenticated;
GRANT ALL ON TABLE public.post_versions, public.page_versions
  TO service_role;

CREATE TRIGGER update_pages_updated_at
  BEFORE UPDATE ON pages
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_page_sections_updated_at
  BEFORE UPDATE ON page_sections
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
-- Migration: Add audio asset support to posts
-- Created: 2025-02-10
-- Description: Adds audio_asset_id to posts for AI narration

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS audio_asset_id UUID REFERENCES media_assets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_posts_audio_asset_id ON posts(audio_asset_id);
-- Migration: Allow audio uploads in media-assets bucket
-- Created: 2025-02-10
-- Description: Adds common audio mime types for AI narration files

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/jpeg',
  'image/gif',
  'image/png',
  'image/webp',
  'image/avif',
  'image/svg+xml',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'application/pdf'
]
WHERE id = adastro_private.media_storage_bucket();
-- Migration: Security Hardening (v1.0.1)
-- Created: 2025-02-10
-- Description: Tighten RLS policy roles, storage access, and default privileges.

-- 1) Scope policies to explicit roles so anon doesn't evaluate author/admin checks
ALTER POLICY "Public can read published posts" ON public.posts TO anon, authenticated;
ALTER POLICY "Public can read categories" ON public.categories TO anon, authenticated;
ALTER POLICY "Public can read tags" ON public.tags TO anon, authenticated;
ALTER POLICY "Public can read author profiles" ON public.authors TO anon, authenticated;
ALTER POLICY "Public can read media assets" ON public.media_assets TO anon, authenticated;
ALTER POLICY "Public can read published post categories" ON public.post_categories TO anon, authenticated;
ALTER POLICY "Public can read published post tags" ON public.post_tags TO anon, authenticated;

ALTER POLICY "Authors can read own posts" ON public.posts TO authenticated;
ALTER POLICY "Authors can insert own posts" ON public.posts TO authenticated;
ALTER POLICY "Authors can update own posts" ON public.posts TO authenticated;
ALTER POLICY "Authors can delete own posts" ON public.posts TO authenticated;
ALTER POLICY "Admin can manage posts" ON public.posts TO authenticated;

ALTER POLICY "Authors can update own profile" ON public.authors TO authenticated;
ALTER POLICY "Admin can manage authors" ON public.authors TO authenticated;
ALTER POLICY "Admin can manage categories" ON public.categories TO authenticated;
ALTER POLICY "Authors can insert tags" ON public.tags TO authenticated;
ALTER POLICY "Admin can manage tags" ON public.tags TO authenticated;

ALTER POLICY "Authors can insert post categories" ON public.post_categories TO authenticated;
ALTER POLICY "Authors can delete post categories" ON public.post_categories TO authenticated;
ALTER POLICY "Admin can manage post categories" ON public.post_categories TO authenticated;
ALTER POLICY "Authors can insert post tags" ON public.post_tags TO authenticated;
ALTER POLICY "Authors can delete post tags" ON public.post_tags TO authenticated;
ALTER POLICY "Admin can manage post tags" ON public.post_tags TO authenticated;
ALTER POLICY "Authors can read own post versions" ON public.post_versions TO authenticated;
ALTER POLICY "Admin can delete post versions" ON public.post_versions TO authenticated;

ALTER POLICY "Authors can manage own media" ON public.media_assets TO authenticated;
ALTER POLICY "Admin can manage media" ON public.media_assets TO authenticated;

ALTER POLICY "Admin can manage site settings" ON public.site_settings TO authenticated;
ALTER POLICY "Admin can read analytics events" ON public.analytics_events TO authenticated;
ALTER POLICY "Service can insert analytics events" ON public.analytics_events TO service_role;
ALTER POLICY "Admin can manage migration jobs" ON public.migration_jobs TO authenticated;
ALTER POLICY "Admin can manage migration artifacts" ON public.migration_artifacts TO authenticated;
ALTER POLICY "Admin can manage scheduled posts" ON public.scheduled_posts TO authenticated;
ALTER POLICY "Admin can read system logs" ON public.system_logs TO authenticated;
ALTER POLICY "Service can insert system logs" ON public.system_logs TO service_role;

-- 2) Force RLS on public tables
ALTER TABLE public.authors FORCE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tags FORCE ROW LEVEL SECURITY;
ALTER TABLE public.posts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.post_categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.post_tags FORCE ROW LEVEL SECURITY;
ALTER TABLE public.post_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.migration_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.migration_artifacts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_posts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.system_logs FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'schema_migrations'
  ) THEN
    EXECUTE 'ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY';
    EXECUTE 'ALTER TABLE public.schema_migrations FORCE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "Service can manage schema migrations" ON public.schema_migrations';
    EXECUTE 'CREATE POLICY "Service can manage schema migrations" ON public.schema_migrations FOR ALL TO service_role USING ((select auth.role()) = ''service_role'') WITH CHECK ((select auth.role()) = ''service_role'')';
  END IF;
END;
$$;

-- 3) Tighten default privileges for future objects
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC;

DO $$
DECLARE
  target_role text;
BEGIN
  FOREACH target_role IN ARRAY ARRAY[current_user::text, 'postgres', 'supabase_admin'] LOOP
    BEGIN
      EXECUTE format(
        'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated, PUBLIC',
        target_role
      );
    EXCEPTION
      WHEN insufficient_privilege OR undefined_object THEN
        RAISE NOTICE 'Skipping default function privilege hardening for role %.', target_role;
    END;
  END LOOP;
END;
$$;

-- 4) Restrict helper function execution from PUBLIC
REVOKE EXECUTE ON FUNCTION public.current_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_author() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.current_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_author() TO authenticated, service_role;
-- Migration: Storage Security Policies (v1.0.2)
-- Created: 2025-02-10
-- Description: Apply RLS policies for Supabase storage.objects.
-- Note: storage.objects is owned by the storage admin role. Run this migration
-- with a postgres/superuser connection (e.g., Supabase SQL editor or CLI).

DROP POLICY IF EXISTS "Public read media-assets" ON storage.objects;
DROP POLICY IF EXISTS "Authors upload media-assets" ON storage.objects;
DROP POLICY IF EXISTS "Authors update own media-assets" ON storage.objects;
DROP POLICY IF EXISTS "Authors delete own media-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin manage all media-assets" ON storage.objects;
DROP POLICY IF EXISTS "Service role manage migration uploads" ON storage.objects;

CREATE POLICY "Public read media-assets" ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = adastro_private.media_storage_bucket());

CREATE POLICY "Authors upload media-assets" ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = adastro_private.media_storage_bucket()
    AND public.is_author()
    AND (storage.foldername(name))[1] = 'uploads'
  );

CREATE POLICY "Authors update own media-assets" ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = adastro_private.media_storage_bucket()
    AND owner = (SELECT auth.uid())
  )
  WITH CHECK (
    bucket_id = adastro_private.media_storage_bucket()
    AND owner = (SELECT auth.uid())
  );

CREATE POLICY "Authors delete own media-assets" ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = adastro_private.media_storage_bucket()
    AND owner = (SELECT auth.uid())
  );

CREATE POLICY "Admin manage all media-assets" ON storage.objects
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Service role manage migration uploads" ON storage.objects
  FOR ALL
  TO service_role
  USING (
    bucket_id = adastro_private.migration_uploads_bucket()
    AND (storage.foldername(name))[1] = 'wxr'
  )
  WITH CHECK (
    bucket_id = adastro_private.migration_uploads_bucket()
    AND (storage.foldername(name))[1] = 'wxr'
  );

-- RLS policies for pages, page sections, and user profiles
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pages FORCE ROW LEVEL SECURITY;
ALTER TABLE public.page_sections FORCE ROW LEVEL SECURITY;
ALTER TABLE public.page_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles FORCE ROW LEVEL SECURITY;

CREATE POLICY "Public can read published pages" ON public.pages
  FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

CREATE POLICY "Public can read published page sections" ON public.page_sections
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = page_sections.page_id
        AND pages.status = 'published'
    )
  );

CREATE POLICY "Authors can read own pages" ON public.pages
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Authors can insert own pages" ON public.pages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Authors can update own pages" ON public.pages
  FOR UPDATE
  TO authenticated
  USING (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  )
  WITH CHECK (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Authors can delete own pages" ON public.pages
  FOR DELETE
  TO authenticated
  USING (
    public.is_author()
    AND author_id = adastro_private.current_author_id()
  );

CREATE POLICY "Admin can manage pages" ON public.pages
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Authors can manage page sections" ON public.page_sections
  FOR ALL
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = page_sections.page_id
        AND pages.author_id = adastro_private.current_author_id()
    )
  )
  WITH CHECK (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = page_sections.page_id
        AND pages.author_id = adastro_private.current_author_id()
    )
  );

CREATE POLICY "Authors can read own page versions" ON public.page_versions
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.pages
      WHERE pages.id = page_versions.page_id
        AND pages.author_id = adastro_private.current_author_id()
    )
  );

CREATE POLICY "Admin can delete page versions" ON public.page_versions
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Users can read own profile" ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

CREATE POLICY "Users can insert own profile" ON public.user_profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth_user_id = auth.uid());

CREATE POLICY "Users can update own profile" ON public.user_profiles
  FOR UPDATE
  TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());

CREATE POLICY "Admin can read user profiles" ON public.user_profiles
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- Scheduled publishing queue + worker
CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'posts_scheduled_publish_at_check'
      AND conrelid = 'public.posts'::regclass
  ) THEN
    ALTER TABLE public.posts
      ADD CONSTRAINT posts_scheduled_publish_at_check
      CHECK (status <> 'scheduled' OR published_at IS NOT NULL);
  END IF;
END;
$$;

UPDATE public.scheduled_posts AS schedule
SET
  status = 'cancelled',
  error_message = 'Schedule no longer matches a scheduled post.'
WHERE schedule.status IN ('pending', 'processing')
  AND NOT EXISTS (
    SELECT 1
    FROM public.posts AS post
    WHERE post.id = schedule.post_id
      AND post.status = 'scheduled'
      AND post.published_at IS NOT NULL
  );

WITH ranked_active_schedules AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY post_id
      ORDER BY updated_at DESC, created_at DESC, id DESC
    ) AS schedule_rank
  FROM public.scheduled_posts
  WHERE status IN ('pending', 'processing')
)
UPDATE public.scheduled_posts AS schedule
SET
  status = 'cancelled',
  error_message = 'Superseded by a newer active schedule.'
FROM ranked_active_schedules AS ranked
WHERE schedule.id = ranked.id
  AND ranked.schedule_rank > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_scheduled_posts_one_active_per_post
  ON public.scheduled_posts(post_id)
  WHERE status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS idx_scheduled_posts_pending_due
  ON public.scheduled_posts(scheduled_for, id, post_id)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.sync_scheduled_post_queue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'scheduled' AND NEW.published_at IS NOT NULL THEN
    INSERT INTO public.scheduled_posts (
      post_id,
      scheduled_for,
      status,
      retry_count,
      error_message
    )
    VALUES (
      NEW.id,
      NEW.published_at,
      'pending',
      0,
      NULL
    )
    ON CONFLICT (post_id) WHERE status IN ('pending', 'processing')
    DO UPDATE SET
      scheduled_for = EXCLUDED.scheduled_for,
      status = 'pending',
      retry_count = 0,
      error_message = NULL;
  ELSIF TG_OP = 'UPDATE'
    AND OLD.status = 'scheduled'
    AND NEW.status <> 'scheduled'
  THEN
    UPDATE public.scheduled_posts
    SET
      status = CASE
        WHEN NEW.status = 'published' THEN 'published'
        ELSE 'cancelled'
      END,
      error_message = NULL
    WHERE post_id = NEW.id
      AND status IN ('pending', 'processing');
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_scheduled_post_queue()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS sync_scheduled_post_queue ON public.posts;
CREATE TRIGGER sync_scheduled_post_queue
  AFTER INSERT OR UPDATE OF status, published_at ON public.posts
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_scheduled_post_queue();

INSERT INTO public.scheduled_posts (
  post_id,
  scheduled_for,
  status,
  retry_count,
  error_message
)
SELECT
  post.id,
  post.published_at,
  'pending',
  0,
  NULL
FROM public.posts AS post
WHERE post.status = 'scheduled'
  AND post.published_at IS NOT NULL
ON CONFLICT (post_id) WHERE status IN ('pending', 'processing')
DO UPDATE SET
  scheduled_for = EXCLUDED.scheduled_for,
  status = 'pending',
  retry_count = 0,
  error_message = NULL;

CREATE OR REPLACE FUNCTION public.process_scheduled_posts(batch_size integer DEFAULT 100)
RETURNS TABLE (
  processed_schedule_id uuid,
  processed_post_id uuid,
  outcome text,
  processing_error text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  queue_item record;
  published_post public.posts%ROWTYPE;
  version_snapshot jsonb;
  failure_message text;
  retry_status text;
  safe_batch_size integer := LEAST(GREATEST(COALESCE(batch_size, 100), 1), 100);
BEGIN
  FOR queue_item IN
    SELECT
      schedule.id AS schedule_id,
      schedule.post_id
    FROM public.scheduled_posts AS schedule
    INNER JOIN public.posts AS post
      ON post.id = schedule.post_id
    WHERE schedule.status = 'pending'
      AND schedule.scheduled_for <= statement_timestamp()
      AND post.status = 'scheduled'
      AND post.published_at IS NOT NULL
      AND post.published_at <= statement_timestamp()
    ORDER BY schedule.scheduled_for ASC, schedule.id ASC
    -- Post updates acquire the post lock before the queue-sync trigger touches
    -- scheduled_posts. Match that order here to avoid editor/worker deadlocks.
    FOR UPDATE OF post SKIP LOCKED
    LIMIT safe_batch_size
  LOOP
    BEGIN
      UPDATE public.scheduled_posts
      SET
        status = 'processing',
        error_message = NULL
      WHERE id = queue_item.schedule_id;

      UPDATE public.posts AS post
      SET
        status = 'published',
        updated_at = statement_timestamp()
      WHERE post.id = queue_item.post_id
        AND post.status = 'scheduled'
        AND post.published_at IS NOT NULL
        AND post.published_at <= statement_timestamp()
      RETURNING post.* INTO published_post;

      IF NOT FOUND THEN
        UPDATE public.scheduled_posts
        SET
          status = 'cancelled',
          error_message = 'Post is no longer due for publication.'
        WHERE id = queue_item.schedule_id;

        processed_schedule_id := queue_item.schedule_id;
        processed_post_id := queue_item.post_id;
        outcome := 'cancelled';
        processing_error := NULL;
        RETURN NEXT;
        CONTINUE;
      END IF;

      SELECT jsonb_build_object(
        'schemaVersion', 1,
        'title', published_post.title,
        'slug', published_post.slug,
        'locale', published_post.locale,
        'content', published_post.content,
        'blocks', COALESCE(published_post.blocks, '[]'::jsonb),
        'excerpt', published_post.excerpt,
        'authorId', published_post.author_id,
        'status', published_post.status,
        'publishedAt', published_post.published_at,
        'categoryIds', COALESCE(
          (
            SELECT jsonb_agg(post_category.category_id ORDER BY post_category.category_id)
            FROM public.post_categories AS post_category
            WHERE post_category.post_id = published_post.id
          ),
          '[]'::jsonb
        ),
        'tagIds', COALESCE(
          (
            SELECT jsonb_agg(post_tag.tag_id ORDER BY post_tag.tag_id)
            FROM public.post_tags AS post_tag
            WHERE post_tag.post_id = published_post.id
          ),
          '[]'::jsonb
        ),
        'featuredImageId', published_post.featured_image_id,
        'audioAssetId', published_post.audio_asset_id,
        'seoMetadata', published_post.seo_metadata,
        'customFields', published_post.custom_fields
      )
      INTO version_snapshot;

      PERFORM public.create_post_version(
        published_post.id,
        version_snapshot,
        NULL
      );

      UPDATE public.scheduled_posts
      SET
        status = 'published',
        error_message = NULL
      WHERE id = queue_item.schedule_id;

      processed_schedule_id := queue_item.schedule_id;
      processed_post_id := queue_item.post_id;
      outcome := 'published';
      processing_error := NULL;
      RETURN NEXT;
    EXCEPTION
      WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS failure_message = MESSAGE_TEXT;

        UPDATE public.scheduled_posts
        SET
          retry_count = retry_count + 1,
          status = CASE
            WHEN retry_count + 1 >= 3 THEN 'failed'
            ELSE 'pending'
          END,
          error_message = LEFT(failure_message, 1000)
        WHERE id = queue_item.schedule_id
        RETURNING status INTO retry_status;

        processed_schedule_id := queue_item.schedule_id;
        processed_post_id := queue_item.post_id;
        outcome := COALESCE(retry_status, 'failed');
        processing_error := LEFT(failure_message, 1000);
        RETURN NEXT;
    END;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_scheduled_posts(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_scheduled_posts(integer)
  TO service_role;

DO $$
DECLARE
  existing_job_id bigint;
BEGIN
  FOR existing_job_id IN
    SELECT jobid
    FROM cron.job
    WHERE jobname = 'adastro-publish-scheduled-posts'
  LOOP
    PERFORM cron.unschedule(existing_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'adastro-publish-scheduled-posts',
    '* * * * *',
    'SELECT public.process_scheduled_posts(100);'
  );
END;
$$;

-- Editorial audit trail. Audit events are separate from operational system
-- logs and remain immutable except for explicit service-role retention pruning.
CREATE TABLE IF NOT EXISTS public.audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_label TEXT NOT NULL,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'author', 'reader', 'system')),
  action TEXT NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
  entity_type TEXT NOT NULL CHECK (char_length(entity_type) BETWEEN 1 AND 100),
  entity_id TEXT,
  entity_label TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(metadata) = 'object'),
  source TEXT NOT NULL DEFAULT 'admin'
    CHECK (source IN ('admin', 'api', 'mcp', 'system', 'migration')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_created_cursor
  ON public.audit_events(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_entity_cursor
  ON public.audit_events(entity_type, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_actor_cursor
  ON public.audit_events(actor_user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_action_cursor
  ON public.audit_events(action, created_at DESC, id DESC);

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin can read audit events" ON public.audit_events;
CREATE POLICY "Admin can read audit events" ON public.audit_events
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "Service can insert audit events" ON public.audit_events;
CREATE POLICY "Service can insert audit events" ON public.audit_events
  FOR INSERT
  TO service_role
  WITH CHECK (true);

REVOKE ALL ON TABLE public.audit_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.audit_events TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.audit_events TO service_role;

CREATE OR REPLACE FUNCTION public.guard_audit_events_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('adastro.audit_retention', true) = 'on'
  THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'audit events are immutable';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_audit_events_immutable()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS guard_audit_events_immutable ON public.audit_events;
CREATE TRIGGER guard_audit_events_immutable
  BEFORE UPDATE OR DELETE ON public.audit_events
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_audit_events_immutable();

CREATE OR REPLACE FUNCTION public.prune_audit_events(retention_days integer DEFAULT 365)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  safe_retention_days integer := LEAST(GREATEST(COALESCE(retention_days, 365), 30), 3650);
  deleted_count integer;
BEGIN
  PERFORM set_config('adastro.audit_retention', 'on', true);

  DELETE FROM public.audit_events
  WHERE created_at < statement_timestamp() - make_interval(days => safe_retention_days);

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.prune_audit_events(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_audit_events(integer)
  TO service_role;

CREATE OR REPLACE FUNCTION public.audit_scheduled_publication()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Admin/API mutations use the service-role PostgREST client and write their
  -- actor-aware event in the application route. The cron session has no JWT,
  -- so only automatic publication is recorded here.
  IF COALESCE(
    current_setting('request.jwt.claim.role', true),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  ) = 'service_role' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.audit_events (
    actor_user_id,
    actor_label,
    actor_role,
    action,
    entity_type,
    entity_id,
    entity_label,
    metadata,
    source
  )
  VALUES (
    NULL,
    'Scheduled publishing worker',
    'system',
    'post.publish',
    'post',
    NEW.id::text,
    NEW.title,
    jsonb_build_object(
      'previousStatus', OLD.status,
      'status', NEW.status,
      'scheduledFor', NEW.published_at
    ),
    'system'
  );

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.audit_scheduled_publication()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS audit_scheduled_publication ON public.posts;
CREATE TRIGGER audit_scheduled_publication
  AFTER UPDATE OF status ON public.posts
  FOR EACH ROW
  WHEN (OLD.status = 'scheduled' AND NEW.status = 'published')
  EXECUTE FUNCTION public.audit_scheduled_publication();

INSERT INTO public.site_settings (key, value, category, description)
VALUES (
  'audit.retentionDays',
  '365'::jsonb,
  'system',
  'Retention period for immutable editorial audit events before explicit pruning.'
)
ON CONFLICT (key) DO NOTHING;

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
