# Changelog

All notable changes to AdAstro are documented in this file.

## Unreleased

## 1.7.0 "Meteora" - 2026-12-15

### Added
- An illustrated section library with Journal, Launch and Profile compositions. Each inserts editable sections in a single undo step.
- A Latest articles section with Magazine, Grid and List layouts. Pages can display up to six recent stories in the current language, with links that follow the configured archive and permalink settings.
- Copy and paste compatible styles between sections. Set horizontal and vertical hero focus directly on the image or with keyboard controls. MCP accepts the new section and focus fields.
- Light and dark mode and motion controls in both editor previews. Hero image focus can be reset to Auto, and the editor flags small media library images in cinematic layouts.
- A visual section editor with live desktop, tablet and phone previews, inline heading edits, drag and keyboard reordering, undo, redo and design controls shared with MCP.
- Cinematic, split and centered hero layouts with image focus and optional CSS motion. Orbit pauses when out of view, respects reduced motion and includes a reader control.
- Private previews for unsaved pages and posts at desktop, tablet and phone widths.
- Browser draft recovery, unsaved change warnings and visible save status for both editors.
- Media library selection for hero images, images, videos and posters. Page sections support duplication and undoing the last removal.
- Scheduled updates for published posts. Editors can load, replace or cancel one pending update while readers see the current version.

### Changed
- Upgraded Vitest and the Astro React integration. Full local verification and deployment CI now check TypeScript before running the tests.
- All ten themes now control display typography, hero accents, geometry and motion on the public site and in previews. Editorial increases the heading scale within the selected theme. Theme font packs load subsets by character range.
- Updated the default space illustration with responsive AVIF sources and a WebP fallback. Bounded wide hero and article cover crops reduce stretching.
- Redesigned article listings, article pages, feature grids and calls to action. The homepage keeps its original illustration and defaults to a cinematic hero.
- Inline footer icons and the feature grid's heading weight avoid three extra font downloads on the Loan Box homepage.
- Updated Astro, hosting adapters, React, Supabase, the MCP SDK and supporting packages. The Node.js 22 minimum is now 22.23.4.
- The editor and MCP now use `default`, `home`, `blog` and `landing`. Migration `014` converts pages and saved versions using the retired `content` template.
- Admin and MCP page saves now commit the page, ordered sections and version history together. Reordering keeps section IDs stable. A stale edit or restore can be rejected before overwriting newer work.
- MCP lists, lookups and creates support locales. Slug lookups and new content use the site default when the locale is omitted. Updates can check the target language and the last saved timestamp.
- Public archives and search paginate in the database using the configured page size. The sitemap reads published content in batches for each locale.
- The setup wizard checks the editorial tables and functions before it runs automation or marks setup complete.
- Admin pages use the role in Supabase app metadata. Authors must have a linked author profile to open the workspace.

### Fixed
- The setup wizard can display missing environment variables before the site has a database connection.
- Fixed AI narration attachment reporting, JSON and audio requests, and validation of image settings across admin and MCP.
- Fixed migration job creation, WordPress import error handling, delete counts and tag statistics on sites with more than one page of results.
- Signed-out sessions now return an anonymous user state. Other authentication errors still propagate.
- Theme previews survive loading. Clearing a preview restores the previous reader mode. Following the system setting no longer saves a permanent light or dark choice.
- Corrected low-contrast theme links and buttons. Removed forced motion on error pages.
- Fixed a development-only fallback to the 404 page when loading the HTML sanitizer on localized routes.
- Content settings resets and setup reruns preserve article routing. Upgrades skip optional content imports. Older articles links, localized menus and archive pagination follow the configured path.
- The menu picker loads published page titles in batches and previews the configured archive URL. Dashboard counts use database totals. The demo seed preserves existing settings, including active languages.
- Fixed localized category pages that failed while loading published posts.
- Future-dated MCP posts wait for publication. Post edits validate locale and slug, and repeated taxonomy selections no longer produce duplicate links.
- Scheduling an update keeps the post live. The worker pauses stale or unauthorized revisions, preserves the original publication date and records each successful update in the version history and audit log.
- Scheduling uses local time. SEO previews use the actual slug, locale and article settings. Existing slugs stay stable when the title changes.
- Navigation fetches only linked page titles. Hero and image sections use responsive image sources when supported.
- Page tools now describe the supported section fields, reject unrecognized section types and select a visible layout when sections arrive without a template.
- Partial page updates preserve omitted sections and metadata. Clearing the last EditorJS block removes stale HTML while legacy HTML-only pages retain their body.
- Partial MCP post updates preserve omitted EditorJS blocks, excerpt, SEO metadata and media links.

### Security
- The author and storage policy helpers now run in `adastro_private`, outside the public Data API. Only the service role can call the migration upload bucket helper.

### Migration Notes
- Existing sites current through 1.6 must apply `012_atomic_page_saves.sql`, `013_scheduled_post_revisions.sql`, `014_retire_content_template.sql` and `015_private_policy_helpers.sql` from `infra/supabase/migrations/` in order before deployment. Sites already through `014` need only `015`.
- Fresh sites use the updated `infra/supabase/migrations/000_core.sql`. See [upgrade checks](INSTALLATION.md#upgrading-an-existing-site).

## 1.6.0 "Multiverse" - 2026-08-04

### Added
- Added server-backed version history for posts and pages, including admin editor restore controls and schema-versioned snapshots for page-builder sections, taxonomy links, SEO metadata, and publish state.
- Added service-role-only version allocator functions with per-content transaction locks so concurrent saves cannot receive the same version number.
- Added reliable scheduled publishing through a durable queue and one-minute Supabase Cron reconciliation.
- Added an immutable editorial audit trail with an admin Activity view, filtered JSON/CSV exports, and bounded retention pruning.

### Changed
- Scheduled publication now claims due posts with row locks, records the published state in version history, retries isolated failures up to three times, and safely tolerates missed or overlapping scheduler runs.
- Upgraded the production runtime to Astro 7 with the matching Vercel, Netlify, and React adapters; the minimum supported runtime is now Node.js 22.12.
- Isolated Vercel and Netlify builds by cleaning provider-generated output before bundling, preventing one adapter from recursively packaging the other adapter's stale function artifacts.
- Consolidated the documentation index, replaced stale library and release notes with current source-oriented guidance, and removed redundant tracked inventories already preserved by Git history.

### Fixed
- Fixed admin media deletion by loading Storage paths through the server-only privileged client, preventing public RLS from blocking cleanup before optimized and original objects are removed.

### Migration Notes
- Existing installs should apply `infra/supabase/migrations/008_content_versioning.sql` to create the private `post_versions` and `page_versions` history tables. Authenticated authors can read owned history, admins can perform retention cleanup, and version creation remains server-only.
- Existing installs should then apply `infra/supabase/migrations/009_privileged_function_surface_hardening.sql` to remove the arbitrary privileged settings reader and tighten helper/trigger function execution.
- Apply `infra/supabase/migrations/010_scheduled_publishing.sql` to enable the queue worker and the `adastro-publish-scheduled-posts` Supabase Cron job. No hosting-provider cron or additional environment variable is required.
- Apply `infra/supabase/migrations/011_editorial_audit_trail.sql` to add the append-only audit ledger, explicit Data API grants, service-only writes, and retention worker.

### Security
- Removed public access to the generic `get_site_setting_text` privileged helper, which could read caller-selected settings including server-only values.
- Replaced it in storage policies with fixed-key bucket helpers, changed JWT-only role checks to invoker rights, and revoked direct RPC execution from trigger functions.
- Audit events exclude content bodies and sensitive values, are globally readable only by admins, and cannot be updated or directly deleted.
- Updated Astro, Sharp, Nodemailer, the MCP SDK, and vulnerable transitive archive/parser dependencies; the production dependency audit reports zero known vulnerabilities.
- Refreshed the release lockfile for patched `brace-expansion`, `fast-uri`, `hono`, `ip-address`, and `undici` transitive dependencies identified during the final release audit.

## 1.5.0 "Sunshine" - 2026-06-16

### Added
- Added AI draft assist in the post editor for title, excerpt, slug, category, tag, and SEO suggestions with explicit apply actions.
- Added AI editorial QA in the post editor with warning-only heuristics plus AI review notes.
- Added manual AI alt-text generation for uploaded images in the media library using a dedicated media-analysis provider/model path.

### Changed
- Upgraded the Astro/Vercel/Netlify runtime stack and related client/editor dependencies for Node 22, including patched transitive build overrides for current audit advisories.
- Enabled Vercel image optimization for Supabase Storage media, including remote Supabase image patterns and Vercel-supported width normalization for article header images.
- Bypassed locale redirects for Astro and Vercel image optimizer requests so `/_image` and `/_vercel/image` URLs continue to resolve on localized deployments.
- Improved AI-generated image uploads so alt text is inferred from the prompt instead of a generic placeholder.
- Added locale-aware narration intro/outro templates for AI audio generation and applied the same behavior to MCP audio generation.
- Refreshed the public audio player with custom seek controls and playback-speed selection for narrated posts.
- Expanded AI Suite settings with media-analysis provider/model selection and locale-keyed narration template fields.
- Reworked AI usage reporting so the admin panel now shows provider/model/operation breakdowns plus best-effort cost estimates with exact, estimated, range-based, and unpriced coverage buckets.
- Captured SEO token usage alongside existing draft/review/alt usage so text-cost reporting has better coverage.
- Hardened app-side IP extraction so request throttles trust only platform-pinned headers on Vercel/Netlify by default and require an explicit `TRUSTED_PROXY_IP_HEADERS` allowlist for custom proxy chains.
- Re-applied sensitive Supabase helper-function grants explicitly and added function-default ACL hardening so `public.exec_sql(text)` remains service-role-only on new and upgraded installs.
- Hardened setup and hosted auth flows so mutating `/api/setup/*` actions now require an authenticated admin even before setup completion, `/auth` + `/api/auth` stay reachable for bootstrap sign-in, and auth-sensitive redirects fail closed unless `SITE_URL` (or a trusted local-dev origin) is available.
- Added DNS-aware outbound URL validation for author link previews and WordPress media imports to block loopback, RFC1918, metadata, and other non-public targets.

### Security
- Added `infra/supabase/migrations/007_function_acl_hardening.sql` to correct helper-function privileges on existing installs and reduce the risk of `anon`/`authenticated` regaining execute access through permissive default ACLs.

### Migration Notes
- Existing installs should apply `infra/supabase/migrations/007_function_acl_hardening.sql`.
- Hosted Vercel installs should redeploy after upgrading so the adapter image service and Supabase Storage remote image patterns are active.
- Fresh installs should use the updated setup flow to create/repair Supabase Storage buckets and policies before publishing media-heavy articles.

## 1.4.0 "Stingray" - 2026-03-31

### Added
- Added Microsoft login through the Supabase `azure` provider, using the same app-level activation model as GitHub and Google.
- Added optional TOTP/authenticator-app MFA management in `/profile`, including enroll, verify, view, and remove flows.
- Added release tests covering Azure OAuth entrypoints, MFA session/cookie handling, setup gate protection, and auth hardening SQL.

### Changed
- Hardened setup access so `/setup` and `/api/setup/*` stay open only before install completion and require an authenticated admin afterward.
- Hardened profile sync so only `author`/`admin` users can mirror profile edits into author metadata.
- Improved auth throttling with layered IP + account/factor in-process limits and standard rate-limit headers on selected auth endpoints.
- Updated release documentation for Azure provider setup, optional MFA, RLS/auth behavior, and abuse-protection expectations.

### Security
- Changed the database role fallback so authenticated users without explicit role metadata stay `reader`, not `author`.
- Stopped automatic author provisioning/linking on `auth.users` creation; author records are now created or linked explicitly through admin/bootstrap flows.
- Enforced `aal2` only on sensitive account actions when `auth.mfa.enabled=true` and a verified factor exists.
- Documented Microsoft Entra unverified-email risk and the recommended `xms_edov` claim configuration for Azure logins.

### Migration Notes
- Existing installs should apply `infra/supabase/migrations/006_auth_hardening_azure_mfa.sql`.
- Fresh installs should use the updated `infra/supabase/migrations/000_core.sql` baseline.
- Azure tenant mode, provider credentials, redirect URLs, auth rate limits, CAPTCHA/Turnstile, and Supabase MFA enablement still require dashboard configuration.

## 1.3.0 "Schneller" - 2026-03-24

### Added
- Added the `Loan Box` bundled theme based on the supplied design system, with locally hosted fonts and full semantic-token coverage.

### Changed
- Reset the theme contract around stricter semantic tokens for light and dark mode, with public and admin surfaces aligned on the same token model.
- Replaced runtime Google Fonts loading with self-hosted local font assets so theme typography remains customizable without third-party font requests.
- Fixed article card title contrast and removed unintended underline/link-color leakage from article boxes across themes.
- Hardened public navigation and menu states so links, buttons, and theme toggles use foreground/surface semantics instead of theme-link color leakage.
- Trimmed public-page JavaScript by replacing the pageview tracker React island with an inline idle script and mounting the public toast host only on auth pages that use it.

### Performance
- Reduced non-critical public hydration work on article and index pages.
- Removed remote font requests from the public runtime.
- Kept public PSI/Lighthouse work focused on non-regressive changes to performance and accessibility.

### Known Limitations (1.3.0)
- Hosted PSI/Lighthouse score deltas still need to be recorded per deployment environment before a formal release tag.
- Admin surfaces remain English-only by design; multilingual support still targets public surfaces.

## 1.2.0 "Solidbeam" - 2026-03-23

### Changed
- Hardened public request handling and cache behavior for hosted deployments, including explicit public HTML cache variation handling.
- Improved Vercel-facing performance and canonical-site behavior for public article, search, and page routes.
- Tightened auth/access-policy handling, callback flows, and runtime config caching around hosted production paths.
- Strengthened first-party analytics, robots handling, and release metadata for the hosted release cut.

### Performance
- Added cache-policy infrastructure for public responses and aligned middleware behavior to avoid incorrect shared HTML reuse.
- Focused the release on hosted hardening and infra performance improvements for the public site.

### Security
- Hardened fail-closed auth and access-path handling during the 1.2.0 release run.

## 1.1.0 - 2026-03-19

### Added
- Public multilingual routing is now release-ready with locale-prefixed URLs (`/{locale}/...`) and locale-scoped post/page variants.
- Locale operations control plane at `/admin/locales` for activating locales, checking pack health, and managing locale-scoped site identity overrides.
- Translation catalogs now ship for `en`, `nb`, `es`, and `zh`, including metadata versioning (`_meta.catalogVersion: 1.1.0`).

### Changed
- Core content model is locale-aware (`posts.locale`, `pages.locale`, `UNIQUE(locale, slug)`), including upgrade migrations for existing installs.
- Setup flow and system page provisioning now bootstrap default and active locales deterministically for fresh installs.
- SEO outputs now include locale-aware canonical/hreflang/OG metadata plus locale-aware sitemap and RSS behavior.
- Post/page editors can create localized variants from existing content to preserve cross-locale linkage and metadata.

### Security
- Refreshed dependency tree with `npm audit fix`; high-severity npm advisories resolved at release cut time.
- Locale/runtime fallback behavior remains fail-closed to English when locale packs are missing or incomplete.

### Migration Notes
- Existing deployments upgrading from `1.0.0` should apply:
  - `infra/supabase/migrations/001_content_locales.sql`
  - `infra/supabase/migrations/002_locale_nb_bootstrap.sql` (for Norwegian bootstrap path)
- After migration, confirm `content.defaultLocale` and `content.locales` in `/admin/locales`.

### Known Limitations (1.1.0)
- Admin surfaces remain English-only by design; multilingual support targets public surfaces.
- Hosted smoke/performance validation should still be re-run on your own Vercel/Netlify deployment before production cutover.

## 1.0.0 - 2026-02-18

### Added
- Setup wizard flow for hosted installs with provider-aware guidance and setup gating.
- Modular feature lifecycle for bundled features (`ai`, `comments`, `newsletter`) with install/activate/deactivate/uninstall controls.
- Dedicated feature admin pages under Features submenu when features are active.
- Local verification pipeline (`verify:quick`, `verify:full`, feature lifecycle/content/theme/admin checks).

### Changed
- Consolidated environment model to `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY`.
- Setup and core SQL flows now align with non-destructive installs and fresh project onboarding.
- Theming system token coverage expanded for consistent shape/color semantics across bundled themes.
- Default system pages/content aligned for cleaner out-of-box navigation and editing.
- WordPress migration redirect mapping now respects configured article routing (`content.articleBasePath`, `content.articlePermalinkStyle`).
- WordPress migration robustness improved for author slug collisions and media MIME normalization.

### Security
- Admin and privileged setup operations fail closed when secret key/admin context is unavailable.
- Feature state gating enforced across API/UI surfaces to prevent inactive feature leakage.
- CSP and setup gate behavior validated in regression suites.

### Known Limitations (1.0.0)
- WordPress migration currently imports posts/authors/taxonomies/media; `post_type=page` content is not auto-imported.
- Supabase Auth URL + SMTP sender/provider setup still requires manual dashboard steps.
- Netlify support is available, but final parity validation should be performed per deployment.
