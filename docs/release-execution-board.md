# Release Execution Board

## 1.7.0 candidate assessment · 14 December 2026

**Hold publication.** The changes can be deployed after CI and preview checks. Keep the package at 1.6.0 and the changelog under Unreleased until release approval. This assessment records local validation before merge. See the [release gates](release-gates.md) for the evidence required to tag.

| Gate | Area | Status | Current evidence and remaining work |
| --- | --- | --- | --- |
| G1 | Setup and installation | BLOCKED | Isolated local core and seeded installs passed. An unconfigured bundle rendered the wizard and status endpoint with outgoing requests blocked. Fresh Vercel and Netlify setup against a new Supabase project remains unverified. Existing previews use different setup state. |
| G2 | Schema and migrations | PASS | Verified local schema through 015, atomic saves, scheduled revisions and private helper grants. The live migration history includes 012–015. The minute worker completed 15 runs in the 15-minute sample. |
| G3 | Feature lifecycle | IN_PROGRESS | Local activation, use, deactivation, purge and reinstall passed for AI, comments and newsletter. Verify retained-data reinstall and provider actions on staging. AI request tests used mocks. |
| G4 | Auth and security defaults | PASS | Signed-out, role, MFA and database permission checks passed. Both npm audits were clean. See the hosted advisor follow-ups below. |
| G5 | Media and storage | PASS | On a fresh local stack the admin API uploaded a JPEG, the public WebP returned 200 and deletion returned 204. Repeated after applying all six owner-only storage policies. |
| G6 | Themes and accessibility | PASS | All ten theme contracts passed. Browser checks verified theme fonts, preview reset, light and dark modes, and pausing motion in the visual editor. |
| G7 | Default content | PASS | Five seeded posts, four system pages and six navigation links passed verification. |
| G8 | Admin and editorial workflows | PASS | Local publish, version history and deletion passed for posts and pages. Checked draft recovery, three preview widths, scheduled update load and cancellation, audit paging, CSV and JSON export, and rejection of one-day retention. |
| G9 | SEO and routing | IN_PROGRESS | Local pagination, search, sitemap and draft exclusion passed. Verify deployed archive paths, links, canonical URLs and metadata with the current build. |
| G10 | Hosted performance | IN_PROGRESS | Record mobile Lighthouse and regional PageSpeed Insights on home, index and article after deployment. The initial PSI API request was rate limited. |
| G11 | Automated validation and deployment parity | IN_PROGRESS | Clean install, strict typecheck, 1,027 tests in 145 files with no skips, both adapter builds and local checks passed. Attach CI, preview and deployed smoke results for this revision. |
| G12 | Release hygiene and documentation | IN_PROGRESS | Upgrade instructions and Unreleased notes cover 012–015. Version promotion and publication require a separate decision. |

## Reproduction and known issues

- Used Node.js 22.23.4 and Supabase CLI 3.6.0. Ran `npm ci`, `npm ls --all`, both full and runtime-only audits, `verify:quick` (47 tests), `verify:features`, `verify:content`, `verify:full` and `verify:netlify`. Full verification covered 22 admin pages and three SQL fixtures.
- **High impact on affected local stacks.** A restored Docker volume returned Storage error 42P10. The fresh CLI install and the live project's current-object index both use the expected collation. Follow [local troubleshooting](engineering/local-testing.md#storage-after-a-cli-upgrade) before changing any database.
- **Medium.** Supabase reports disabled leaked-password protection. Enable it when the project plan supports it. Review the advisor's policy performance findings separately. There were no health findings.
- **Low.** Netlify tooling still pulls deprecated `node-domexception@1.0.0` through `node-fetch` and `fetch-blob`. It uses the native DOMException on Node 22. Recheck the dependency chain when Netlify updates its API client.

## Before tagging

1. Complete the [hosted smoke matrix](release-smoke-test.md) on both clean targets, including setup, author permissions, scheduled publishing, media and retained feature data.
2. Attach the [performance reports](performance-release-checklist.md), hosted checks and any mitigations. Mark every gate PASS with current evidence.
3. With release approval, promote the changelog and version metadata in a separate PR. Re-run verification and hygiene checks on that commit before tagging and publishing.
