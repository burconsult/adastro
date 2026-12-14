# Contracts

## 1. Feature Module Contract

Canonical type: `FeatureModule` in `src/lib/features/types.ts`.

Required:
- `id`
- `definition` (`id`, `label`, `description`, `settings`)

Optional:
- `admin`, `ui`, `i18n`

Server runtime contract (`FeatureServerModule`):
- `id`
- optional `server` profile extension hooks
- optional `loadApi` for feature API dispatch

Invariant:
- Settings key `features.<id>.enabled` defines active/inactive gate.

## 2. Setup API Contract

- `GET /api/setup/status`: returns readiness checks, routing info, env requirements before setup completion; after completion it requires admin access when setup re-entry is enabled and returns `403` when setup re-entry is disabled.
- `GET /api/setup/sql?template=<core|seed|admin>`: returns SQL templates before setup completion; after completion it follows the same admin/re-entry gate as setup status.
- `POST /api/setup/automate`: applies safe setup automation tasks.
- `POST /api/setup/routing`: saves article route config.
- `POST /api/setup/complete`: validates blockers and sets `setup.completed`.

Invariant:
- Status, automation and completion use `src/lib/setup/core-schema.ts`. Its read-only probe checks the required tables and resolves the signatures of the page writer, revision writer and worker.
- `/api/setup/complete` is the only path that should flip setup gate to complete.
- `/setup` availability after completion is controlled by `setup.allowReentry`.

## 3. Settings Contract

Registry composition:
- Core: `src/lib/settings/core-definitions.ts`
- Features: `src/lib/features/*/settings.ts`
- Combined by: `src/lib/settings/registry.ts`

Invariant:
- New setting keys must be registered through definitions, not ad-hoc writes.
- Setup gate settings are registry-managed keys: `setup.completed`, `setup.allowReentry`.

## 3.1 Feature API Dispatch Contract

- `src/pages/api/features/[feature]/[action].ts` is the central dispatcher.
- Dispatcher must enforce inactive-feature guard before invoking handlers.
- Feature handlers should assume dispatcher-level guard exists, but still validate auth/input.

## 3.2 AI Feature API Contract

Actions currently exposed by AI feature module:
- `POST /api/features/ai/draft`
- `POST /api/features/ai/review`
- `POST /api/features/ai/seo`
- `POST /api/features/ai/image`
- `POST /api/features/ai/audio`
- `POST /api/features/ai/alt`
- `GET /api/features/ai/status`
- `GET /api/features/ai/models`
- `GET /api/features/ai/catalog`
- `GET /api/features/ai/usage`

Invariants:
- Request payloads are schema-validated server-side.
- Provider/model values are allowlisted against registry/catalog.
- Rate limits run before provider calls on every action.
- Usage-cap checks currently gate SEO/image/audio requests; other text actions still log usage but do not hard-stop on caps yet.
- Usage reporting remains feature-scoped and must continue to work when the AI feature is installed/uninstalled independently of other modules.
- `/api/features/ai/usage` may return best-effort estimated cost data, but it must not invent authoritative provider billing when the provider/runtime did not expose enough data.
- Errors fail closed with generic server messages.

## 3.3 MCP Endpoint Contract

- `ALL /mcp` is served by `src/pages/mcp.ts`.
- Endpoint must fail closed when `MCP_SERVER_TOKEN` is missing (`503`).
- Endpoint must reject unauthorized calls (`401`) unless the bearer token matches.
- Transport is stateless request/response over MCP HTTP streamable transport.

Invariants:
- `MCP_SERVER_TOKEN` is server-only and must never be exposed in client bundles.
- Error responses must stay sanitized and protocol-safe.
- Core tool registration is owned by `src/lib/mcp/server.ts`; route only handles auth + transport lifecycle.
- Feature tool registration is delegated through feature server extensions (`server.mcp`) and must remain gated by feature activation.

### Editing content

- `post_get` and `page_get` resolve slugs in the requested locale or the configured site default. On ID-based reads and updates the optional locale must match the stored content.
- The admin UI and MCP can send `expectedUpdatedAt` with edits. Reject stale updates and reload the current content before trying again.
- `src/lib/pages/sections.ts` defines the template names, section shapes and URL checks used by the page editor API, preview and MCP. Use `sections: []` to clear the list. Omission preserves existing sections.
- See the [MCP authoring guide](../mcp-server.md#editing-pages-and-posts) for examples.

### Draft previews and scheduled updates

- `POST /api/admin/preview` accepts JSON with a `kind` of `post` or `page` and the current editor `payload`. It returns private HTML with `X-AdAstro-Preview: 1` and `Cache-Control: no-store`. The editor loads it in a sandboxed frame without scripts. Admins can preview both kinds. Authors with a linked profile can preview their own posts.
- The admin post editor uses `/api/admin/posts/{id}/revision`. GET returns queue metadata. Request `?load=1&expectedRevisionId=…` to retrieve a copy with current media and taxonomy references. PUT accepts `payload`, `scheduledFor` and `expectedRevisionId` (null for a first schedule). Include the live post’s `updatedAt` in the payload. DELETE requires the current `expectedRevisionId`. A conflicting change returns HTTP 409.
- The editor stores a local copy keyed by account, kind, item, source translation and locale. Browser storage is local to the device and accessible to scripts on the same origin. Recovery never publishes a post. The original server timestamp guards subsequent saves from a stale editor tab.
- Use the revision route for a future change to an already published article. Directly changing a live post to scheduled status is rejected, including through MCP. First publications keep using the existing scheduled posts queue.

## 4. Routing Contract

Content routing settings:
- `content.articleBasePath`
- `content.articlePermalinkStyle`
- `content.defaultLocale`
- `content.locales`

Consumers:
- `src/lib/site-config.ts`
- `src/lib/routing/articles.ts`
- `src/lib/i18n/locales.ts`
- `src/lib/i18n/runtime.ts`
- `src/middleware.ts` (default-locale redirect + legacy rewrite behavior)
- Navigation locale overrides: `labelByLocale` and `hrefByLocale` on `navigation.topLinks`/`navigation.bottomLinks`

Invariants:
- Public GET/HEAD requests must resolve to locale-prefixed URLs (`/{locale}/...`) unless on explicit bypass surfaces (`/admin`, `/api`, `/auth`, `/setup`, `/mcp`, static assets, protected profile route).
- Slug uniqueness is locale-scoped for posts/pages (`UNIQUE (locale, slug)`).
- Locale-aware metadata output must include deterministic canonical + hreflang alternates.

### Public archives and search

The article index uses the configured base path with a `/page/2` suffix. Author, tag, category and search pages use `?page=2` and search links preserve `q`. All use `content.postsPerPage` and filter by the current locale. Invalid page numbers and requests beyond the last page return HTTP 404.

Search trims the query, requires at least two characters and uses at most 100. It matches literal text case-insensitively in the title, excerpt and stored article body, so HTML markup can also match. Results use publication date descending, then creation date and ID for stable ordering.

## 4.1 Locale Pack Contract

Core locale packs:
- `src/lib/i18n/messages/<locale>.json`

Feature locale packs:
- `src/lib/features/<feature>/messages/<locale>.json`

Required metadata keys:
- `_meta.locale`
- `_meta.catalogVersion`
- `_meta.schemaVersion`
- `_meta.fallbackLocale`

Invariants:
- Admin UI stays English-only; localization applies to public routes and feature UI rendered on public surfaces.
- English (`en`) is the required fallback locale for core and feature strings.
- A locale is only activatable when a core pack exists.
- Feature packs may be absent for a locale; runtime must then fail closed to English strings, not empty labels.
- Locale pack health and version mismatch reporting is owned by `src/lib/i18n/catalog.ts` and surfaced in `/admin/locales`.

## 5. Theme Contract

Theme modules are registered via `src/lib/themes/manifest.ts` and looked up by id.

Invariant:
- Any new theme must provide valid metadata + CSS and be resolvable by id.

## 6. Media Contract

Media persistence must support both historical and current column representations:
- `dimensions` / `original_dimensions` as object (JSONB) and legacy text JSON.

Primary orchestrator:
- `src/lib/services/media-manager.ts`
