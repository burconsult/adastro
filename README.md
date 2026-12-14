# AdAstro - The Lightspeed CMS

AdAstro pairs Astro + React with Supabase Auth, Postgres, and Storage to deliver a forkable publishing stack. It ships with a WordPress migration pipeline, a lightweight admin workspace, and fast, SEO-ready public pages.

## Highlights
- **WordPress migration pipeline** – WXR ingest with progress streaming, trial imports, and rollback via `migration_artifacts`.
- **Supabase Auth roles** – app metadata roles (`admin`/`author`/`reader`) with fail-closed reader fallback and explicit author provisioning.
- **Social login + step-up auth** – GitHub, Google, and Microsoft login via Supabase plus optional TOTP MFA for sensitive account actions.
- **Admin workspace** – React components power Astro SSR routes under `src/pages/admin/*`.
- **Page editing** – use EditorJS for classic pages or combine eight section types on home, landing and blog pages. Saving or restoring a page records the page, its sections and a history entry together.
- **Public archives** – article lists, author pages, categories, tags and search use the configured page size. Published articles appear newest first within each language.
- **Media pipeline** – upload + CDN-aware delivery with manual AI alt-text generation for uploaded images and prompt-derived alt text for AI-generated images.
- **AI editorial assist** – post editor draft suggestions, warning-only editorial QA, AI SEO, featured images, and locale-aware narration.
- **SEO + performance** – JSON‑LD, OG metadata, fast SSR, and PageSpeed-friendly defaults.
- **Locale-first routing** – locale-prefixed public URLs (`/{locale}/...`) with locale-scoped post/page slugs.
- **Bundled modular features** – AI, comments, and newsletter ship in the repo but stay disabled until enabled.

## Editing and publishing

- Use **Preview draft** to see unsaved posts and pages with the active theme at desktop, tablet and phone widths. Preview uses the public rendering components. Comments, scripts, forms and embeds stay inactive. Only a signed-in editor can request a preview.
- Both editors keep a recovery copy in this browser after a short pause. A prompt offers recovery or discard when you reopen the editor. The copy belongs to the current account, item and language. Use **Save Draft** to keep work on the server or switch devices. On shared computers, save or discard local work before signing out.
- Open **Visual editor** on a section page, or choose **Use sections** on a classic page to switch to Landing. Classic blocks stay saved. Switch the template back to Default to show them again.
- Open **Add section** to see the layouts. Under **Compositions**, choose **Journal**, **Launch** or **Profile**. Each inserts a set of editable sections after the selection. One undo removes the set.
- Use **Latest articles** to show one to six published stories in the page language. Choose **Magazine**, **Grid** or **List**, with optional images and excerpts. A page with no matching stories hides the feed from visitors. The article archive already lists your stories.
- Select a section in the preview or sidebar. Double-click a heading to edit it in place, or use **Content** for text, links and media. Choose an image, video or poster from the library or enter a URL. Drag sections or use the arrows to reorder them. Undo and redo are available during the editing session until you save.
- In **Design**, adjust spacing, alignment, heading scale, backgrounds and grid layouts. Both **Theme** and **Editorial** use the current theme’s heading font. Editorial makes headings larger. Preview light or dark mode and pause Orbit without changing the saved page or the workspace.
- Use **Copy style** and **Paste style** in the Design panel to reuse the appearance of another section. Layout options transfer between compatible sections. Text, media, image focus and article counts stay with the destination.
- The first homepage hero defaults to Cinematic with Orbit motion. **Auto** keeps the bundled planet in frame and centers other images. Click or drag on the image, or use the X and Y sliders to set a focus point. Replacing the image restores automatic focus. For a full-width hero, start with at least 1600 × 800 pixels. For smaller images, try Split. Visitors can pause motion, and reduced-motion preferences disable it automatically.
- Use **Themes** to preview a preset locally before activating it. **Clear preview** goes back to the site theme and your previous display preference. See the [theme package guide](docs/architecture/theme-packages.md) for the typography and motion settings.
- Returning to **Page** keeps unsaved edits in the form. **Update live page** publishes changes to a published page. The [MCP guide](docs/mcp-server.md) lists the same design fields for automated edits.
- Set the public archive prefix in **Settings → Content Settings → Articles Base Path**. The internal `blog` page can serve a public address such as `/articles`. Resetting content settings keeps your archive prefix and permalink style.
- To update a published article later, edit it and choose **Schedule Update**. Times use your browser’s local time zone. The current version stays online with its original publication date and URL. Each post can have one pending update. Use **Load scheduled update** to edit or reschedule it, or **Cancel scheduled update** to discard it.
- If someone changes the live post or the scheduling account loses publishing access, the update pauses for review. Reload the post, check the queued copy against the latest version, and reschedule. Check media and taxonomy links if any were deleted. Make author, slug and language changes separately.

## Deploy

[![Deploy to Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/burconsult/adastro)
[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/burconsult/adastro)
[![Create Supabase Project](https://img.shields.io/badge/Supabase-Create%20Project-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/dashboard/new/project)

For Netlify or other providers, the app can build against either hosted adapter:
- `@astrojs/netlify` is already included in dependencies.
- Auto-detection uses `netlify` on Netlify and `vercel` on Vercel.
- Optionally set `ASTRO_ADAPTER=netlify` to force Netlify mode explicitly.
- `netlify.toml` mirrors the static header policy that `vercel.json` already defines for Vercel.
- Netlify-specific tuning keeps shared HTML on Durable Cache, allowlists Supabase-hosted remote images for `/.netlify/images`, and skips preview builds for docs/tests/local-only changes.

**Upgrading from 1.6?** Apply [migrations 012 through 015](INSTALLATION.md#upgrading-an-existing-site) in order before deploying. Sites already through 014 need only 015. A fresh installation uses the consolidated core schema.

## Setup Wizard
- Open `/setup` to run the in-app **AdAstro - The Lightspeed CMS** setup wizard.
- Follow the canonical setup document: `INSTALLATION.md`.
- Environment variable reference lives in `docs/environment-variables.md`.
- SQL layout reference (core/demo/feature separation) lives in `docs/database-sql-layout.md`.
- It runs non-destructive readiness checks (env vars, schema, storage, admin bootstrap) and shows provider-specific deployment steps.
- It includes one-click Supabase automation for default settings, bucket provisioning, and admin bootstrap by email.
- Supabase/Vercel operations that cannot be automated are listed as explicit manual tasks in the wizard.
- It includes a content URL model step (`content.articleBasePath`, `content.articlePermalinkStyle`) for slug/permalink compatibility.
- After setup is complete, `/setup` and `/api/setup/*` are locked down for admins only.

## Architecture Snapshot
- **Frontend** – Astro with server output + React islands; admin routes live under `src/pages/admin/*`.
- **Backend** – Supabase (Postgres + Storage + Auth) accessed through repositories and services in `src/lib`.
- **Migration** – `WordPressMigrationService` streams progress + artifacts for undo.
- **Publishing** – scheduled posts use a durable Supabase queue with atomic one-minute reconciliation.
- **Accountability** – immutable editorial activity history records content, settings, and user-management changes with admin-only exports.
- **Infra** – `infra/supabase/scripts/migrate.js` installs the consolidated core schema.
- **Architecture map** – start from `docs/architecture/system-map.md` and `docs/architecture/README.md`.

## Prerequisites
- Node.js 22.23.4 or newer within the 22.x release line
- A Supabase project with Postgres + Storage enabled
- A deploy target (Vercel or Netlify) for hosted installs

## Environment Variables
Required for hosted deploys:
```bash
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SECRET_KEY=...
SITE_URL=https://your-domain.com
```

Use `docs/environment-variables.md` for:
- local-only `.env` usage
- feature-specific keys (AI/newsletter)
- CDN overrides
- adapter/storage override vars
- optional MCP server token (`MCP_SERVER_TOKEN`)

Notes:
- `SITE_URL` is strongly recommended for canonical URLs and auth redirects.
- Any env var change on Vercel/Netlify requires a redeploy.

## Getting Started
1. Install dependencies: `npm install`
2. Configure required env vars (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`) in your host, then redeploy.
3. Start the dev server: `npm run dev` (defaults to http://localhost:4321)
4. Open `/setup`:
   - Step 1: Environment + Docs (verify env vars and provider instructions).
   - Step 2: Supabase Database (run Core Schema SQL in Supabase SQL Editor).
   - Step 3: Auth + Email Sender (run automated setup, then configure Auth URLs, OAuth providers, MFA, rate limits, and SMTP).
   - Step 4: Content URLs (set article base path and permalink style).
   - Step 5: Verification (resolve blockers and mark setup complete).
5. Log in at `/auth/login` and continue in `/admin`.

For local CLI-first setup, use `npm run db:setup`. Use `npm run db:seed` only for demo data. It replaces matching demo pages and their sections on repeat runs.

### Content URL Model
Choose the article base path and permalink style in setup:
- `content.articleBasePath`: `blog`, `posts`, `articles`, etc.
- `content.articlePermalinkStyle`: `segment` or `wordpress`

This helps preserve imported URL structures while keeping article slugs unchanged.

Locale settings:
- `content.defaultLocale`: default locale used for redirects/fallback.
- `content.locales`: enabled locale codes used for public route prefixes.
- Recommended for Norwegian Bokmal: use `nb` in URLs (`/nb/...`).
- Shipped locale packs include `en`, `nb`, `es`, and `zh`; only locales listed in `content.locales` are active.
- Public locale activation is managed in `/admin/locales` and the setup wizard; admin pages remain English-only.
- Fresh installs should set the default locale and active locales during `/setup` before entering content so localized system pages are provisioned deterministically.
- Add a new locale by adding `src/lib/i18n/messages/<locale>.json` and optional feature files under `src/lib/features/*/messages/<locale>.json`, then activate it in `/admin/locales`.
- Every locale JSON must include `_meta.locale`, `_meta.catalogVersion`, `_meta.schemaVersion`, and `_meta.fallbackLocale`. Missing feature packs fall back to English by design.
- Navigation links support optional per-locale overrides via `labelByLocale` and `hrefByLocale` for translated labels and locale-specific slugs.
- Optional localized site identity uses `site.titleByLocale`, `site.descriptionByLocale`, and `site.taglineByLocale`.
- Optional localized taxonomy labels use `content.categoryLabelsByLocale`, `content.categoryDescriptionsByLocale`, and `content.tagLabelsByLocale`.
- Post and page editors can seed localized drafts from existing variants so alternate locale metadata starts linked correctly.

### Additional Scripts
| Command | Description |
| --- | --- |
| `npm run build` | Build production assets and server output |
| `npm run build:netlify` | Build production assets using the Netlify adapter |
| `npm run preview` | Run the production build locally |
| `npm run db:reset` | Drop + recreate schema (dev only) |
| `npm run db:full` | Convenience wrapper for setup + seed |
| `npm run local:dev` | Start app with local Supabase env auto-wired |
| `npm run local:db:core` | Local Supabase reset + core schema apply |
| `npm run local:db:full` | Local Supabase reset + schema + seed |
| `npm run verify:netlify` | Run tests and a Netlify-targeted production build |
| `npm run smoke:hosted` | Run lightweight hosted smoke checks against `BASE_URL` |
| `npm run typecheck` | Check application and test TypeScript without emitting files |
| `npm run verify:quick` | Fast local validation (core DB + targeted tests) |
| `npm run verify:full` | Local reset, seed, database rollback checks, typecheck, full tests and build |

### Netlify CLI Workflow
Use a linked Netlify repo for low-cost preview validation:

1. `npx netlify status`
2. `npx netlify link --id <site-id>` if the local repo is not linked yet
3. `npx netlify build`
4. `npx netlify deploy --build`
5. `BASE_URL=<deploy-url> npm run smoke:hosted`

Keep a separate Supabase project for Netlify and other non-production deployments so preview/test hosts never share the `www.adastro.no` production database, auth users, or storage with Vercel production.

### Local Autonomous Testing
Use this path for fast, repeatable AI-assisted validation with one project `.env`:

1. Start Docker Desktop.
2. Run `npm run verify:quick` for a fast safety pass.
3. Run `npm run verify:full` before shipping significant changes.

Notes:
- Local scripts auto-start Supabase using `infra/supabase/config.toml`.
- Local scripts auto-wire app env (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SITE_URL`) from `supabase status -o env`.
- Use `npm run local:doctor` to catch port conflicts, config drift, and missing local DB bootstrap before starting work.
- Use `npm run local:env` to print exportable local app env values for ad-hoc commands.
- Override `LOCAL_APP_HOST` / `LOCAL_APP_PORT` when you need AdAstro’s local app server on a different host/port; `SITE_URL` follows automatically unless `LOCAL_SITE_URL` is set.
- `local:db:*` commands pre-install `exec_sql` in local Postgres so migration scripts stay consistent with hosted workflows.

## Testing & Quality
- `npm run test` (watch) / `npm run test:run` (CI) execute Vitest and the React component suites.
- `npm run test:ui` starts the Vitest UI dashboard.
- Before tagging, run `npm run typecheck` and complete the [release gates](docs/release-gates.md) for the current candidate.

## Maintenance Model
AdAstro is currently maintained by a single developer. The codebase has automated checks and hardening, but it is not positioned as an enterprise-certified platform. Treat releases as best-effort open-source software and validate in staging before production rollouts.

## Remote MCP (Optional)
AdAstro includes a built-in **remote MCP server** at `/mcp` for AI tools that support MCP over HTTP.

- Enable it by setting `MCP_SERVER_TOKEN` and redeploying.
- The token grants publishing and settings access. Share it only with trusted server-side clients.
- Use `adastro_status` to check languages. Pass the locale when reading a translation and the last `updatedAt` as `expectedUpdatedAt` when updating a page or post.
- The page tools describe supported section fields. Creating a page with sections and no template selects the landing layout.
- Active modular features can register additional MCP tools (for example AI post image/audio generation and comments moderation).
- Inactive features do not expose MCP tools.
- It does not expose arbitrary SQL.

See `docs/mcp-server.md` for the endpoint details, auth, tool list, and security notes.

## WordPress Migration Workflow
1. Export “All content” from WordPress (`Tools → Export`).
2. Upload the WXR file at `/admin/migration` (large files use a signed storage upload automatically).
3. Optional: enable **Trial import** to cap the first 10 posts.
4. Watch progress stream events (status text + determinate progress bar).
5. Undo a trial run via the **Rollback** action if you want a clean retry.
6. Use `PostMigrationOptimizer` from the admin panel or service layer to rewrite media URLs, fix broken links, and audit SEO metadata.

`tests/fixtures/sample-wordpress-export.xml` provides a lightweight dataset for automated or manual dry runs.

## Media Pipeline Cheat Sheet
- `src/lib/services/media-manager.ts` orchestrates uploads, metadata, and AI-generated alt text.
- AI Suite adds `/api/features/ai/draft`, `/api/features/ai/review`, `/api/features/ai/alt`, locale-aware narration templates, a richer public narration player, and best-effort usage/cost reporting in the AI admin settings.
- `src/lib/services/cdn-manager.ts` abstracts Vercel/Netlify/Cloudflare/custom CDN URL building and cache purges.
- React helpers (`OptimizedImage`, `MediaUpload`, `MediaManager`) live under `src/lib/components`.
- Detailed behavior lives in `src/lib/services/README-media.md`.
> Storage paths default to `uploads/*` in the configured media bucket. By default this is derived per instance, with `media-assets` as fallback.

## Block Editor Flag
The EditorJS block editor renders inside `PostEditor` when `editor.blocks.enabled` is `true`. Toggle this setting via the admin settings table or seed data; legacy Markdown editing remains available as a fallback.

## Documentation Index

- `docs/README.md` – documentation ownership, lifecycle, and local archive policy.
- `docs/architecture/README.md` – canonical architecture index.
- `INSTALLATION.md` – canonical installation flow.
- `CHANGELOG.md` – durable release history, upgrade notes, and known limitations.

Plans and working release artifacts remain outside the tracked product documentation.
