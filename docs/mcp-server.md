# AdAstro Remote MCP Server

AdAstro ships a built-in **remote MCP server** at `/mcp` for AI tools that support MCP over HTTP.

The MCP surface is split into:
- **core tools** (always available)
- **feature tools** (registered only when the feature is active)

This keeps MCP modular: inactive features do not leak tools.

## Enable It

Set an env var on your deployment and redeploy:

```bash
MCP_SERVER_TOKEN=<long-random-secret>
```

Request auth:

```http
Authorization: Bearer <MCP_SERVER_TOKEN>
```

If `MCP_SERVER_TOKEN` is not set, `/mcp` returns `503`.

## Endpoint

- Hosted: `https://your-site.example/mcp`
- Demo example: `https://adastrocms.vercel.app/mcp`

The endpoint is available after install/setup is complete (the normal setup gate still applies).

## Core Tool Groups

### Status / Config
- `adastro_status`
- `settings_get`
- `settings_update`
- `analytics_summary`

### Content Discovery
- `authors_list`
- `categories_list`
- `tags_list`
- `media_list`
- `media_get`
- `posts_list`
- `post_get`
- `pages_list`
- `page_get`

### Publishing Actions
- `post_create`
- `post_update`
- `post_publish`
- `post_unpublish`
- `page_create`
- `page_update`

## Feature Tool Groups (Active Features Only)

### AI Feature (`ai`)
- `ai_post_image_generate`
- `ai_post_audio_generate`

### Comments Feature (`comments`)
- `comments_queue_list`
- `comments_moderate`

### Newsletter Feature (`newsletter`)
- `newsletter_status`
- `newsletter_subscribers_list`

Feature tool registration rules
- Feature tool names are required to start with `<featureId>_`.
- Duplicate tool names are skipped fail-closed.
- If feature tool registration fails, core tools remain available.

## Editing pages and posts

1. Read `adastro_status` for `defaultLocale` and `locales`. Use `authors_list` to choose an author.
2. Filter `pages_list` or `posts_list` by `locale` when looking for a translation. Slug lookups and new pages or posts use the configured default locale when omitted. An ID lookup or update with a different locale returns an error. Create a separate record for another language.
3. Use `page_get` or `post_get` before editing. Pass the returned `id` and `updatedAt` timestamp to the matching update tool as `id` and `expectedUpdatedAt`. If the record changed, fetch it again and compare the changes before retrying.
4. Omit unrelated fields from an update. Changing a published record takes effect immediately. To schedule a revision while keeping a published post online, use the admin editor.
5. Call `post_publish` with a future `publishAt` timestamp to queue a draft. Omit `publishAt` to publish immediately. With `post_create` or `post_update`, set `status` to `scheduled` and supply a future `publishedAt` when entering the queue. An edit to an already scheduled post can omit `publishedAt` to keep its time.

### Page layouts

For a classic page, omit `sections` and provide `content` or an EditorJS document in `blocks`. For a section layout, create a draft with the following `page_create` arguments.

```json
{
  "title": "Field notes",
  "status": "draft",
  "sections": [
    {
      "type": "hero",
      "content": {
        "heading": "Field notes",
        "imageUrl": "/images/adastro.webp",
        "imageAlt": "AdAstro illustration",
        "layout": "split",
        "motion": "still",
        "focalPoint": 65,
        "design": { "spacing": "generous", "typography": "editorial", "align": "left" }
      }
    },
    {
      "type": "feature_grid",
      "content": {
        "heading": "From the studio",
        "columns": 2,
        "treatment": "numbered",
        "design": { "surface": "tint" },
        "items": [
          { "title": "Sketches", "description": "First ideas from the notebook." },
          { "title": "Prototypes", "description": "What changed after testing." }
        ]
      }
    },
    { "type": "cta", "content": { "ctaLabel": "Read articles", "ctaHref": "/blog" } }
  ]
}
```

The generated slug is `field-notes`. Supplying sections without a template selects `landing` on create or when adding sections to a classic page. Existing `home`, `landing` and `blog` layouts keep their template. A section layout displays the sections in place of the classic body. MCP rejects an explicit `default` template with nonempty sections.

The tool schemas describe fields for `hero`, `info_blocks`, `feature_grid`, `article_feed`, `rich_text`, `image`, `video` and `cta`. Use relative or HTTP(S) links for media. Links also support `mailto:` and `tel:`. Unknown section types and invalid field shapes return errors.

### Visual editor fields

The admin visual editor and the MCP page tools use the same section data. The fields below are optional. Omit them to use the renderer's defaults.

| Section type | Field inside each section | Accepted values |
| --- | --- | --- |
| All | `content.design.spacing` | `compact`, `standard`, `generous` |
| All | `content.design.surface` | `plain`, `tint`, `ink`. A cinematic hero has its own background. |
| All | `content.design.typography` | `theme` (default) or `editorial` (larger). Both keep the theme heading font. |
| All | `content.design.align` | `left`, `center` |
| `hero` | `content.layout` | `cinematic`, `split`, `centered` |
| `hero` | `content.motion` | `orbit`, `still` |
| `hero` | `content.focalPoint` | Horizontal focus, an integer from 0 (left) to 100 (right). |
| `hero` | `content.focalPointY` | Vertical focus, an integer from 0 (top) to 100 (bottom). When omitted, a supplied `focalPoint` also applies vertically. |
| `article_feed` | `content.heading`, `content.subtitle` | Optional plain text. |
| `article_feed` | `content.layout` | `magazine` (default), `grid` or `list`. |
| `article_feed` | `content.count` | Integer from 1 to 6, default 3. |
| `article_feed` | `content.showImages`, `content.showExcerpt` | Booleans, both default to true. Magazine shows the excerpt on the lead article only. |
| `info_blocks`, `feature_grid` | `content.columns` | Number `2`, `3` or `4`. Narrow screens can show fewer columns. |
| `info_blocks`, `feature_grid` | `content.treatment` | `cards`, `numbered`, `lines` |

Omit both focus fields to let the theme frame the image automatically (68% horizontal and 50% vertical for the bundled space illustration, centered otherwise). Remove them when replacing an image to match the editor.

The feed uses the newest published articles in the page language and respects the configured archive and permalink paths. A feed with no results is visible in preview and hidden on the public page. Compositions save as ordinary sections. To recreate a Journal layout, send a centered `hero` followed by an `article_feed` with a heading and `layout` set to `magazine`.

Only the four shared fields belong in `content.design`. Other keys in that object cause validation errors. Keep hero, feed and grid options directly inside `content`. To reset a field, remove it from the section you send back.

When updating, omit `sections` to preserve them. To reorder or edit, send the complete array with existing section IDs, preserving all sections you want to keep. Use zero-based `orderIndex` values or omit them to use array order. A new section can omit its ID. Sending `sections: []` clears the list.

## Security Model

- Single bearer token (`MCP_SERVER_TOKEN`) for server-to-server use.
- No browser auth/session cookies required.
- No arbitrary database query execution.
- The token grants publishing, settings and active feature access, including subscriber data when enabled. There is no separate draft-only role. Use trusted server clients.
- Feature tools are availability-gated by feature state (`features.<id>.enabled`) before registration.

Recommended hardening for production:
- Keep the token secret and rotate if shared with a new tool/user.
- Use HTTPS only.
- Optionally restrict access by IP or a reverse proxy in front of `/mcp`.

## Example Client Configuration (Generic)

Most MCP-capable tools need:
- server URL: `https://your-site.example/mcp`
- bearer token header: `Authorization: Bearer ...`

If your client supports custom headers, add the bearer token there.

## Implementation Notes

- Transport: MCP Streamable HTTP (official TypeScript SDK), stateless mode
- Route: `/src/pages/mcp.ts`
- Core tool registration: `/src/lib/mcp/server.ts`
- Feature MCP extension discovery: `/src/lib/features/runtime.ts`
- Feature MCP extension contracts: `/src/lib/features/types.ts`
- Auth guard: `/src/lib/mcp/auth.ts`
