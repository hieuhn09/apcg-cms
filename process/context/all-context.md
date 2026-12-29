# apcg-cms — All Context

Last updated: 2026-12-29 (hub read routes for Social › Reels, apcg-cms#96 merged `0f05219`, live on production: NEW `GET /api/hub/article-images` and `/api/hub/article-images/{id}`, `hubRead`, read only, no migration or env var; content-engine plan VERIFIED by the owner 29-12-26; see `integrations/all-integrations.md` §Cross-tenant reads → ARTICLE PICTURES)

Previously: 2026-12-01 (engine intake body images, content-engine wad multi-image program phase P1 apcg-cms part, branch `claude/wad-body-images-p1`, draft PR `hieuhn09/apcg-cms#81`, HEAD `ae3750e`, NOT merged, nothing run against any real database: `POST /api/engine/intake` accepts an optional `bodyImages[{url,credit,alt}]` (max 7); each URL goes through `validateHeroFetchUrl` plus the strict fetch core extracted from `src/lib/engine-hero-upload.ts` (https only, port 443 only, exact-host allowlist, max 5 MB, jpeg/png/webp, max 16 MP); Media is named `bodyimg-<sha256(url) 32 hex>.<ext>`, created with `prefix: tenant.slug` and looked up by exact filename, a reuse fills only EMPTY alt/credit; Lexical `upload` nodes are spread evenly between plain paragraphs, node ids keyed on the input index; refresh inserts them after the locked-fields loop and only when the body is written; the step has a 20 s hard deadline (an orphan Media is possible after the deadline and is reused on the next refresh); the response gains `bodyImages {placed, dropped, reasons}` only when the step ran, and `detail.bodyImages` of the `engine_write_accepted` row carries the summary (no URLs); switches `ENGINE_BODY_IMAGES_TENANTS` and `ENGINE_BODY_IMAGES_URL_HOSTS` (default OFF, read per call, empty host list fails closed with a warn log), probe-only `ENGINE_BODY_IMAGES_ALLOW_LOCAL` (ignored when `VERCEL_ENV` is set or `NODE_ENV=production`); no migration. Tests: `test:engine-body-images` 64, `test:engine-hero` 160, `probe:body-images` 41/41 on a disposable PG16. Details: `integrations/all-integrations.md` §Engine intake body images, `docs/08` "Body images", `docs/11` "Engine intake body images".)

Previously: 2026-11-10 (engine hero replace, media-gtp-vowasia phase 5 Part A, branch `claude/engine-hero-replace` from `main` `546817e`, NOT merged, nothing run against any real database: NEW route `POST /api/engine/articles/hero` swaps only `heroImage` of one article, OFF by default (`ENGINE_HERO_REPLACE_TENANTS`, engine needs `update_article` + `upload_media`), SSRF-guarded fetch (`ENGINE_HERO_REPLACE_URL_HOSTS`, owner sets it before enabling), lock + row lock + draft gate + post-write check, `context.heroSwap` skips the version bump; intake hero upload moved to `src/lib/engine-hero-upload.ts` unchanged; `ScopedUpdateArgs` gains optional `req`/`depth`; no migration, no new enum value, no Console change. Tests: `test:engine-hero` 139, `probe:hero-replace` 69/69. Details: `integrations/all-integrations.md` §Engine hero replace, `docs/08` "Hero replace", `docs/11` "Engine hero replace".)

Previously: 2026-11-05 (UPDATE PROCESS, docs/context only: hub direct image upload and hub Pressroom authoring are MERGED and deployed. apcg-cms#55 `019c724` (+ `2e5fe28` per-format pixel caps: JPEG/PNG 50 MP, WebP 16.8 MP, GIF 16.8 MP first frame stored as PNG; functions Vercel Standard 2 GB): `POST /api/hub/media/sign` + `/register`, switch `HUB_DIRECT_UPLOAD_TENANTS` (production `gcv,wad,dtw,brief-asia,world-travel-brief`, set 05-11-26), private R2 staging bucket `R2_STAGING_BUCKET=apcg-hub-staging`, `caption` on register, `blocked` on taxonomy pillars; used live on hub Preview 04-11-26 (WAD docx, 11 images); spike A1 not run, HEAD + delete fallback in place. apcg-cms#60 `a6d2780`: `isHubBlockedPillar` = engine-blocked minus `SINGLE_HOME_PILLARS`; the hub may write Pressroom as primary pillar (author optional; sub-section/secondary/exclusive => 422 `single_home`), engine intake unchanged; not yet live-accepted. No migration. Consumer: content-engine#223 `b7a4d7d0` (hub docx import with images + AI fill; hub DB migration `048_ai_edits` lives in that repo). New/changed scoped tests: `test:hub-direct-upload` 85, `test:hub-media` 113, `test:hub-pressroom` 10, `test:single-home` 365, `test:hub-live` 27, `test:hub-p56` 127. Details: `integrations/all-integrations.md` §HUB AUTHORING → Direct image upload, `tests/all-tests.md`)

Previously: 2026-11-04 (Opentechwire/OTW Pressroom, owner decision 04-11-26, branch `claude/lucid-wright-df7sdd`, uncommitted, NOT pushed, nothing run against any real database: `dtw: ["pressroom"]` added to both `SINGLE_HOME_PILLARS` and `ENGINE_BLOCKED_PILLARS` (`src/lib/constants.ts`), no migration; the dtw `pressroom` row does not exist yet, the owner creates it in /admin after the CMS and dtw-web deploys (runbook + read-only dtw violator SQL in `docs/11-operations.md`); tests: `test:single-home` 365 (was 355), `test:hub-direct-upload` 85 (was 84); probe gained a `[DTW]` section, 85/85 fresh and 95/95 with `--http` on a disposable PG16; plan `dtw-web/process/general-plans/active/otw-pressroom_04-11-26/`)

Previously: 2026-10-27 (AsiaMaterialsBrief tenant `amb` groundwork, amb launch W2, branch `claude/sharp-ramanujan-6bxu4n` from `main` `de969fa`, local commit only, NOT pushed, nothing run against any real database: `SINGLE_HOME_PILLARS.amb` = `ENGINE_BLOCKED_PILLARS.amb` = `["press-room"]` (no sub-section block in Central: the engine-side rule keeps the engine off `projects/specified` and `projects/design-voices`); taxonomy module `scripts/lib/amb-taxonomy.ts` (6 pillars, 18 sub-sections, 3 newsletters, 6 authors, 6 tags = 39 rows, plus `AMB_EXHIBITION_HALLS` and `AMB_ENGINE_EXCLUDED_SUBSECTIONS`); OWNER-RUN `npm run audit:add-amb-taxonomy`; The Exhibition reuses the abb `booths` collection: per-tenant halls `BOOTH_HALLS_BY_TENANT` (`src/lib/booth-halls.ts`, field validate `src/hooks/booth-hall.ts`) and NEW migration `20261027_000000_add_amb_booth_halls` (4 x `ALTER TYPE enum_booths_hall ADD VALUE`, down no-op), runs at the next production deploy; legacy import profile/mapping (FINAL 27-10-26, owner: published only, 252 rows)/SQL Editor files (incl. read-only `01b-inspect-amb-booths.sql`) under `scripts/migrate/network/`; `test:single-home` 10 files / 355 tests, `test:migrate-network` 38, `test:booths` 9. Details: `integrations/all-integrations.md` §AMB tenant rules, `docs/11-operations.md` "AsiaMaterialsBrief rollout".)

Previously: 2026-10-23 (AsiaGolfReview tenant `agr` groundwork, agr launch W2, branch `claude/eloquent-galileo-muecfh` (stacked on the AER branch, with `origin/main` `4f3a8f1` merged in), local commits only, NOT pushed, nothing run against any real database: `SINGLE_HOME_PILLARS.agr` = `["press-room"]`, `ENGINE_BLOCKED_PILLARS.agr` = `["course-reviews","rankings","press-room"]`, no migration; taxonomy module `scripts/lib/agr-taxonomy.ts` (7 pillars, 29 sub-sections, 2 newsletters, 5 authors, 7 tags = 50 rows); OWNER-RUN `npm run audit:add-agr-taxonomy`; legacy import profile/mapping/SQL Editor files under `scripts/migrate/network/` (mapping provisional); `test:single-home` now 8 files / 316 tests, `test:migrate-network` 32. Details: `integrations/all-integrations.md` §AGR tenant rules, `docs/11-operations.md` "AsiaGolfReview rollout".)

Previously: 2026-10-23 (GTP public tags route and its first consumer, UPDATE PROCESS pass, branch `claude/clever-gates-h5xyd8`, docs only, draft PR `apcg-cms#51` pending (carries the `gtp-web-tag-chips` plan folder). **Route:** `GET /api/public/tags?minCount=&limit=&locale=` merged as `apcg-cms#49` (`4f3a8f1`) and deployed to production. G11 (EXPLAIN) passed earlier; G12 live check PASSED on 23-10-26 (owner-run from a Mac, temporary gtp read token `g12-check`, revoked, 401 confirmed): `minCount=2` -> 1,206 tags (the 1,673 figure in docs/09 and the plan was an estimate, corrected), `minCount=5` -> 299, `minCount=1&limit=2000` -> 2,000 of 5,037 (truncation signal works), 3 spot checks match `articles?tag=`; cross-tenant not checked live (local probe, 71 checks). Plan folder moved to `process/general-plans/completed/gtp-public-tags-route_21-10-26/`. **Consumer:** `gtp-web#7` merged by the owner (`e2aa7b2`); independent EVL green (127 tests, 126 pass, 1 pre-existing skip; mutation check red as expected); Vercel production deploy of `e2aa7b2` was BUILDING at last look (Ready not confirmed); the owner has NOT confirmed the preview/live visual check, so it is CODE-COMPLETE, MERGED, EVL GREEN, LIVE OWNER CHECK PENDING, not verified; plan `gtp-web-tag-chips_23-10-26/` stays in `active/`. Risks: more than 2,000 qualifying tags hides every chip; `/tags` blip strips chips up to 60 s; `CMS_READ_TOKEN` for gtp-web seen by key name only. Details: `integrations/all-integrations.md` public API row.)

Previously: 2026-10-22 (AsiaBeautyBrief tenant `abb` groundwork, branch `claude/bold-archimedes-pwm6hx`, NOT merged, nothing run on a shared DB: `abb: ["pressroom"]` in SINGLE_HOME_PILLARS + ENGINE_BLOCKED_PILLARS; taxonomy module `scripts/lib/abb-taxonomy.ts` + owner script `npm run audit:add-abb-taxonomy` (93 rows); NEW feature `exhibition` + collection `booths` + migration `20261022_000000_add_booths_exhibition`; public routes `/api/public/booths*`; tests `test:single-home` 290, `test:booths` 4; probe `probe:abb-booths` 29/29 on PG16. See `integrations/all-integrations.md` §AsiaBeautyBrief booths API, `database/all-database.md` §Booths.)

Previously: 2026-10-20 (WAD Pressroom parity, Stream A, branch `claude/vigilant-knuth-7tvio3`, uncommitted, NOT deployed: `wad: ["pressroom"]` added to `SINGLE_HOME_PILLARS` and `ENGINE_BLOCKED_PILLARS` in `src/lib/constants.ts` (no migration); the WAD negative control in tests/probe is replaced by a fixture-only `(world-travel-brief, pressroom)`; `test:single-home` 276 tests (was 267), `probe:single-home` 76/76 fresh, 86/86 with `--http` on a disposable PG16; owner must run the read-only WAD violator SQL in `docs/11-operations.md` before deploy. Plan: `process/general-plans/active/wad-pressroom_20-10-26/`.)

Previously: 2026-10-19 (Asia Economic Review tenant `aer` groundwork, aer launch W2, branch `claude/festive-pasteur-280l52`, local commits only, NOT pushed, nothing run against any database: `ENGINE_BLOCKED_PILLARS.aer` = `["long-view","interviews","in-focus"]`, no `SINGLE_HOME_PILLARS` entry, no migration; taxonomy module `scripts/lib/aer-taxonomy.ts` (6 pillars, 12 sub-sections, 1 newsletter, 4 authors, 6 tags = 29 rows); OWNER-RUN `npm run audit:add-aer-taxonomy` (dry run default, `/neondb` name guard); `test:single-home` now 7 files / 285 tests. Details: `integrations/all-integrations.md` §AER tenant rules, `docs/11-operations.md` "Asia Economic Review rollout".)

Previously: 2026-10-16 (PR #36 branch `claude/awesome-wright-x5iwsf`: `origin/main` `fe88bc4` merged in by merge commit, no conflict, no `src/migrations` change vs `main`; re-run on the merged tree: typecheck, lint, lint:migrate 0 errors; test:media-redirect 175, test:single-home 267, test:hub-media 100, test:hub-live 27, test:hub-p56 127, test:migrate-gtp 69, all pass; clean-clone `VERCEL_ENV=preview npm run vercel-build` exit 0, migrations skipped, no DB touched. Still NOT merged, NOT VERIFIED.)

Previously: 2026-10-15 (APCGHub P5.1b–P5.6 reconciled by an UPDATE PROCESS pass. **On `main`:** P5.1b title-only drafts (`apcg-cms#32`, `44391e1`) and the P5.2 publish/schedule routes (`#33`, `#34`, merge `f8505b8`). **ONLY on the unmerged draft PR `apcg-cms#36`** (branch `claude/awesome-wright-x5iwsf`, head `5d5b28c`, NOT deployed): `POST /api/hub/media` (P5.3), `PATCH /api/hub/articles/{id}/live` behind env `HUB_LIVE_EDIT_TENANTS` (P5.4), `POST /api/hub/articles/{id}/preview`, `POST /api/hub/authors`, `POST /api/hub/tags` (P5.6). No phase of P5.2–P5.6 is VERIFIED (no live acceptance; no CI here). **The SEO title/meta field patch is NOT in this repo**: it was written and tried on a disposable Postgres only, and is kept as text in the content-engine repo (content-engine repo, apcg-hub feature folder, `references/p5-6-seo-migration/`); this repo's stacked branch has 0 SEO lines. **Hazard:** `payload migrate` / `scripts/migrate-prod.mjs` read `src/migrations/` BY FILE, not `index.ts`, so any migration file merged into `main` runs as DDL at the next production build (Preview shares the DB and skips migrations). New scoped scripts `test:hub-media` (100), `test:hub-live` (27), `test:hub-p56` (127); probes `hub-probe.ts --setup7..10 / --check7..11`. Contracts and limits: `integrations/all-integrations.md` §HUB AUTHORING P5.1b–P5.6; test counts: `tests/all-tests.md`)

Previously: 2026-10-13 (VowAsia tenant `vowasia` groundwork, vowasia launch P1, branch `claude/vowasia-launch`, local commits only, NOT pushed, nothing run against any database: `SINGLE_HOME_PILLARS.vowasia` = `["press-room"]` and `ENGINE_BLOCKED_PILLARS.vowasia` = `["press-room","real-weddings","directory"]` (real-weddings/directory engine-blocked only, owner 13-10-26) in `src/lib/constants.ts` (no `events-awards`; no migration); taxonomy module `scripts/lib/vowasia-taxonomy.ts` (8 pillars, 27 sub-sections, 2 newsletters `the-vow`/`wedding-business-brief`, 6 authors confirmed by the owner 13-10-26 with general roles and short bios written by us, no city, 6 tags = 49 rows); OWNER-RUN script `npm run audit:add-vowasia-taxonomy` (dry run by default; prints the database name first; host guard plus the NEW name guard `scripts/lib/central-db-name-guard.ts`, which refuses any non-local database not named exactly `/neondb`, dry run included; `local-db-guard.ts` unchanged); `test:single-home` now 6 files / 266 tests. The vowasia tenant, its taxonomy rows, tokens and engine record do NOT exist yet (owner creates them by hand). No vowasia seed fixture, probe or legacy-migration tooling (legacy DB blocked until the owner returns its schema). Details: `docs/07-website-management.md`, `docs/08-content-engine-integration.md`, `docs/11-operations.md` "VowAsia rollout".)

Previously: 2026-10-13 (GlobalTravelPost `gtp` rollout, docs only: PR hieuhn09/apcg-cms#35 is MERGED (merge commit `925ba0b`). Gate G17 WAS RUN on 13-10-26 by the owner from a Mac against Neon production (project apcg-master-db, branch production, database `neondb`): dry run 40 create / 0 exists / 0 refuse, then `--apply`. Tenant gtp (id 7) now has 6 pillars, 20 sub-sections, 2 newsletters, 6 authors (bios/cities still empty, owner inputs), 6 tags = 40 rows, 0 articles; other tenants were not modified. The re-run "all 40 exist" idempotency check is NOT yet done. A gtp read token (prefix `9f3af5e9`, label `frontend-preview`) and the engine record `content-engine-gtp` (id 5, token prefix `41877086`, tenant gtp only, actions create_article + update_article, hub flags all off) exist; tenant `frontendUrl` = https://gtp-web-lac.vercel.app. OPEN: gtp-web has no REVALIDATE_SECRET, so every gtp content save logs a failed best-effort webhook until decided (do not rotate CENTRAL_SIGNING_SECRET); frontendUrl must switch to https://globaltravelpost.com at cutover (P5). Incident: a wrong database name (`gcv_payload_disabled`, empty) aborted the script harmlessly; see `docs/11-operations.md`. Details: `integrations/all-integrations.md` §GTP tenant rules.)

Previously: 2026-10-12 (GlobalTravelPost tenant `gtp` groundwork (gtp-launch P1/P4, branch `claude/clever-gates-h5xyd8`, PR hieuhn09/apcg-cms#35 draft, NOT merged, nothing run against production): `SINGLE_HOME_PILLARS.gtp=["press-room"]` (hyphenated slug; optional author) and `ENGINE_BLOCKED_PILLARS.gtp=["press-room","events-awards"]` in `src/lib/constants.ts` (`events-awards` is engine-blocked only, NOT single-home); taxonomy module `scripts/lib/gtp-taxonomy.ts`; OWNER-RUN script `npm run audit:add-gtp-taxonomy`; local-only seed fixture behind `SEED_INCLUDE_GTP=true`; probe `npm run probe:gtp`; legacy-site migration tooling `scripts/migrate/**` (`migrate:gtp:*`, `rehearse:gtp`, `lint:migrate`, `test:migrate-gtp`, guide `scripts/migrate/GTP-LEGACY.md`, runbook `docs/12-migration.md`); docs 07/08/11 updated. The owner-only production taxonomy step (gate G17) was run on 13-10-26 (see the lead paragraph above); migration tooling is proven only on a synthetic fixture. Details: `integrations/all-integrations.md` §GTP tenant rules.)

Previously: 2026-10-06 (APCGHub P5.1 — hub TEXT-DRAFT authoring, merged apcg-cms#25 `574ed20` at 2026-10-06T02:18:18Z: new routes `POST /api/hub/articles` (create a draft), `PATCH /api/hub/articles/{id}` (edit a hub-authored draft, `expectedVersion` lock), `GET /api/hub/articles/{id}?view=edit`, taxonomy `kinds` extended; new flag `ContentEngines.hubAuthor` (default off, checked on top of `hubRead` by `authenticateHubAuthorEngine`, `src/lib/hub-author-auth.ts`) + migration `20260930_000000_add_content_engines_hub_author` (applied by the production build; rollback = revert the PR); drafts are created with `_status:"draft"` (create does NOT pass Payload's `draft:true`; only PATCH does), origin `manual`, `lastEngine` = the hub engine, the main row stays frozen until publish; activity rows carry `detail {via:"hub", actor, action[, fields]}`; kill-switch = untick Hub Author; the engine record is created in the Console `/console/engines/new` (the /admin Raw Token field is read-only), then flags ticked in /admin; probes `scripts/hub-probe.ts --setup6/--check6`; live acceptance 06-10-26 passed on production (draft id 10734, public 404), post-merge intake regression check PENDING; follow-up P5.1b (optional pillar/author on create) planned, NOT built; details `integrations/all-integrations.md` §AUTHOR DRAFTS)

Previously: 2026-10-05 (GCV Pressroom parity: `gcv` joins `SINGLE_HOME_PILLARS` and `ENGINE_BLOCKED_PILLARS` (`gcv: ["exclusive","pressroom"]`); GCV row already exists in prod, no `audit:add-pressroom`; the `docs/11-operations.md` violator SQL is optional/moot because GCV has no Pressroom articles; PRs apcg-cms#29 + gcv-web#10 MERGED; WAD stays the negative control; test:single-home 181, probe 66/66, 76/76 `--http`)

Previously: 2026-10-05 (Pressroom rollout MERGED, PRs #26 and #27; production `pressroom` row created by hand in /admin; Pressroom optional author: `Articles.author` `required: false` + `articleAuthorValidate`, required except for single-home pillars; see `integrations/all-integrations.md` §Single-home pillar rule)

Previously: 2026-10-05 (Amendment 1: content engine blocked from brief-asia `pressroom` via `ENGINE_BLOCKED_PILLARS`; earlier: BriefAsia Pressroom single-home pillar rule — `SINGLE_HOME_PILLARS` in `src/lib/constants.ts`, enforced by Articles/Pillars/SubSections hooks + an intake 422 pre-check; owner-run `npm run audit:add-pressroom`; shared `scripts/lib/local-db-guard.ts`; scoped tests `test:single-home` + `probe:single-home`; see **Key Patterns** and `integrations/all-integrations.md` §Single-home pillar rule)

Previously: 2026-09-29 (R2_PUBLIC_BASE_URL redirect shim + one R2 switch `resolveR2PublicBase`; `npm run test:media-redirect`, the one scoped `node:test` script; see **Environment and Configuration** → Media straight from R2)

Previously: 2026-09-28 (APCGHub P4 / CMS-4b — both hub article routes now bound the id to Postgres `int4` through one shared pure helper `isHubArticleId` (`src/lib/hub-article-id.ts`): an out-of-range id gets the ordinary 404 `not_found` body instead of HTTP 500 + an `integration_error` row (gap `hub-id-over-int4-returns-500` fixed); new probe `scripts/hub-probe.ts --check5`; see `integrations/all-integrations.md` §Cross-tenant reads → WRITE)

Previously: 2026-09-25 (APCGHub P4 / CMS-4 — read route `GET /api/hub/articles/{id}?tenant=` returning ONE article in full (body as Markdown + `bodyState`, every `workflowStatus`), `hubRead` only; see `integrations/all-integrations.md` §Cross-tenant reads → READ ONE ARTICLE)

Previously: 2026-09-25 (APCGHub P4 / CMS-3 — first hub WRITE route `POST /api/hub/articles/{id}/status` (hide = published→archived, republish = hidden|archived→published), gated by the new `ContentEngines.hubWrite` flag on top of `hubRead`; see **Key Patterns** and `integrations/all-integrations.md` §Cross-tenant reads → WRITE)

Previously: 2026-09-24 (APCGHub P4 / CMS-2 — the `/api/hub/*` read routes are now the cross-tenant machine-read pattern (`hubRead` token); tenant slug list corrected to `gcv`/`wad`/`dtw`/`brief-asia`/`world-travel-brief`; see **Key Patterns** and **Open Questions**, plus `integrations/all-integrations.md` §Cross-tenant reads and `tests/all-tests.md` for the probe + disposable-Postgres recipe)

Previously: 2026-09-23 (initial generation — `process/context/` held only `generated-skills-catalog.json` before this pass; see **Scan Metadata** and **Open Questions** for what that means and does not mean)

This file is the **root context entrypoint** for the `apcg-cms` repo (product name: **Central CMS**).

Use it for two things:

1. quick routing to the right context group or root file
2. a broad, accurate architecture/repository overview — tenant model, auth model, API surface

Read this file **before** loading any deeper context file.

> **Source of truth for product/business/ops narrative** is `docs/` (14 numbered files,
> `01-business-requirements.md` through `14-rollout-and-risks.md`), not this file. This file and its
> context groups cover the *engineering* shape (schema, auth, API contracts, patterns); `docs/`
> covers the *product* shape (requirements, roles, flows, decisions, ops runbooks). Where they
> overlap, code is the tiebreaker — this file was generated by reading code directly, not by
> summarizing `docs/`.

---

## What This Repo Is

A single **multi-tenant Payload CMS** that centrally manages several content/news websites
(publications, called *tenants*): one admin, one Postgres database, one media store. Content
engines push drafts in over HTTP; thin website frontends pull **published** content out over HTTP
via a per-tenant read token. It replaces an earlier model where every website embedded its own
Payload CMS and database (`README.md:1-10`).

---

## How This File Works (the `all-*.md` Convention)

Every `process/context/` subdirectory has one `all-*.md` entrypoint acting as an attachable quick
router for that domain. This root file (`all-context.md`) is the top-level router. Each context
group has its own `all-{group}.md` entrypoint.

**The pattern:**

```
process/context/
  all-context.md                      <-- THIS FILE: root router
  database/
    all-database.md                   <-- group router for schema/tenant-model/migrations
  integrations/
    all-integrations.md               <-- group router for API surface/auth
  planning/
    all-planning.md                   <-- group router for plan-shape calibration
  tests/
    all-tests.md                      <-- group router for verification (no general test framework; one scoped node:test script)
```

**How agents use it:**

1. Read `all-context.md` first (this file)
2. Find the relevant context group in the routing tables below
3. Read that group's `all-{group}.md` entrypoint
4. Only then load a specific deeper file (code, `docs/*.md`, or a plan) that the group points to

This layered routing keeps context windows small. Never load the whole `process/context/` tree.

**Every `all-{group}.md` contains:**

- Scope (what the group covers and does NOT cover)
- Read-when rules
- Quick routing to deeper files
- Source paths
- Update triggers

---

## Quick Start

For most substantial tasks:

1. read this file first
2. pick the smallest relevant root file or context group from the tables below
3. only then load deeper files

If the task needs precise, current API/DB behavior, code is more authoritative than any narrative
doc, including this one — the context groups below cite `file:line` throughout specifically so you
can jump straight to source.

---

## Current Root Entry Points

<!-- The two tables below (Root Entry Points + Context Groups) are GENERATED from each
     context doc's frontmatter by `discover-context.mjs --emit-routing`. Do NOT hand-edit
     between the GENERATED markers — your edits will be overwritten on the next rebuild.
     To change a row, edit the owning doc's frontmatter (description / keywords) and re-emit.
     `--check-routing` fails lint if this block drifts from the frontmatter on disk. -->

<!-- GENERATED:routing -->
| File | Read when |
|---|---|
| `process/context/all-context.md` | any substantial planning, research, review, or implementation task |
| `process/context/database/all-database.md` | schema/collection changes, migrations, tenant data model, or the console's Drizzle read layer |
| `process/context/integrations/all-integrations.md` | API contract questions, auth/authorization design, engine intake, cross-tenant read design, or anything bridging into this CMS from outside |
| `process/context/planning/all-planning.md` | creating a new plan with vc-generate-plan, or deciding whether work is SIMPLE or COMPLEX |
| `process/context/tests/all-tests.md` | running verification after implementation, deciding what a validate-contract's test gates should be, or debugging a failing typecheck/lint |

## Current Context Groups

| Group | Entry point | Scope |
|---|---|---|
| `database/` | `process/context/database/all-database.md` | Payload collections, Postgres schema/migrations, the tenant/engine data model, and the two data-access lanes (Payload Local API vs Console's read-only Drizzle) — database context group entrypoint |
| `integrations/` | `process/context/integrations/all-integrations.md` | API surface (public/engine/cron/preview), the two independent auth mechanisms (human session vs machine bearer), activity logging, and the cross-tenant read gap relevant to any new hub/bridge work — integrations context group entrypoint |
| `planning/` | `process/context/planning/all-planning.md` | Plan-shape calibration for apcg-cms — SIMPLE vs COMPLEX, where plans actually live (no process/features folder here), and this repo's own recent plans as real-world shape examples |
| `tests/` | `process/context/tests/all-tests.md` | Verification quick-start for apcg-cms — there is no general test framework and no CI here (scoped node:test scripts: test:media-redirect, test:single-home, test:hub-article-images, test:hub-media, test:hub-direct-upload, test:hub-pressroom, test:hub-live, test:hub-p56, all on main; local-only DB probes probe:single-home and scripts/hub-probe.ts); the real gates are typecheck + lint + manual/live verification. Read before claiming any change is verified. |
<!-- /GENERATED:routing -->

## Task Routing Table

| If the task involves... | Load first | Then load |
|---|---|---|
| architecture or stack questions | this file | `docs/06-architecture-and-decisions.md` for the ADR-style rationale |
| Payload collections, schema, migrations, tenant fields | this file, `process/context/database/all-database.md` | `payload.config.ts`, `src/collections/*.ts`, `src/migrations/` |
| API routes, auth (human/engine/public-read), cross-tenant read design | this file, `process/context/integrations/all-integrations.md` | `src/lib/engine-auth.ts`, `src/lib/public.ts`, `src/access/helpers.ts` |
| the content-engine intake/translation wire contract specifically | `process/context/integrations/all-integrations.md` | `docs/08-content-engine-integration.md` (field-by-field, authoritative) |
| hub text-draft authoring (`POST/PATCH /api/hub/articles`, `view=edit`, `hubAuthor` flag, kill-switch, engine record setup) | `process/context/integrations/all-integrations.md` §Cross-tenant reads → AUTHOR DRAFTS | `src/lib/hub-author-*.ts`, `src/app/api/hub/articles/`, `scripts/hub-probe.ts --check6`, `process/context/tests/all-tests.md` |
| hub publish / schedule / image upload / live edit / preview link / pen-name + tag create (`POST …/publish`, `…/schedule`, `POST /api/hub/media`, `PATCH …/live`, `POST …/preview`, `POST /api/hub/authors`, `…/tags`; `hubWrite` vs `hubAuthor`; `HUB_LIVE_EDIT_TENANTS`) | `process/context/integrations/all-integrations.md` §Cross-tenant reads → HUB AUTHORING P5.1b–P5.6 | `src/lib/hub-author-{publish,live,preview,media}*.ts`, `src/lib/hub-taxonomy-create-*.ts`, `scripts/hub-probe.ts --check7..11`, `process/context/tests/all-tests.md` |
| bridging a new caller (hub/console/agent) into this CMS across tenants | `process/context/integrations/all-integrations.md` §Cross-tenant reads | the cited files in that section — the `/api/hub/*` routes (`hubRead` token) are the existing read pattern; the only write is CMS-3's single-article status route (`hubWrite` token, §Cross-tenant reads → WRITE) — general cross-tenant writes remain unsolved |
| the Console (`/console`) UI or its Drizzle read layer | `process/context/database/all-database.md` §Two data-access lanes | `src/console/`, `docs/07-website-management.md` |
| editorial roles/permissions (who can do what) | `docs/03-roles-and-permissions.md` | `src/access/helpers.ts` for the code-level enforcement |
| environment variables / deploy / cron | this file's **Environment and Configuration** section | `docs/11-operations.md`, `vercel.json` |
| verification / "what test command do I run" / validate-contract test gates | this file, `process/context/tests/all-tests.md` | — (no deeper doc; the group entrypoint IS the full answer — there is no general test framework to route deeper into) |
| creating a new plan / SIMPLE vs COMPLEX calibration | this file, `process/context/planning/all-planning.md` | the cited example PRDs + this repo's own in-repo plan examples |
| existing plans / in-flight work | `process/general-plans/active/` (see **Current Active Work**) | the specific task folder |
| context maintenance | this file | run the `vc-audit-context` skill after edits |

## Context Group Lifecycle

Context groups are **durable knowledge domains**, not feature folders.

Create a group when:

- a topic has 3+ durable docs
- a single doc exceeds roughly 800 lines with separable subtopics
- multiple agents repeatedly need only one slice of a large context file
- the topic maps to a stable operational domain

Do not create a group when:

- the content is a temporary report
- the content is a plan or execution artifact (those live in `process/general-plans/` — this repo
  has **no dedicated feature-folder structure yet** — there is no `features` directory under
  `process/` on disk; every plan currently lives under `process/general-plans/`,
  see **Current Active Work** below)
- the topic is feature-specific

Move/split one group at a time. Use `all-{group}.md` entrypoints. Run the `vc-audit-context` skill
after every context organization change.

## Naming Convention

No `README.md` files exist inside `process/context/`. Canonical entrypoints use `all-*.md`:

- root: `process/context/all-context.md`
- group: `process/context/{group}/all-{group}.md`

## Context Update Protocol

When durable project knowledge changes:

1. update the smallest relevant context file
2. update this file if routing, ownership, naming, or groups changed
3. update the owning `all-{group}.md` entrypoint when a group exists
4. run the `vc-audit-context` skill

---

## Repository Structure

```
apcg-cms/
  payload.config.ts            Payload config: 26 collections, multi-tenant plugin, R2 storage, 20 locales
  next.config.ts                withPayload() wrapper, @payload-config webpack alias, "/" -> "/admin" redirect
  vercel.json                   Vercel Cron (3 entries) + region sin1 (Singapore)
  docker-compose.yml             local Postgres ONLY (the app itself runs on the host, not containerized)
  tsconfig.json                 strict TS, @/* -> src/*, @payload-config -> ./payload.config.ts
  eslint.config.mjs             next/core-web-vitals + next/typescript; ignored during build (not a deploy gate)
  src/
    app/
      (payload)/                 Payload-generated admin (/admin) + REST/GraphQL (/api) [framework-managed]
      (console)/console/         hand-built lightweight admin ("Console"): dashboards + per-tenant CRUD screens
      api/
        public/                  PUBLIC read API (per-tenant read token) — external contract, live frontends
        engine/                  PUBLIC-TO-ENGINES intake + translation API — external contract (content-engine repo)
        cron/                    Vercel Cron only (CRON_SECRET bearer, fail-closed in prod)
        preview/mint/            admin-only: mints a short-lived signed preview token
    collections/                 26 Payload collections (Tenants, Users, Articles, ContentEngines, ActivityLog, ...)
    access/                      tenant-aware access() factories (helpers.ts, collections.ts, features.ts)
    lib/                         engine-auth, tenant, scoped, public, activity, crypto, http, locales, markdown, constants, r2, ...
    hooks/                       article-workflow (status sync + provenance), revalidate (per-tenant webhook), translation, unique-within-tenant
    console/                     Console's own auth + data layer (read-only Drizzle + Payload-API writes)
    migrations/                  8 Payload migrations (paired .ts + .json)
  scripts/                       seed, mint-token, migrate-prod, migrate/* (export/import/media/backfill), audit/*
  docs/                          14 numbered product/architecture/ops docs (01-14) — authoritative product narrative
  process/
    context/                     this context system (all-context.md + database/, integrations/, planning/, tests/)
    general-plans/                plans (no process/features/ folder exists in this repo yet)
    development-protocols/       RIPER-5 / SPEC-VALIDATE methodology docs (see CLAUDE.md)
```

For a deeper, code-cited breakdown of collections/schema, read
`process/context/database/all-database.md`. For the API surface and auth model, read
`process/context/integrations/all-integrations.md`.

---

## Technology Stack

- **Framework:** Next.js 15.4.11 (App Router), wrapped by `@payloadcms/next`'s `withPayload()`
- **CMS:** Payload 3.85.1 (`payload`, `@payloadcms/db-postgres`, `@payloadcms/plugin-multi-tenant`,
  `@payloadcms/richtext-lexical`, `@payloadcms/storage-s3`)
- **Language:** TypeScript 5.6.3, strict mode (`noUncheckedIndexedAccess`, `noImplicitOverride`,
  `noFallthroughCasesInSwitch` all on)
- **UI runtime:** React 19 / React DOM 19
- **Database:** PostgreSQL via `@payloadcms/db-postgres` (Drizzle under the hood); hosted on
  Supabase in deployed environments, or a local Docker Postgres for offline dev
  (`docker-compose.yml`)
- **ORM (direct use):** `drizzle-orm` 0.45.2 + `drizzle-kit` 0.31.10 — used **directly** (not just
  via Payload) by the Console's read-only dashboard layer, `src/console/data/`. See
  `process/context/database/all-database.md` §Two data-access lanes.
- **Media storage:** Cloudflare R2 (S3-compatible) via `@payloadcms/storage-s3`; client-side
  presigned uploads (`clientUploads: true`) to skip Vercel's ~4.5 MB request-body cap; falls back to
  local disk in dev when R2 env vars are unset
- **Rich text:** Lexical (`@payloadcms/richtext-lexical`)
- **Styling:** Tailwind CSS 4.3.1 (`@tailwindcss/postcss`)
- **Deploy:** Vercel, region `sin1` (Singapore); `vercel-build` runs `scripts/migrate-prod.mjs`
  (applies pending Payload migrations) before `next build`
- **Package manager:** **npm** (`package-lock.json` present; no pnpm/yarn/bun lockfile) — use
  `npm run <script>`, not `pnpm`
- **Node version:** not pinned in `package.json` (no `engines` field found)

---

## Key Patterns and Conventions

**Two data-access lanes, chosen by caller type.** Human editorial traffic (Payload admin +
Console) goes through the Payload Local API so hooks/access-control/versions/localization all run.
Machine and public traffic (engine intake/translation, `/api/public/*`, cron) has no Payload
session, so it MUST go through `src/lib/scoped.ts` (`scopedFind`/`scopedCreate`/`scopedUpdate`,
which merge an explicit tenant filter into every query). The Console's dashboard *reads* additionally
bypass even the Payload Local API via a separate read-only Drizzle client, for aggregation speed —
its *writes* still go through Payload. Full detail: `process/context/database/all-database.md`
§Two data-access lanes.

**Two independent, differently-shaped auth mechanisms**, neither generalizing to the other: a
human Payload session (reused as-is by both `/admin` and `/console`) vs machine bearer tokens
(engine token and per-tenant public read token are *two different* bearer schemes, and both resolve
to exactly **one** tenant per call). **Updated 2026-09-24:** a third, separate machine credential
now reads across tenants — `ContentEngines.hubRead` + `authenticateHubEngine`/`narrowHubTenants`
(`src/lib/hub-auth.ts`), used only by the internal, read-only `/api/hub/*` routes (APCGHub P4:
CMS-1 `GET /api/hub/articles`, merged in #18; CMS-2 `GET /api/hub/tenants` + `GET /api/hub/taxonomy`
+ search/pillar/views on `/api/hub/articles`, draft PR #19). Engine and public tokens still resolve
to one tenant; the Console's `tenantScope()` is still human-session-only; cross-tenant **writes** do
not exist anywhere — **updated 2026-09-25:** one narrow exception now exists, the CMS-3 route
`POST /api/hub/articles/{id}/status` (one article, one tenant, `workflowStatus` only: hide =
`published → archived`, republish = `hidden|archived → published`), gated by a separate
`ContentEngines.hubWrite` flag checked in `src/lib/hub-write-auth.ts` (`hub-auth.ts` stays read-only). **Updated 2026-10-06 (P5.1):** a second narrow write family exists — hub draft authoring (`POST /api/hub/articles`, `PATCH /api/hub/articles/{id}`), gated by `ContentEngines.hubAuthor` on top of `hubRead` (`src/lib/hub-author-auth.ts`); it creates/edits text DRAFTS only and cannot publish or change a status. Anyone adding a new cross-tenant read should extend the `/api/hub/*` pattern
(allowlist `select` + sanitize + `depth: 0`, empty-param semantics, merge ordering) — full detail:
`process/context/integrations/all-integrations.md` §Cross-tenant reads.

**Dual status model on `Articles`:** `_status` (Payload's native draft/published, from its
versions engine) is independent of `workflowStatus` (this repo's own 7-value editorial lifecycle).
**Public visibility is gated on `workflowStatus === "published"` alone** — `_status` is
deliberately not filtered, because ~3,300 imported articles sit at `_status:"draft"` +
`workflowStatus:"published"` and are correctly live. Any new read surface must key off
`workflowStatus`. Full detail: `process/context/database/all-database.md` §The dual article-status
model.

**Relationship population can leak fields that `access.read` would otherwise block.**
`overrideAccess: true` (used by every scoped machine/public query) bypasses a collection's own
`access.read` for the document being fetched, but a *populated relationship* on that document is a
separate mechanism (`defaultPopulate`) that is NOT bypassed the same way — so a collection with a
secret/PII field that gets related-to from a public document needs an explicit `defaultPopulate`
allow- or deny-list, or the secret leaks through the relationship. Three collections
(`ContentEngines`, `Users`, `Tenants`) already carry this guard for exactly this reason (a real,
found-and-fixed production leak — see `process/general-plans/active/cms-cost-remediation_09-09-26/`).
Any new relationship to a secret-bearing collection needs the same treatment; nothing enforces it
automatically. Full detail: `process/context/integrations/all-integrations.md` §Security patterns.

**Single-home pillar rule (2026-10-05).** `SINGLE_HOME_PILLARS` (`src/lib/constants.ts:68`, tenant slug
-> pillar slugs; today `brief-asia`, `gcv` and (since 20-10-26) `wad` -> `pressroom`, `gtp`/`vowasia`/`agr`/`amb`/`asn` -> `press-room`; the tests' negative control is a fixture-only `world-travel-brief` `pressroom`) makes a pillar's articles belong to nothing else: no
secondary sections, no sub-section, never another article's secondary section, no sub-sections of its
own, not `exclusive`, and its slug/tenant can't be renamed/moved/deleted in use. Code constant only (no
migration); enforced in the Articles `beforeChange` hook on the *resulting* state (never trusting
Payload's backfill), SubSections/secondary-row validators, Pillars row guards, an intake 422 pre-check,
and Console error unwrapping. The `pressroom` Pillars row is created LAST by the owner
(`npm run audit:add-pressroom`, dry-run first, `--apply --confirm-host=<prod DB host>` from a TTY) via the
shared local-DB guard `scripts/lib/local-db-guard.ts`. The content engine is BLOCKED from Pressroom
(`ENGINE_BLOCKED_PILLARS["brief-asia"] = ["pressroom"]`, `gcv` = `["exclusive", "pressroom"]`, `wad` = `["pressroom"]`, intake gate 3b, 422 `pillar not writable by engine`,
create AND refresh; editors create Pressroom articles). Full detail, residuals and the engine 422 reasons:
`process/context/integrations/all-integrations.md` §Single-home pillar rule.

**Content-engine intake is a cross-repo wire contract, not a Payload-native feature.** The JSON
shape at `POST /api/engine/intake` mirrors what the separate `content-engine` repo's clients
already send (named in the route's own docstring). Same for `/api/public/*` toward the five
frontend repos. Changing either contract needs cross-repo coordination, not just a local review.
Full detail + field list: `docs/08-content-engine-integration.md`,
`process/context/integrations/all-integrations.md`.

**`ActivityLog` is append-only and best-effort.** `logActivity()` (`src/lib/activity.ts`) never
throws into its caller — a logging failure must never break the write it is annotating. The
collection's own `access.create` is hardcoded `false`; the only legitimate writer is
`logActivity()`'s internal `overrideAccess: true` call.

**Comment-driven "why," heavily.** Nearly every non-trivial file in `src/lib/` and
`src/collections/` carries a substantial block comment documenting a real past incident or
trade-off (a PII leak, a billing-driven gzip decision, an R2 key-mismatch outage, a migration
hardening pass). Reading the top-of-file comment before editing is usually necessary, not optional
— several of the findings in this context file's groups came directly from those comments plus
independent verification, not from guessing.

**Naming:** kebab-case files; PascalCase Payload collection files/exports (`Tenants.ts` exports
`Tenants`); collection **slugs** are mostly camelCase (`tenants`, `activityLog`,
`translationJobs`) with one kebab-case exception (`content-engines`) — worth knowing when writing a
`where` clause or a `collection:` string, not worth "fixing." Import aliases: `@/*` → `src/*`,
`@payload-config` → `payload.config.ts` (declared in **both** `tsconfig.json` and
`next.config.ts`'s webpack alias — keep both in sync if it ever moves).

---

## Environment and Configuration

**Config files:** `payload.config.ts`, `next.config.ts`, `vercel.json`, `docker-compose.yml`,
`tsconfig.json`, `eslint.config.mjs`, `.env.example` (Supabase/production template),
`.env.docker.example` (local Docker Postgres template — copy either to `.env.local`).

**Env var groups (names only, never values):**

- **Database:** `DATABASE_URL` (pooled, runtime), `DATABASE_DIRECT_URL` (direct, DDL/migrations),
  `PAYLOAD_DB_PUSH` (local-only schema sync; must be unset/false in deployed environments)
- **Payload core:** `PAYLOAD_SECRET`
- **Seed data:** `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ENGINE_TOKEN` (optional, pins a
  deterministic local engine token)
- **Media (Cloudflare R2, S3-compatible):** `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY` — omit all four to fall back to local-disk media in dev (not viable on
  serverless; required in deployed environments).
- **Media straight from R2:** `R2_PUBLIC_BASE_URL` (optional; **not set in production as of
  29-09-26**) — the bucket's public custom domain, not `r2.dev` (planned:
  `https://img.apcgmedia.com`, a subdomain of the dedicated domain `apcgmedia.com` bought at
  Cloudflare in the same account as the R2 bucket; `asiapresscentre.org` stays on Tenten DNS and
  cannot be attached to R2); a value that is not an absolute http(s) URL is ignored with
  a warning and media stays on `/api/media/file`. It is used in canonical URL form (parser `href`,
  no trailing slash; query/fragment/credentials rejected) and only together with the four R2 creds:
  ONE switch, `resolveR2PublicBase`, for Payload's URLs and the redirect. When on, media +
  videoMedia URLs become `<base>/<tenant-prefix>/<encodeURIComponent(filename)>` (bucket root if
  the doc has no prefix; one formula, `r2PublicUrl` in `src/lib/media-redirect.ts`), Payload stops
  serving `/api/{media,videoMedia}/file/*` (its file handler would answer an error: 500 from the
  local-disk fallback, or 403), and the catch-all API route answers those old links with a **302**
  to the same R2 object, so already-cached reader pages, newsletters and search/social indexes keep
  working (`npm run test:media-redirect`). **Order is mandatory:** attach the custom
  domain → deploy the redirect shim → set the env var + redeploy. **Rollback:** unset the env var +
  redeploy; keep the domain attached (URLs already handed out point at it). For CORS-mode consumers
  (`fetch()`, `<img crossorigin>`) the R2 domain must also send `Access-Control-Allow-Origin: *`
  (the 302's own ACAO only covers the redirect hop); note `npm run r2:cors`
  (`scripts/set-r2-cors.ts`) REPLACES the whole bucket CORS rule set, so a hand-added rule is wiped
  by the next run.
- **Hub direct image upload (merged #55, 04-11-26):** `HUB_DIRECT_UPLOAD_TENANTS` (CSV of CMS tenant slugs, exact match, read on every call, default OFF; production `gcv,wad,dtw,brief-asia,world-travel-brief` since 05-11-26), `R2_STAGING_BUCKET` (private staging bucket, production `apcg-hub-staging`, 1-day lifecycle, CORS PUT/HEAD for the hub origins; when unset or equal to `R2_BUCKET` the main bucket under `R2_STAGING_PREFIX`, default `_hub-staging/`), optional `R2_STAGING_ACCESS_KEY_ID` / `R2_STAGING_SECRET_ACCESS_KEY` (else the main R2 key pair), plus `R2_ENDPOINT`. Staging CORS: `npm run r2:cors -- --staging [--dry-run]`.
- **Signing:** `CENTRAL_SIGNING_SECRET` (HMAC for preview tokens + the outbound revalidate webhook —
  must match the *same* secret on each tenant frontend)
- **Public API CORS:** `PUBLIC_API_ALLOWED_ORIGINS` (comma-separated frontend origins)
- **Cron auth:** `CRON_SECRET` (bearer for the three `/api/cron/*` routes; unset + production = the
  route fails closed with 503, never silently opens)
- **Hub live edit (P5.4, branch-only until `apcg-cms#36` merges):** `HUB_LIVE_EDIT_TENANTS` — CSV of tenant slugs (exact match), default OFF/unset, read on every `PATCH /api/hub/articles/{id}/live` call; set ONLY by the owner on this repo's Vercel project; not in `.env.example`. A tenant not listed gets 403 `feature_disabled` before any article read.
- **Hub live body images (content-engine program `published-body-images`, P2 + P3, `apcg-cms#93` `cde5fa5`, merged 2026-12-17, TESTING, owner manual test pending):** two more switches next to `HUB_LIVE_EDIT_TENANTS`, same shape (CSV of CMS tenant slugs, exact match, NO `all`, empty/unset = OFF, read on every call, owner sets them on this repo's Vercel project, redeploy to apply): `HUB_LIVE_BODY_MEDIA_NEW_TENANTS` (wide live edit may put a NEW same-tenant media id in a published body) and `HUB_LIVE_MEDIA_META_TENANTS` (route `PATCH /api/hub/articles/{id}/live/media/{mediaId}` edits alt/caption/credit of the live article's hero image (`heroImage`, added 2026-12-25) or of a body media, any other media is 422 `media_not_in_body`; 409 `shared_media` unless `confirmShared:true` when other articles use it). Production value of both (2026-12-17): `gcv,wad,dtw,brief-asia,world-travel-brief,gtp,vowasia,aer,abb,agr,amb,asn` (same as `HUB_LIVE_EDIT_WIDE_TENANTS`). Rollback: remove slugs and redeploy (turn the content-engine hub switches off first). Plan `process/general-plans/active/hub-live-body-images-edit_PLAN_16-12-26.md`.
- **Hub hero focal point (branch `claude/hub-hero-focal-p1`, not merged):** `HUB_FOCAL_TENANTS` — CSV of tenant slugs, exact match, read on every call, default OFF; lets the hub's `heroFocal` key write the hero media's `focalX`/`focalY` and fires the Media focal revalidate hook. Owner-set; not in `.env.example`. See `integrations/all-integrations.md` §Hero focal point.
- **Engine intake body images (draft PR #81, branch `claude/wad-body-images-p1`, not merged, 01-12-26):** `ENGINE_BODY_IMAGES_TENANTS` (CSV of tenant slugs, exact match, read on every call, default OFF; rollout starts with `wad` on Preview only), `ENGINE_BODY_IMAGES_URL_HOSTS` (CSV of exact image hosts allowed for the strict fetch; EMPTY list fails closed and logs one warning; owner sets it before enabling, the expected value for the engine's Supabase storage host is to be confirmed by the owner), `ENGINE_BODY_IMAGES_ALLOW_LOCAL` (probe-only, lets the local probe fetch from `127.0.0.1` on a non-443 port; ignored when `VERCEL_ENV` is set or `NODE_ENV=production`; NEVER set it on Vercel). Not in `.env.example`. Details: `integrations/all-integrations.md` §Engine intake body images.
- **Misc:** `PORT` (dev server port, `3508` in `.env.example`)

**npm scripts (real, from `package.json` — no `npm test`; the scoped test scripts are `test:media-redirect`, `test:single-home`, and — added since 2026-10-15 and now on `main` — `test:hub-media`, `test:hub-direct-upload`, `test:hub-pressroom`, `test:hub-live`, `test:hub-p56`):**

| Script | What it does |
|---|---|
| `npm run dev` | `next dev --turbopack -p 3508` |
| `npm run build` | `payload generate:importmap && next build` |
| `npm run vercel-build` | `node scripts/migrate-prod.mjs && npm run build` — the actual Vercel build command; applies pending migrations first |
| `npm start` | `next start -p 3508` |
| `npm run lint` | `next lint` (flat config; `next.config.ts` sets `eslint.ignoreDuringBuilds: true`, so lint is a CI/manual concern, not a deploy gate) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test:media-redirect` | `tsx --test src/lib/media-redirect.test.ts` — Node's built-in `node:test`, unit tests for `src/lib/media-redirect.ts` only (R2 media URL/switch/redirect helpers); not a general test runner |
| `npm run payload` | Payload CLI passthrough |
| `npm run payload:generate-types` / `payload:generate-importmap` | Payload codegen |
| `npm run payload:migrate` / `payload:migrate:create` | apply / scaffold a migration |
| `npm run db:seed` | `tsx scripts/seed.ts` — system admin + sample tenants + taxonomy + sample engine. `SEED_INCLUDE_GTP=true` (default OFF, local DB only) adds the gtp tenant fixture; `SEED_INCLUDE_PRESSROOM=true` (default OFF) adds a brief-asia `pressroom` pillar fixture and hard-refuses any non-local `DATABASE_URL` (seed re-upserts fixtures and has run against prod; the prod row is created by `audit:add-pressroom`, never by a re-seed) |
| `npm run audit:add-pressroom` | `tsx scripts/audit/add-pressroom-pillar.ts` — OWNER-RUN; NOT used for production (the row was created by hand in /admin), kept for fresh environments; dry run by default, `--apply` creates the brief-asia `pressroom` pillar; non-local DB needs `--confirm-host=<exact host>` AND a TTY (`scripts/lib/local-db-guard.ts`); idempotent, never overwrites |
| `npm run audit:add-gtp-taxonomy` | `tsx scripts/audit/add-gtp-taxonomy.ts` — OWNER-RUN only (gate G17; RUN 13-10-26 against production, 40 rows created), creates the gtp pillars/sub-sections/tags/authors/newsletters from `scripts/lib/gtp-taxonomy.ts`; the gtp tenant itself is created by hand in /admin; idempotency re-run not yet done |
| `npm run probe:gtp` | `tsx scripts/gtp-probe.ts` — LOCAL disposable Postgres probe of the gtp rules |
| `npm run migrate:gtp:{discover,export,validate-mapping,import,rewrite-links,rollback,redirects,verify,fixture}` | gtp legacy-site migration CLIs (`scripts/migrate/*-gtp*.ts`); see `scripts/migrate/GTP-LEGACY.md` and `docs/12-migration.md`; proven only on a synthetic fixture so far |
| `npm run rehearse:gtp` | `bash scripts/migrate/fixtures/gtp-legacy/rehearse-gtp.sh` — scripted end-to-end rehearsal on a local legacy fixture (needs Docker or native PG16) |
| `npm run lint:migrate` / `npm run test:migrate-gtp` | eslint over `scripts/migrate`; `tsx --test scripts/migrate/lib/*.test.ts` |
| `npm run test:single-home` | `tsx --test` on 10 files (rule module, hook, local-db guard incl. its 27-URL table, gtp/vowasia/aer/agr/amb/abb taxonomy, central-db-name guard), 365 tests (05-11-26); no DB, no network |
| `npm run test:hub-media` | `tsx --test` on 3 files (`hub-media-validate`, `media-create`, `hub-author-media-token`), 113 tests (05-11-26; 100 on 2026-10-15); P5.3 + direct-path cases, on `main` |
| `npm run test:hub-direct-upload` | `tsx --test` on 4 files (`hub-direct-upload-{pure,core}`, `hub-taxonomy-blocks`, `scripts/lib/r2-cors-rules`), 85 tests (05-11-26); hub direct image upload | `node:test`, no DB/network/R2 |
| `npm run test:hub-pressroom` | `tsx --test src/lib/hub-pressroom.test.ts`, 10 tests (05-11-26); hub may write single-home Pressroom as primary | `node:test`, fake Payload, no DB | `node:test`, no DB/network |
| `npm run test:hub-delete` | `tsx --test src/lib/hub-author-delete-core.test.ts`, 11 tests (10-11-26); hub «Xoá nháp» route `POST /api/hub/articles/{id}/delete` | `node:test`, fake Payload, no DB; a disposable-PG16 in-process check (versions, translation jobs, activity row, published refused) passed 9/9 on 10-11-26, not kept as a script |
| `npm run test:hub-live` | `tsx --test` on 2 files (`hub-author-live-pure`, `hub-author-live-core`), 27 tests (re-measured 05-11-26); P5.4, on `main` | `node:test`, no DB/network |
| `npm run test:hub-p56` | `tsx --test` on 4 files (`hub-author-preview-{pure,core}`, `hub-taxonomy-create-{pure,core}`), 127 tests (re-measured 05-11-26); P5.6, on `main` | `node:test`, no DB/network |
| `npm run probe:single-home` | `tsx scripts/single-home-probe.ts` (`-- --http` adds REST/GraphQL checks) — LOCAL DISPOSABLE Postgres only, creates and deletes rows; see `tests/all-tests.md` |
| `npm run db:status` | `tsx scripts/db-status.ts` |
| `npm run r2:cors` | `tsx scripts/set-r2-cors.ts` — required once for R2 client-side uploads to work |
| `npm run migrate:export` / `migrate:import` / `migrate:gcv-legacy` / `migrate:users` / `migrate:media` / `migrate:reader-backfill` / `migrate:author-slugs` / `migrate:sync-views` / `migrate:fix-body-uploads` | one-off cross-repo cutover/import scripts (`scripts/migrate/*.ts`) — see `docs/12-migration.md` |
| `npm run audit:gcv-export` / `audit:apply-luxury` / `audit:migrate-lifestyle` | one-off editorial audit/cleanup scripts (`scripts/audit/*.ts`) |

---

## Linting, Type-checking, and Testing

- `npm run typecheck` (`tsc --noEmit`, strict) and `npm run lint` (`next lint`) are the only two
  general automated quality commands in this repo.
- **There is still no general test framework** — no `npm test`, and no
  vitest/jest/playwright/mocha dependency anywhere in `package.json`. Do not assume one exists or
  invent a `npm test` command. The only exceptions are scoped `node:test` scripts (seven, all on `main`: the two below plus `test:hub-media`, `test:hub-direct-upload`, `test:hub-pressroom`, `test:hub-live`, `test:hub-p56`)
  (`tsx --test`, no new dependency): `npm run test:media-redirect` (`src/lib/media-redirect.ts` only) and
  `npm run test:single-home` (the single-home pillar rule, its hooks and the local-DB guard); plus the
  local-only `npm run probe:single-home` DB probe (see `tests/all-tests.md`).
- **There is no CI configuration** — `.github/` does not exist in this repo at all (confirmed
  directly, not just an empty `workflows/`). Nothing runs lint/typecheck automatically on push or PR
  today.
- **Verification pattern used in this repo's own plans**, per `process/general-plans/active/cms-cost-remediation_09-09-26/`
  (a completed, well-documented VALIDATE→EXECUTE→EVL cycle): typecheck + lint locally, then **live**
  verification against a Preview/Production deploy — curl probes against real routes, direct SQL/
  admin-panel counts, and Vercel Observability dashboard reads. Design any new validate-contract's
  test gates around this shape (typecheck/lint as the cheap automated tier; a manual/live probe tier
  for anything behavioral), not around a test-runner command that does not exist.

---

## Current Active Work

`process/general-plans/` (this repo has **no dedicated feature-folder structure** — there is no
`features` directory under `process/` on disk, everything lives here instead;
`active/` currently holds 3 task folders + 1 legacy flat plan, `completed/` holds 5 files,
`backlog/` holds 1):

| Plan | Status (at this scan) | Why it matters |
|---|---|---|
| `cms-cost-remediation_09-09-26/` | **Mid-flight, `CONDITIONAL` gate.** 4 production changes shipped and verified (relationship-population field-drop, gzip pass-through, `LIST_SELECT` hygiene); Phase 0 measurements (P1/P2b) and Phase 3 (R2 cutover) still open. | Directly relevant to any new cross-tenant read surface — it adds read volume against the same public/engine API cost surface this program is actively trying to reduce. The security findings in it (relationship-population PII leak class) are cited throughout `process/context/integrations/all-integrations.md`. |
| `article-unpublish-sync_09-09-26/` | **`COMPLETE_WITH_GAPS`**, shipped at this repo's current HEAD (`141035e`, PR #6). | Fixed the reverse `workflowStatus` sync gap on native Unpublish; the Save-Draft path remains a known, accepted gap per its own SPEC. |
| `podcast-youtube-embed_15-09-26/` | **`COMPLETE_WITH_GAPS`**, shipped. | Unrelated to the tenant/API model; noted for completeness. |
| `brief-content-type_PLAN_20-08-26.md` (legacy flat shape, Vietnamese-language — see **Open Questions**) | Marked code-complete as of 20-08-26; a cross-repo dependent plan (`dtw-web`) referenced. | Superseded in spirit by the `contentType` field now present in `Articles`/`src/lib/constants.ts` — treat as historical, verify against current code before relying on it. |

None of the above were modified by this context-generation pass. Read the task folder directly for
current status before resuming any of them; this table is a snapshot from 2026-09-23.

---

## References and Key Files

**Product/architecture/ops narrative** (`docs/`, 14 files, read directly — this repo's
authoritative source for business/process questions):

`01-business-requirements.md`, `02-mvp-scope.md`, `03-roles-and-permissions.md`,
`04-modules-and-data-model.md`, `05-flows.md`, `06-architecture-and-decisions.md` (ADR-style:
shape, decisions + why, the critical invariant, security boundaries, Payload gotchas),
`07-website-management.md` (tenant provisioning), `08-content-engine-integration.md` (engine wire
contract, authoritative), `09-website-integration.md` (frontend/public-API integration),
`10-translation.md`, `11-operations.md`, `12-migration.md` (cutover runbook),
`13-acceptance-criteria.md`, `14-rollout-and-risks.md`.

**Engineering source of truth** (code over docs when they disagree):

- `payload.config.ts` — the single wiring point for collections, multi-tenant plugin, R2, locales
- `src/lib/constants.ts` — every shared enum (feature keys, roles, engine actions, article/
  translation statuses, activity events) — read this before adding a new status/role/action
  anywhere
- `src/lib/engine-auth.ts`, `src/lib/public.ts`, `src/access/helpers.ts` — the three auth surfaces
- `src/lib/scoped.ts` — mandatory tenant-scoping wrapper for machine/public DB access
- `README.md` — accurate, current quickstart (both Supabase and local-Docker paths)

---

## Open Questions / Outstanding Work

- **APCGHub P5.2–P5.6 (reconciled 2026-10-15): nothing is VERIFIED, P5.3–P5.6 are not merged.** Draft PR `apcg-cms#36` (head `5d5b28c`) carries P5.3 media, P5.4 live edit and P5.6 preview/authors/tags; the owner has not approved a merge or any live acceptance. The content-engine hub PRs `#173` (P5.2) and `#174` (P5.3–P5.6) are also unmerged; merge order if approved: CMS before hub. The stacked branch was based on `f8505b8`; on 2026-10-16 `origin/main` (`fe88bc4`, incl. vowasia and gtp-migrate work) was MERGED into it (merge commit, no rebase). `HUB_LIVE_EDIT_TENANTS` is unset (live edit OFF) and is the owner's switch. Open items: measure real per-tenant author/tag totals (O9) before using pen-name/tag creation live (soft caps 950/2,900); the five frontends' `/preview` pages are unverified; real `editor`/`marketer`/`viewer` roles and the real `apcghub-author` key (it lacked GCV in "Allowed publications" on 2026-10-07) have not been used for P5.3–P5.6; `Media.ts` `read: () => true` exposes draft image/alt publicly (R12/OQ14, undecided); preview tokens are reusable for 600 s and appear in platform request-path logs.
- **SEO title/meta migration is NOT in this repo and must not be merged casually.** The patch (`seo-migration.patch`, 34,880 B, sha256 `f445e17db998c05f6d5fa9b22b53c48f048659e5d86e35a5e1fed466443fbfb1`, adds `articles.seo_title`, `articles.seo_description`, `_articles_v.version_seo_title`, `_articles_v.version_seo_description`) lives in the content-engine repo; the owner chose to keep it there (O12 option 1, 2026-10-15). Because `payload migrate` reads the migrations FOLDER (`node_modules/payload/dist/database/migrations/readMigrationFiles.js`), a migration file in any branch merged to `main` runs as DDL at the production build even if `src/migrations/index.ts` does not list it; a PR carrying it breaks every Preview read until the columns exist in the shared DB. The public JSON would also gain two keys on both the one-article and the list endpoints, so the five frontends must be checked for strict schemas first. Applying needs the owner's verbatim approval of each SQL statement.
- **`process/context/` of this repo was behind the code before this pass:** P5.1b, P5.2, P5.3 and P5.4 had no entry. They are now in `integrations/all-integrations.md` §HUB AUTHORING P5.1b–P5.6, summarised from the route/core file headers (read in this pass) and the content-engine reports; the full check orders live in those file headers.
- **APCGHub P5.1 hub draft authoring is MERGED (apcg-cms#25, `574ed20`, 2026-10-06T02:18:18Z) and live-accepted on production (draft id 10734; public URL 404; Activity Log rows with Actor Engine `apcghub-author`).** Open: the post-merge intake regression check is PENDING (no publish attempt after the merge when last looked; confirm `cms_publish_logs` after 02:18Z is all `success`/201 before calling it clean); real `marketer`/`editor`/`viewer` roles and the write-path 403 message were not exercised live; the Activity Log `detail` JSON (`via:"hub"`) was not seen in /admin; `isHubAuthoredDoc` checks `lastEngine.hubAuthor` NOW (flag off or engine deleted ⇒ every hub draft uneditable from the hub); the owner-facing note for that case is misleading when the flag is merely off. Planned, NOT built: **P5.1b** makes `pillarSlug`/`authorId` optional on create (title-only draft, by adding `draft:true` to the create call; today create validates pillar/author; PATCH stays set/change only). Operating procedure, kill-switch, rollback and probes: `process/context/integrations/all-integrations.md` §AUTHOR DRAFTS.

- **Pressroom rollout is DONE (2026-10-05): CMS PRs hieuhn09/apcg-cms#26 (single-home rule + engine block)
  and #27 (optional author) are MERGED; FE PRs hieuhn09/brief-asia-web#32-#35 are the companion work
  (Pressroom shows "Distributed by BriefAsia" instead of an author).** The production `pressroom` Pillars row
  was created by hand in /admin by the owner (not via `audit:add-pressroom`). The engine is blocked from
  Pressroom (Amendment 1), so nothing is taught to it. Open items: `POST /api/engine/translation` is not
  gated and can still write translated text onto an existing Pressroom article (owner decision: KEEP as is);
  engine 4xx-terminal handling of the 422 reasons is unverified (client is in content-engine); /admin Save
  Draft shows only a generic "field is invalid" toast for a rule violation (Console shows the full text);
  pre-existing `translation_jobs.article_id` is NOT NULL with `ON DELETE SET NULL`, so deleting a published
  article fails (see `database/all-database.md`); `login.json` is tracked in this repo with a
  credential-shaped `token` (expired per `exp`) — owner should `git rm` it and consider rotating the
  credential (do not open or quote the file); the admin required asterisk on the Author field is lost for
  ALL articles since #27 (field description says "Required, except for Pressroom articles."); Console
  author UI and `scripts/hub-probe.ts` were not run for #27 (static null-safety check only). Residuals:
  `integrations/all-integrations.md` §Single-home pillar rule. Plan archive:
  `process/general-plans/completed/pressroom-optional-author_05-10-26/`.
- **GCV Pressroom parity is SHIPPED (2026-10-05): apcg-cms#29 (constants `gcv` in `SINGLE_HOME_PILLARS` and
  `ENGINE_BLOCKED_PILLARS`, no migration) and hieuhn09/gcv-web#10 (display) are MERGED.** The GCV `pressroom`
  row already existed in production; GCV has no Pressroom articles yet, so the rule applies cleanly from the
  first one and the `docs/11-operations.md` violator SQL is optional. Open items (backlog
  `process/general-plans/backlog/gcv-pressroom-followups_NOTE_05-10-26.md`): `POST /api/engine/translation`
  still ungated (owner decision: keep); engine 4xx handling of the new gcv 422 unverified; /admin Save Draft
  shows a generic toast; gcv-web has only a scoped `test:single-home`; the press media-enquiries contact was
  removed with the static `/press` page; gcv-web footer link 404s until the pillar row is visible; owner
  action: `git rm` the tracked `login.json` (credential-shaped token; never open it). Plan archive:
  `process/general-plans/completed/gcv-pressroom_05-10-26/`.
- **This repo's own `CLAUDE.md` Bootstrap Guard is factually wrong about the size of the gap it
  describes.** It says a missing `process/context/all-context.md` means "the context router,
  protocol docs, and the validator suite are absent." At the start of this pass, only the context
  **router** was actually missing — `process/development-protocols/` had all 9 top-level files plus
  the 12-file `vc-system-behavior/` split, `.claude/agents/` had 15 agents (mirrored by
  `.codex/agents/`), `.claude/skills/` had 33 skills, and there were 43 validator `.mjs` scripts
  across `vc-audit-context/`/`vc-audit-vc/`/etc. — all counted directly on disk. This pass fills the
  one real gap (this file plus the `database/`, `integrations/`, `planning/`, and `tests/` context
  groups — the latter two added mid-pass once the validator itself showed 15+ existing agent/skill
  files hard-depend on `process/context/tests/all-tests.md` and `process/context/planning/`
  existing, see below) and does not touch the (already complete) protocol/agent/skill/validator
  surface. If `CLAUDE.md`'s guard text is ever revisited, it should say "the context router"
  specifically, not imply the whole harness is missing.
- **`.agents/skills` does not actually resolve to `.claude/skills`** — `validate-context-discovery.mjs`
  fails this unconditionally (not something this pass caused or could have masked; the check is not
  gated by whether `all-context.md` exists). Direct inspection confirms `.agents/skills/` is a full
  **duplicate copy** of all 33 skill folders, not a symlink, despite `CLAUDE.md`/`AGENTS.md` both
  stating "`.agents/skills/` is a symlink to `.claude/skills/`." Out of scope for this pass (fixing
  it means touching `.agents/`, which is a harness-reorganization change, not a context-generation
  one) — flagged here so it is not mistaken for something this pass introduced.
- **The context router's own validator (`validate-context-discovery.mjs`) was effectively inert
  before this pass** — most of its checks (concrete-ref existence, group-entrypoint completeness,
  stale-pattern scan of `process/context/`) are gated behind `!bareKitMode`, i.e. they only run once
  `process/context/all-context.md` exists. Running it for the first time on this repo surfaced 80+
  pre-existing dangling references from `.claude/agents/*.md`, `.codex/agents/*.toml`, and several
  `.claude/skills/*/SKILL.md`/reference files to `process/context/tests/all-tests.md` and
  `process/context/tests/`/`process/context/planning/` — every one of them was a hardcoded harness
  path assumption with nothing behind it. This pass resolved all of them by adding the `tests/` and
  `planning/` groups (both populated with real, verified content, not stubs); the only remaining
  failure after that is the pre-existing `.agents/skills` symlink issue above.
- **No general test framework and no CI** — see **Linting, Type-checking, and Testing** above
  (the only automated tests: `npm run test:media-redirect` and `npm run test:single-home`, both scoped, plus the local-DB `probe:single-home`).
  Any plan/validate-contract for this repo needs to design test gates around typecheck+lint+manual/
  live verification, not a `test` command that does not exist.
- **`R2_PUBLIC_BASE_URL` documentation gap — RESOLVED 29-09-26:** now in `.env.example` and in
  **Environment and Configuration** above (incl. the 302 redirect for old `/api/media/file/*`
  links). Still NOT set in production as of 29-09-26; the flip is Phase 3 of the
  `cms-cost-remediation` plan (domain → shim → env var, in that order).
- **`src/collections/Users.ts:39` (`useAsTitle:"email"`) vs `Users.ts:29-32`
  (`defaultPopulate:{name,role}`)** — a real, currently-unfixed display mismatch on populated
  `Users` relationships (e.g. an admin "Last Edited By" column may render blank/ID instead of a
  name), verified directly this pass. Documented fix (not applied): `useAsTitle:"name"`. See
  `process/context/database/all-database.md` §Known related gap.
- **UPDATED (2026-09-24) — a cross-tenant machine-read mechanism now exists, for a bounded set of
  reads.** This entry previously said no such mechanism existed; that is now stale. As of APCGHub
  P4/CMS-1 (merged) + CMS-2 (draft PR #19), `GET /api/hub/articles` (search/filter/sort),
  `GET /api/hub/tenants`, and `GET /api/hub/taxonomy` read across every tenant a single
  `ContentEngines.hubRead` token is allowed to see, in one authenticated call each. Cross-tenant
  **write** still does not exist anywhere in this codebase except (2026-09-25, CMS-3) the single-article
  status route `POST /api/hub/articles/{id}/status` gated by `ContentEngines.hubWrite`. CMS-4 (2026-09-25) added one more READ route, `GET /api/hub/articles/{id}?tenant=` (one article in full, `hubRead` only); no other `/api/hub/*` route exists.
  Full write-up, allowlist pattern, and the D14 null-ordering fix:
  `process/context/integrations/all-integrations.md` §Cross-tenant reads (see the EXTENDED
  2026-09-24/CMS-2 subsection for the current state — do not stop reading at the original gap
  description, which is now historical framing for how this got built, not current fact).
- **One legacy plan (`brief-content-type_PLAN_20-08-26.md`) is written in Vietnamese**, unlike every
  other artifact this scan touched (`CLAUDE.md`, all `process/development-protocols/*.md`, all
  `.claude/skills/*/SKILL.md`, and every plan from `09-09-26` onward are English). This context file
  and its two groups were written in English to match the repo's current, live convention — treat
  the one Vietnamese file as historical, not as evidence the convention is mixed today.
- **RESOLVED (2026-09-24, `cms-context-tenant-slugs-stale`) — the tenant slug set named above was
  wrong.** It said `briefasia`/`wtb`; the actual production `publicationId` values (confirmed by the
  content-engine intake clients that send them —
  `content-engine admin/src/lib/briefasia-intake-client.ts:184`,
  `wtb-intake-client.ts:177` — and independently by a live CMS-2 probe against a local seed) are
  **`gcv`, `wad`, `dtw`, `brief-asia`, `world-travel-brief`**. `database/all-database.md` has been
  corrected to match. This was a real, previously-undetected drift between this context file and
  what the intake clients actually send — verify against the live intake code, not this file's prior
  wording, if this ever needs re-confirming. Still not independently re-verified against a live
  `payload.find({collection:'tenants'})` in this repo's own database (only against the calling
  clients + a local seed) — confirm via the Console's tenant list or a direct query before relying on
  it for anything requiring 100% certainty of the *current* live set (tenants can be added/removed).

---

## Scan Metadata

- Generated: 2026-09-23
- Repo HEAD: `141035e86cf9207bd9ee92dd7c52435e806e435d` (branch `claude/apcghub-console-build-fc4ojc`, = `origin/main`, working tree clean before this pass)
- Mode: Full Scan (`process/context/all-context.md` did not exist before this pass; `process/context/`
  held only `generated-skills-catalog.json`)
- Package manager: npm
- Scope note: this pass ran `vc-generate-context` targeted at the missing context router, per
  explicit instruction — it deliberately did not run full `vc-setup` (the protocol/agent/skill/
  validator surface was already complete; see **Open Questions**). Scope grew from "root + 2
  groups" to "root + 4 groups" mid-pass once `validate-context-discovery.mjs` empirically showed the
  `tests/` and `planning/` groups are hard dependencies of existing agent/skill files, not optional
  extras — see **Open Questions**.
