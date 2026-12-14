# Release Execution Board

## AdAstro 1.7.0 “Meteora” · 15 December 2026

Publication approved with a limited hosted test scope. The release uses isolated local installs, existing previews and the production upgrade. The [standard release gates](release-gates.md) still call for additional evidence. The exceptions below apply to this release only.

[Editor PR #20](https://github.com/burconsult/adastro/pull/20) deployed to www.adastro.no at `91c71c0`. The release PR promotes version metadata and documentation only. The results below include the 14 December candidate checks and the 15 December verification of the editor and version changes.

| Gate | Area | Status | Evidence and remaining work |
| --- | --- | --- | --- |
| G1 | Setup and installation | EXCEPTION | Fresh isolated local core and seeded installs passed. The Netlify preview reached setup. No clean Vercel or Netlify installation with a new hosted Supabase project was provisioned. |
| G2 | Schema and migrations | PASS | Verified atomic saves, scheduled revisions and private helper grants on a new local stack. Live migration history includes 012–015. The earlier production worker sample completed 15 runs in 15 minutes. |
| G3 | Feature lifecycle | EXCEPTION | Local activation, use, deactivation, purge and reinstall passed for AI, comments and newsletter. A separate retained-data check compared the rows in the comments table and all three newsletter tables before and after reinstall. External provider actions on staging remain unverified. |
| G4 | Auth and security defaults | PASS | The candidate passed role, MFA and database permission checks. Live signed-out requests reached the admin login and received 401 from MCP. See the hosted advisor follow-ups below. |
| G5 | Media and storage | PASS | The local candidate uploaded a JPEG through the admin API, served the generated WebP and deleted the asset. Repeated with all six owner-only storage policies. |
| G6 | Themes and accessibility | PASS | All ten theme contracts passed. Browser checks covered themed article headings, keyboard and touch controls, focus reset, light and dark previews and reduced motion. |
| G7 | Default content | PASS | Five seeded posts, four system pages and six navigation links passed verification. |
| G8 | Admin and editorial workflows | PASS | The candidate passed post and page publishing, history, scheduling and recovery checks. Tested composition undo, style transfer, image focus and feed saves. Reloaded the local page and followed the archive and all four story links. |
| G9 | SEO and routing | PASS | Production home, archive and story returned 200 with matching canonical URLs and descriptions at desktop and phone widths. The public /articles path resolved to /en/articles. The sitemap and legacy blog paths returned 200. |
| G10 | Hosted performance | EXCEPTION | Mobile Lighthouse scored 100 in performance, accessibility, best practices and SEO on all three production pages at `91c71c0`. Regional PageSpeed Insights remained unavailable due to HTTP 429. |
| G11 | Automated validation and deployment parity | PASS | Node 22.23.4, strict TypeScript, 1,047 tests in 147 files, both adapter builds and [deployment CI](https://github.com/burconsult/adastro/actions/runs/49420389248) passed on the editor change. Both preview builds succeeded. |
| G12 | Release hygiene and documentation | PASS | Version metadata and changelog promoted to 1.7.0. The [upgrade instructions](../INSTALLATION.md#upgrading-an-existing-site) cover migrations 012–015 and the retired content template. |

## Hosted follow-up

- Complete the [clean hosted smoke matrix](release-smoke-test.md) with a separate database and verify provider actions on staging when those resources are available.
- Record [regional PageSpeed measurements](performance-release-checklist.md) when quota is available.

## Reproduction and known issues

- Used Node.js 22.23.4 and Supabase CLI 3.6.0. Ran `npm ci`, `npm ls --all`, both full and runtime-only audits, `verify:quick` (47 tests), `verify:features`, `verify:content`, `verify:full` and `verify:netlify`. Full verification covered 22 admin pages and three SQL fixtures.
- **High impact on affected local stacks.** A restored Docker volume returned Storage error 42P10. The fresh CLI install and the live project's current-object index both use the expected collation. Follow [local troubleshooting](engineering/local-testing.md#storage-after-a-cli-upgrade) before changing any database.
- **Medium.** Supabase reports disabled leaked-password protection. Enable it when the project plan supports it. Review the advisor's policy performance findings separately. There were no health findings.
- **Low.** Netlify tooling still pulls deprecated `node-domexception@1.0.0` through `node-fetch` and `fetch-blob`. It uses the native DOMException on Node 22. Recheck the dependency chain when Netlify updates its API client.
