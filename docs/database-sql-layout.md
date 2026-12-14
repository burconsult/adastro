# Database SQL Layout

This document defines the canonical SQL files shipped with AdAstro and what each one is for.

## Canonical SQL Groups

### 1) Fresh-Install Core Schema (required)

Path:
- `infra/supabase/migrations/000_core.sql`

What it contains:
- Core CMS tables (`authors`, `posts`, `pages`, `page_sections`, `media_assets`, `site_settings`, taxonomy, migration jobs/artifacts, analytics, user profiles, etc.)
- Core functions and triggers, including author and storage policy helpers in `adastro_private`
- Core RLS policies

What it does **not** contain:
- Comments tables
- Newsletter tables
- AI usage tables

This is the baseline SQL the setup flow requires before wizard automation can proceed.

### 2) Core Upgrade Migrations (existing installs only)

Path:
- `infra/supabase/migrations/001_content_locales.sql`
- `infra/supabase/migrations/002_locale_nb_bootstrap.sql`
- `infra/supabase/migrations/003_nb_content_translation_hardening.sql`
- `infra/supabase/migrations/004_analytics_retention_hardening.sql`
- `infra/supabase/migrations/005_media_bucket_mime_types.sql`
- `infra/supabase/migrations/006_auth_hardening_azure_mfa.sql`
- `infra/supabase/migrations/007_function_acl_hardening.sql`
- `infra/supabase/migrations/008_content_versioning.sql`
- `infra/supabase/migrations/009_privileged_function_surface_hardening.sql`
- `infra/supabase/migrations/010_scheduled_publishing.sql`
- `infra/supabase/migrations/011_editorial_audit_trail.sql`
- `infra/supabase/migrations/012_atomic_page_saves.sql`
- `infra/supabase/migrations/013_scheduled_post_revisions.sql`
- `infra/supabase/migrations/014_retire_content_template.sql`
- `infra/supabase/migrations/015_private_policy_helpers.sql`

Migration notes:
- `001_content_locales.sql` upgrades pre-locale installs by adding `posts.locale`/`pages.locale` and locale-scoped uniqueness (`UNIQUE(locale, slug)`).
- The automatic setup and upgrade runner skips `002_locale_nb_bootstrap.sql` and `003_nb_content_translation_hardening.sql`. Both are optional content imports. Run them manually only when intentionally importing the Norwegian starter content. The first replaces the default locale, menus and footer text. The second replaces matching Norwegian sections.
- Public article URLs use `content.articleBasePath` and `content.articlePermalinkStyle`. Change these explicitly under Content settings. Settings resets preserve those URLs, the default locale and active locales. Setup reruns preserve omitted routing settings. A full database reset destroys stored settings. Fresh installs use `blog` and `segment`.
- Use `/blog` for a menu or button that should follow a customized archive path. Older Norwegian menus referencing a missing `articles` page resolve to the configured archive. A published page at that slug takes precedence when the archive lives elsewhere.
- `008_content_versioning.sql` adds private `post_versions` and `page_versions` tables for admin/author version history and restore workflows; inserts are restricted to the server-side allocator functions.
- `009_privileged_function_surface_hardening.sql` removes the generic privileged settings reader, narrows public storage helpers to fixed bucket-name keys, and revokes direct access to trigger functions.
- `010_scheduled_publishing.sql` synchronizes scheduled posts into a durable queue and installs an atomic, retrying one-minute worker through Supabase Cron.
- `011_editorial_audit_trail.sql` adds an immutable admin-readable audit ledger, explicit grants, cursor indexes, and a bounded service-role retention worker.
- `012_atomic_page_saves.sql` requires the version allocator from `008`. The service-only `save_page_with_sections` function locks the target, checks the expected author and timestamp when supplied, and writes the page, sections and snapshot in one transaction. Omitting sections retains them. An empty array clears them.
- `013_scheduled_post_revisions.sql` adds `scheduled_post_revisions` with service-only access and registers `adastro-publish-scheduled-revisions` every minute. It depends on versioning, Supabase Cron and the audit ledger from `008`, `010` and `011`.
- `014_retire_content_template.sql` replaces `content` in pages and version snapshots with `default` for body-only pages or `home`, `blog` or `landing` for section layouts based on the slug. It leaves all other templates and section rows alone and is safe to rerun.
- `015_private_policy_helpers.sql` moves three privileged helpers into `adastro_private`, preserves existing policy references and restricts the migration upload bucket lookup to the service role. Keep this schema out of the Data API's exposed schemas. See [helper grants](security.md#helper-functions).

### 3) Demo Data (optional)

Path:
- `infra/supabase/seed.sql`

Purpose:
- Demo pages, posts, media records, categories, tags, menus/settings content for out-of-box testing/demo installs
- Locale-aware baseline settings (`content.defaultLocale`, `content.locales`, site identity/taxonomy localization maps) for deterministic fresh installs

Notes:
- Use for demo, development or fresh installs. The seed fills missing settings and preserves existing URL and language choices. It replaces matching demo content, including sections on English system pages. Keep it out of production upgrades.
- Not required for production if you want an empty editorial start

## Bundled Feature SQL (applied on feature activation)

These are shipped in the repo but should remain inactive until the admin activates a feature.

### AI Feature

- `src/lib/features/ai/migrations/000_ai_usage.sql`

Creates:
- `public.ai_usage_events`

### Comments Feature

- `src/lib/features/comments/migrations/000_comments.sql`

Creates:
- `public.comments`

### Newsletter Feature

- `src/lib/features/newsletter/migrations/000_newsletter.sql`

Creates / updates:
- `public.newsletter_subscribers`
- `public.newsletter_campaigns`
- `public.newsletter_deliveries`
- double opt-in + consent fields/constraints

Runtime application path:
- Feature activation applies bundled feature migrations via `src/lib/features/migrations.ts`

## Support SQL Files (not primary install schema)

### `infra/supabase/functions.sql`

Purpose:
- Installs `exec_sql(text)` helper function used by migration scripts / feature activation helpers

Notes:
- Security-sensitive helper (service-role usage only)
- Setup/migrate scripts can install this when missing

### `infra/supabase/setup-admin-user.sql`

Purpose:
- Manual SQL editor helper to promote an existing Supabase Auth user to admin

Notes:
- Optional helper for manual recovery/bootstrap scenarios
- Wizard/admin bootstrap tooling can cover this in normal install flow

## Non-Canonical / Legacy / Generated SQL To Ignore

Do not use these for v1 installs:
- `external_docs/migrations/*` when present locally (ignored legacy/reference artifacts)
- any SQL under `.netlify/` or build output directories (generated copies)

## Recommended Install Order

Fresh install:

1. `000_core.sql`
2. Wizard automation (settings + buckets + admin bootstrap)
3. `seed.sql` (optional demo content + locale-aware baseline settings)
4. Feature activation later (applies feature SQL only when enabled)

Existing install upgrade:

1. Review pending core upgrades through `015` in numeric order. The Norwegian bootstrap migrations apply only to sites using that content path.
2. On a site current through `011`, run `012`, `013`, `014` and `015` in order before deploying the updated app. Sites current through `014` need only `015`. See [upgrade checks](../INSTALLATION.md#upgrading-an-existing-site).
3. Confirm the database jobs and a page save and restore. Skip the demo seed when retaining existing site content and settings.

## Safety / Idempotency Notes

- Once the private policy helpers are in place, the local setup runner skips migrations `005` through `009`. These older scripts reference or recreate helpers in `public`. Avoid replaying them manually after `015` or on the current baseline.
- Core SQL files are written to be additive/idempotent (`IF NOT EXISTS`, guarded policy/trigger creation where possible).
- Scheduled publishing uses Supabase Cron rather than hosting-provider cron so publication timing is consistent across Vercel and Netlify plans.
- Feature SQL is isolated so deactivated features do not require their tables.
- If setup re-entry is enabled, review `/setup` as an admin after applying SQL.
