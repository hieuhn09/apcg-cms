---
name: context:all-integrations
description: "API surface (public/engine/cron/preview), the two independent auth mechanisms (human session vs machine bearer), activity logging, and the cross-tenant read gap relevant to any new hub/bridge work — integrations context group entrypoint"
keywords: api, auth, authentication, direct upload, sign, register, staging, R2_STAGING_BUCKET, HUB_DIRECT_UPLOAD_TENANTS, presign, authorization, engine, content-engine, intake, translation, bearer token, read token, tenant, cross-tenant, multi-tenant, public api, cron, preview, revalidate, webhook, activity log, console, apcghub, hub, pillar, single-home, pressroom, 422, hubAuthor, hub author, draft, composer, P5.1, bodyMarkdown, view=edit, publish, schedule, media upload, live edit, preview, authors, tags, hubWrite, HUB_LIVE_EDIT_TENANTS, P5.2, P5.3, P5.4, P5.6
related: [context:all-database]
date: 15-10-26
metadata:
  read_when: "API contract questions, auth/authorization design, engine intake, cross-tenant read design, or anything bridging into this CMS from outside"
---

# Integrations Context

Last updated: 2026-11-10 (Hero focal point P1, branch `claude/hub-hero-focal-p1`, NOT merged, nothing run against a shared DB: closed key `heroFocal` on hub draft create/update and live edit, written on the hero MEDIA doc after the article lock commits; switch `HUB_FOCAL_TENANTS`; media responses + `edit.hero` gain `focalX`/`focalY`; guarded Media focal revalidate hook; no migration; see §HUB AUTHORING → Hero focal point) Previously: 2026-11-10 (Hub draft delete: NEW `POST /api/hub/articles/{id}/delete` (hubRead + hubAuthor), hard-deletes one never-published hub-authored draft; see the route table row; no migration) Previously: 2026-11-09 (Optional `imageCaption` engine-intake field becomes the hero Media caption, apcg-cms#65 draft, NOT merged, no migration; see §Optional imageCaption on engine intake) Previously: 2026-11-05 (Hub image upload and hub Pressroom, both MERGED and deployed: apcg-cms#55 `019c724` (+ `2e5fe28` per-format pixel caps) puts `POST /api/hub/media/sign` + `/register` on `main`, switch `HUB_DIRECT_UPLOAD_TENANTS` set in production to `gcv,wad,dtw,brief-asia,world-travel-brief` on 05-11-26, private R2 staging bucket `apcg-hub-staging` (1-day lifecycle, CORS PUT/HEAD for the hub origins), `caption` accepted on register, pillar items of `GET /api/hub/taxonomy` carry `blocked`; live use confirmed on hub Preview 04-11-26 (WAD docx, 11 images); spike A1 (R2 enforcing content-length on the presigned PUT) was not run, the HEAD + capped read + delete fallback covers it. apcg-cms#60 `a6d2780`: `isHubBlockedPillar` = engine-blocked minus `SINGLE_HOME_PILLARS`, so the hub may write Pressroom as PRIMARY pillar (author optional; sub-section/secondary/exclusive on Pressroom => 422 `single_home`), secondary rows still refuse engine-blocked pillars, engine intake unchanged; NOT yet live-accepted (owner Pressroom save from the hub pending); test script `test:hub-pressroom`. No migration in either; see §HUB AUTHORING → Direct image upload and §Single-home pillar rule) Previously: 2026-11-04 (OTW Pressroom: `dtw: ["pressroom"]` added to `SINGLE_HOME_PILLARS` and `ENGINE_BLOCKED_PILLARS`; engine intake now returns 422 `pillar not writable by engine: pressroom` for dtw create/refresh, hub authoring gets `blocked_pillar`, `/api/hub/taxonomy` reports `blocked:true`; public read API unchanged; no migration; branch `claude/lucid-wright-df7sdd`, not merged; see §Single-home pillar rule) Previously: 2026-10-28 (Hub direct image upload, hub docx import phase A, branch `claude/modest-bardeen-tsi4o5` from `main` `59a8e10`, local commits only, NOT pushed, NOT deployed, nothing run against R2/DB: new routes `POST /api/hub/media/sign` + `POST /api/hub/media/register` (hubRead + hubAuthor; OFF unless env `HUB_DIRECT_UPLOAD_TENANTS` lists the tenant; R2 staging via `R2_STAGING_BUCKET` or prefix `R2_STAGING_PREFIX`); `GET /api/hub/taxonomy` pillar items gain `blocked:boolean`; new dependency `@aws-sdk/s3-request-presigner` 3.1075.0; no migration, no new ActivityLog event; `npm run test:hub-direct-upload`; see §HUB AUTHORING → Direct image upload) Previously: 2026-10-22 (AsiaBeautyBrief `abb`, branch only, not merged: `abb: ["pressroom"]` in SINGLE_HOME_PILLARS + ENGINE_BLOCKED_PILLARS; new public read routes `GET /api/public/booths` + `/api/public/booths/{slug}` gated on the new `exhibition` feature; see §AsiaBeautyBrief booths API) Previously: 2026-10-20 (`Articles.exclusive` checkbox description and comment made tenant-neutral, apcg-cms#46 `aa0e692`, copy only, no migration; used by brief-asia and by dtw/Opentechwire (dtw-web#60); unrelated to GCV's `exclusive` pillar; see §Exclusive flag) Previously: 2026-10-15 (APCGHub P5.1b–P5.6 reconciled: P5.1b + P5.2 publish/schedule routes are on `main`; P5.3 `POST /api/hub/media`, P5.4 `PATCH /api/hub/articles/{id}/live` (env switch `HUB_LIVE_EDIT_TENANTS`), P5.6 `POST /api/hub/articles/{id}/preview`, `POST /api/hub/authors`, `POST /api/hub/tags` exist ONLY on the unmerged draft PR apcg-cms#36 (head `5d5b28c`); none is VERIFIED; see §Cross-tenant reads → HUB AUTHORING P5.1b–P5.6) Previously: 2026-10-06 (APCGHub P5.1 — hub TEXT-DRAFT author routes `POST /api/hub/articles`, `PATCH /api/hub/articles/{id}`, `GET …/{id}?view=edit`, taxonomy `kinds` extended; new flag `ContentEngines.hubAuthor` + migration `20260930_000000_add_content_engines_hub_author`; merged apcg-cms#25 `574ed20`; see §Cross-tenant reads → AUTHOR DRAFTS) Previously: 2026-10-05 (GCV Pressroom parity: `gcv: ["pressroom"]` added to `SINGLE_HOME_PILLARS`, `pressroom` added to `ENGINE_BLOCKED_PILLARS.gcv`; no migration; owner violator SQL in docs/11 is optional since GCV has no Pressroom articles; merged as apcg-cms#29 with gcv-web#10) Previously: 2026-10-05 (Amendment 1: engine blocked from brief-asia `pressroom`, gate 3b, §Single-home rewritten; earlier same day: new §Single-home pillar rule: SINGLE_HOME_PILLARS, enforcement points, intake 422 reasons, residuals). Previously: 2026-09-28 (APCGHub P4 / CMS-4b — gap `hub-id-over-int4-returns-500` FIXED on both
hub article routes: new pure helper `isHubArticleId` (`src/lib/hub-article-id.ts`) bounds the id to
Postgres `int4`, so an out-of-range id now gets the ordinary 404 `not_found` body with no log row;
new probe `--check5`; new gap `hub-int4-bound-not-generalized-beyond-hub-routes`; see the "FIXED"
notes under §Cross-tenant reads → WRITE and → READ ONE ARTICLE). Previously: 2026-09-25 (APCGHub P4 / CMS-4 EVL + review complete — `#22` draft PR open; corrected a
CMS-3 review note: an id past `int4` returns HTTP 500 on both the CMS-3 write route and the CMS-4
read route, not 404 as previously claimed; see the "Known gap" notes under §Cross-tenant reads →
WRITE and → READ ONE ARTICLE). Previously: 2026-09-25 (APCGHub P4 / CMS-3 — PR `#21` **MERGED**
into `main` at 08:32 UTC, merge commit `5b40bc9`; first hub WRITE route
`POST /api/hub/articles/{id}/status`, gated by a new `ContentEngines.hubWrite` flag; see
§Cross-tenant reads → WRITE subsection). Previously: 2026-09-25 (APCGHub P4 / CMS-4 — read route
`GET /api/hub/articles/{id}?tenant=` returning ONE article in full, body as Markdown; see
§Cross-tenant reads → READ ONE ARTICLE subsection). Previously: 2026-09-24 (APCGHub P4 / CMS-1 —
`ENGINE_ACTIONS` 3-consumer citation completed with `actions.ts:48,73`)

This is the canonical API-surface and auth context entrypoint for **apcg-cms** (Central CMS).

Use it after `process/context/all-context.md` for anything touching: what an external caller
(engine, frontend, human, or a new bridge like APCGHub) can reach, how each caller type
authenticates, and — most load-bearing for any new cross-tenant work — **what auth shape already
exists vs what does not**.

For the underlying schema those routes read/write, see `process/context/database/all-database.md`.
For the wire-level field contract of the engine intake JSON body, `docs/08-content-engine-integration.md`
is authoritative (this file summarizes and points there rather than duplicating the field list).

---

## Scope

This group covers:

- Every route under `src/app/api/` — which are public external contracts vs internal-only
- The two independent, differently-shaped auth mechanisms: human Payload session vs machine bearer
  token (engine token and per-tenant public read token are two *different* bearer schemes)
- `src/lib/engine-auth.ts`, `src/lib/public.ts`, `src/access/helpers.ts`, `src/lib/activity.ts`
- The Console's session reuse (`src/console/auth.ts`) and its `tenantScope()` cross-tenant read
  precedent — and why it does **not** generalize to machine callers today
- Preview-token minting and the per-tenant revalidation webhook

It does not cover:

- Collection/field schema detail — `process/context/database/all-database.md`
- Business rules for who is allowed to do what editorially — `docs/03-roles-and-permissions.md`
- The full engine intake JSON field-by-field contract — `docs/08-content-engine-integration.md`
  (this file gives the *shape*, not every field)

## Read When

Read this entrypoint when:

- adding, changing, or calling a route under `src/app/api/`
- deciding how a new caller (human, engine, or a new kind of bridge/hub) should authenticate
- designing anything that needs to read or write **more than one tenant** in a single logical
  operation — read the §Cross-tenant reads section below first, it is the single most
  consequential finding in this group
- debugging a 401/403/404/409/422 from any of these routes (the reason codes are enumerated below)
- working on `ActivityLog` writes/reads from a route handler or hook

## Quick Routing

- use `src/lib/engine-auth.ts` for the full machine bearer-token → engine → tenant → permission
  resolution (`authenticateEngine()`)
- use `src/lib/public.ts` for the public read-token → tenant resolution (`resolveReadToken()`), CORS,
  gzip pass-through, and the response-shaping helpers (`jsonPublic`)
- use `src/access/helpers.ts` for the human-session access-function factories
  (`readOwnTenants`, `createInWritableTenants`, `updateEditorialContent`, …) and the
  `TenantMembership`/`CmsUser` shapes
- use `src/console/auth.ts` for how the Console reuses the Payload session and its `tenantScope()`
  all-tenants-for-a-system-admin helper
- use `docs/08-content-engine-integration.md` for the engine intake wire contract (fields, example
  payloads, registration steps)
- use `docs/09-website-integration.md` for the frontend-facing public API + preview + revalidate
  integration guide
- use `docs/10-translation.md` for the translation queue/claim/submit flow narrative
- use `process/general-plans/active/cms-cost-remediation_09-09-26/` for the production PII-leak
  findings and fixes that this API surface has already been through (relationship-population
  bypass, gzip, field-drop) — read before adding a new field to any relationship that populates
  into a public response

## Source Paths

- `process/context/integrations/all-integrations.md` (this file, the entrypoint)

No deeper `integrations/` docs exist yet. If this file grows past ~800 lines, or a sub-topic (e.g.
a full auth-flow diagram set, or a dedicated write-up once a cross-tenant bridge ships) becomes
durable and reused enough, split it out and add a routing entry here.

## Update Triggers

Update this group when:

- a new route is added under `src/app/api/`, or an existing one's auth model changes
- `authenticateEngine()` or `resolveReadToken()` change shape (e.g. if either ever gains a
  multi-tenant resolution mode)
- a new `ACTIVITY_EVENTS` value is added, or `ActivityLog` gains a consumer beyond raw admin list +
  Console stats
- **a cross-tenant read/write bridge (e.g. APCGHub) is designed or shipped** — this file's
  §Cross-tenant reads section is a snapshot of "no such mechanism exists yet"; once one does, this
  section must be rewritten to describe it, not just appended to

---

## API surface — public contract vs internal

| Route(s) | Auth | Contract status | Notes |
|---|---|---|---|
| `POST /api/engine/intake` | Engine bearer token (`authenticateEngine`, action `create_article`/`update_article`) | **External contract** — shape defined by the separate `content-engine` repo's intake clients | Idempotent (`engineDraftId`/`engineSourceUrl`), never overwrites `editedByHuman:true` (409), per-field lock list, optimistic `expectedVersion` lock. See `docs/08-content-engine-integration.md`. |
| `GET`/`POST /api/engine/translation` | Engine bearer token (action `create_translation`/`update_translation`) | **External contract** | GET lists queued jobs for the engine's tenant; POST submits a per-locale translation result. Never overwrites `approved`/`locked` translations (`PROTECTED_TRANSLATION_STATES`). |
| `POST /api/engine/intake` optional `bodyImages` field (2026-12-01, draft PR #81, NOT merged) | Same engine bearer as intake, PLUS tenant in `ENGINE_BODY_IMAGES_TENANTS` (default OFF: the field is ignored byte-identically) | **External contract** (consumer: content-engine wad multi-image program P2/P3) | Optional additive field on the existing route, no new route; see §Engine intake body images below. |
| `POST /api/engine/articles/hero` (2026-11-10, branch `claude/engine-hero-replace`, NOT merged) | Engine bearer (`authenticateEngine` with `update_article`) PLUS a manual `upload_media` check, PLUS tenant in `ENGINE_HERO_REPLACE_TENANTS` (default OFF, 403 `feature_disabled` before any article read) | **External contract** (frozen in content-engine plan `phase-5-hero-replace_PLAN_06-11-26.md`; consumer: content-engine `npm run media:replace`) | Swaps ONLY `heroImage` of one article; see §Engine hero replace below and `docs/08-content-engine-integration.md` "Hero replace". |
| `GET /api/public/articles`, `/articles/[slug]`, `/tags`, `/authors`, `/cities`, `/menus`, `/site`, `/subscribers` (POST), `/views`, `/[module]` (podcasts/newsletters/corrections/wire/market/dashboards/sponsors), `/preview` | Per-tenant read token (`resolveReadToken`) | **External contract** — consumed by every live frontend | A disabled feature 404s (never an empty 200 — see `Tenants.features`). CORS via `PUBLIC_API_ALLOWED_ORIGINS`. Response gzip'd above 1 KB when the caller accepts it (`src/lib/public.ts`). `/tags` (added 22-10-26, plan `gtp-public-tags-route_21-10-26`) counts tag usage with ONE raw SQL aggregate through Payload's own pool (`src/lib/public-tags.ts`, no group-by in the Local API), published-only (`workflow_status`), tenant-guarded twice (article side AND tag side); a Payload upgrade that renames `articles_rels`/`tags`/`tags_locales` columns would surface as a 500 on this route only (`npm run probe:public-tags` catches it). **Contract (`/tags?minCount=&limit=&locale=`):** `minCount` default 1, clamped 1..1000; `limit` default 500, hard cap 2000; `locale` falls back to the tenant default then the slug; bad or repeated params never 400 (default / first value wins). Rows ordered `count DESC, slug ASC, id ASC`; response `{docs:[{slug,title,count}], totalDocs}` where `totalDocs` is the match count BEFORE the `limit` cap (so `docs.length < totalDocs` = truncated). 401 without a token, 404 when `features.articles` is off. **Consumer rule (gtp-web, `gtp-web#7`, `e2aa7b2`):** show a tag chip only if Central lists the tag at `minCount=2` (>=2 published gtp articles); fail-closed (hide ALL tag chips) on any degraded response (`docs.length != totalDocs`, bad status, entries without a string slug or numeric `count>=2`); cached 60 s with tag `articles:all`; sub-section chip unchanged. **Live check (G12, production, 23-10-26, owner-run with a temporary gtp read token, revoked and 401 confirmed):** `minCount=2&limit=2000` -> 1,206 tags (`totalDocs` 1,206); `minCount=5` -> 299; `minCount=1&limit=2000` -> 2,000 of `totalDocs` 5,037 (truncation signal works); 3 spot checks `articles?tag=<slug>&limit=1` `totalDocs` equals the tag count (aviation-safety 65, tourism-investment 3, yunnan-province 2); gzip 15,187 B vs 75,448 B; `articles`, `authors`, `site` still 200. Cross-tenant NOT checked live (local probe, 71 checks). **Residual risk:** if more than 2,000 tags reach `count>=2` (1,206 now; legacy migration run `gtp-real-3` will add articles before cutover) gtp-web hides every tag chip site-wide; a transient `/tags` failure strips chips for up to 60 s. |
| `GET /api/cron/publish-scheduled`, `/unpin-expired`, `/refresh-ai-leaderboard` | `CRON_SECRET` bearer (fail-**closed** in production if unset; open in non-production for local `curl`) | **Internal** — Vercel Cron only | Run across **all tenants** in one pass; there is no per-tenant cron entry. |
| `GET /api/preview/mint` | Payload human session (`payload.auth()`) | **Internal** — the admin "Preview" button | Verifies the signed-in user can access the article's tenant, mints a short-lived HMAC token (`signPayload`, 10 min), redirects to that tenant's own `frontendUrl`. |
| `GET /api/hub/articles` | Hub engine bearer token (`authenticateHubEngine`, requires `ContentEngines.hubRead`) | **Internal** — consumed by APCGHub in the separate `content-engine` repo | The ONLY multi-tenant machine read in this repo (APCGHub P4 / CMS-1, 2026-09-24). Read-only. Filters `workflowStatus`, never `_status`. A tenant outside the engine's grant is a 403, never a silent drop. No rate limit (see §Cross-tenant reads). |
| `GET /api/hub/article-images`, `GET /api/hub/article-images/{id}?tenant=<slug>` | Hub engine bearer token (`authenticateHubEngine`, `hubRead` only) | **Internal** — APCGHub Social › Reels (content-engine) | READ ONLY, merged apcg-cms#96 (`0f05219`), live 29-12-26. See §Cross-tenant reads → ARTICLE PICTURES. |
| `GET /api/hub/articles/{id}?tenant=<slug>` | Hub engine bearer token (`authenticateHubEngine`, `hubRead` only — no `hubWrite`) | **Internal** — consumed by APCGHub's article view page (content-engine Hub-3) | APCGHub P4 / CMS-4. ONE article, ONE tenant, every `workflowStatus` (hidden/archived included), full fields + body as Markdown (`bodyMarkdown` + `bodyState`). Never a 500 for a body problem. See §Cross-tenant reads → READ ONE ARTICLE. |
| `POST /api/hub/articles`, `PATCH /api/hub/articles/{id}`, `GET /api/hub/articles/{id}?view=edit` | Hub AUTHOR engine bearer token (`authenticateHubAuthorEngine`: `hubRead` + `hubAuthor`) | **Internal** — consumed by the APCGHub composer (content-engine P5.1) | Create / edit a TEXT draft (Markdown body in, Lexical out); never publishes. APCGHub P5.1, apcg-cms#25. See §Cross-tenant reads → AUTHOR DRAFTS. |
| `POST /api/hub/articles/{id}/publish`, `POST /api/hub/articles/{id}/schedule` | Hub WRITE engine bearer token (`authenticateHubWriteEngine`: `hubRead` + `hubWrite`) | **Internal** — APCGHub composer (content-engine P5.2) | Publish / schedule / unschedule ONE hub-authored draft; merged (`#33`, `#34`). See §HUB AUTHORING P5.1b–P5.6. |
| `POST /api/hub/articles/{id}/delete` | Hub AUTHOR engine bearer token (`hubRead` + `hubAuthor`) | **Internal** — APCGHub composer / library («Xoá nháp», 10-11-26) | PERMANENTLY delete ONE hub-authored draft that was never published. Body `{tenant, expectedVersion, actor}` (the publish body). Inside `withHubArticleLock`: main AND latest manual `workflowStatus:"draft"`, main `_status` not `published` (else 422 `not_editable`), hub-authored (422 `not_hub_authored`), `expectedVersion` (409); deletes the article's `translationJobs` first (NOT NULL + ON DELETE SET NULL FK), then the article (Payload removes its versions), `disableRevalidate`; after commit ONE ActivityLog `status_changed` draft→`deleted` with `detail {via:"hub", actor, action:"delete", slug, title}`. Media the draft uploaded is NOT deleted. 200 `{ok, id, tenant, deleted:true}`. Core `src/lib/hub-author-delete-core.ts`, tests `npm run test:hub-delete`. No migration. |
| `POST /api/hub/media`, `POST /api/hub/articles/{id}/preview`, `POST /api/hub/authors`, `POST /api/hub/tags` | Hub AUTHOR engine bearer token (`hubRead` + `hubAuthor`) | **Internal** — APCGHub composer (content-engine P5.3 / P5.6) | Image upload; signed 10-minute preview link; create a pen name / a tag. **Only on unmerged draft PR apcg-cms#36**, not deployed. See §HUB AUTHORING P5.1b–P5.6. |
| `PATCH /api/hub/articles/{id}/live` | Hub WRITE engine bearer token (`hubRead` + `hubWrite`; a key that also has `hubAuthor` is refused) | **Internal** — APCGHub composer (content-engine P5.4) | Edit a PUBLISHED hub-authored article in place; OFF unless env `HUB_LIVE_EDIT_TENANTS` lists the tenant. **Only on unmerged draft PR apcg-cms#36.** |
| `POST /api/hub/media/sign`, `POST /api/hub/media/register` | Hub AUTHOR engine bearer token (`hubRead` + `hubAuthor`) | **Internal** — APCGHub docx import (content-engine#223 `b7a4d7d0`) | Large images (≤ 20 MiB, JPEG/PNG/WebP/GIF) without a Vercel request body: `sign` returns a 300 s presigned PUT into R2 STAGING, the hub's browser PUTs, `register` re-checks and creates `media`. OFF unless env `HUB_DIRECT_UPLOAD_TENANTS` lists the tenant. **On `main` (#55 `019c724`), deployed; switch set for 5 tenants 05-11-26.** See §HUB AUTHORING → Direct image upload. |
| `/(payload)` route group | Payload's own admin session | **Framework-managed** | Payload-generated `/admin` UI + its own REST/GraphQL under `/api` — not a hand-written contract, changes with the Payload version. |
| `/(console)/console/*` | Payload human session (reused, `src/console/auth.ts`) | **Internal** — staff-only alternate admin UI | See §Cross-tenant reads — this is the one surface with an existing "see multiple tenants at once" shape, and it is human-session-only. |

**Rule of thumb:** anything under `api/public/*` or `api/engine/*` is a **cross-repo wire contract**
— changing a field name, status code, or response shape there requires coordinating with the
consuming repo(s) (the five frontend sites for `public/*`; the `content-engine` repo for
`engine/*`). Everything else (`cron/*`, `preview/*`, `(console)/*`, `(payload)/*`) is internal to
this repo and can change freely with normal review.


### Optional `imageCaption` on engine intake (2026-11-09, apcg-cms#65, draft, NOT merged)

`POST /api/engine/intake` accepts an optional string `imageCaption` next to `imageCredit`. Central stores it as the hero `Media` doc `caption` and applies NO label policy (the content engine decides the text; today `Illustrative image` for engine-sourced heroes, see content-engine `admin/src/lib/hero-label.ts`). Rules (`src/lib/intake-hero-caption.ts`): non-string or empty after trim is ignored; whitespace collapsed; capped at 200 chars; written ONLY when the hero Media doc is CREATED (refresh never touches media), default locale, like `alt`. With no caption the Media data is byte-identical to the old `{ alt, credit }` shape. The public API already returns it as `heroImage.caption`. No migration (the `Media.caption` column exists), so merging has no schema effect; note `vercel-build` runs Payload migrations on every deploy. No creditUrl field exists by owner decision (credit stays plain text). Checks: `npm run test:intake-caption` (9 tests) and `npm run probe:gtp` (64/64 against a disposable local Postgres). Field-level contract: `docs/08-content-engine-integration.md`. Gotcha: local `src/payload-types.ts` is git-ignored and can be stale, run `payload:generate-types` (needs env) before trusting typecheck.

---

### Engine hero replace (2026-11-10, media-gtp-vowasia phase 5, branch `claude/engine-hero-replace`, NOT merged, NOT VERIFIED)

`POST /api/engine/articles/hero` (`src/app/api/engine/articles/hero/route.ts` binds the real lock/reads; logic `src/lib/engine-hero-replace-core.ts`, pure parts `engine-hero-replace-pure.ts`, env reader `engine-hero-replace-switch.ts`, shared upload `engine-hero-upload.ts`). Off by default: needs BOTH `update_article` and `upload_media` on the engine (no new `ENGINE_ACTIONS` value) and the tenant in `ENGINE_HERO_REPLACE_TENANTS`. Write path: new Media (old one kept, filename `<slug>-r<sha256(replacementKey)[0:8]>.<ext>`, `alt` = default-locale title) uploaded OUTSIDE the lock, then `withHubArticleLock` + `defaultLockRow` (`FOR NO KEY UPDATE`), gate 2 (`heroGateReason`: published main needs a published latest at the same version; draft-status main incl. the legacy `_status:draft`+`workflowStatus:published` shape needs an equal latest version), non-draft `scopedUpdate` of `{heroImage}` with `context.heroSwap` (new `articleBookkeeping` exemption: no `version` bump, no `lastEngine` stamp, so `enqueueTranslations` re-queues nothing), `heroPostWriteCheck` (rollback + 409 `draft_diverged` if anything but `heroImage`/`updatedAt` moved) plus a check that the row now points at the new Media id; the write carries `context.disableRevalidate` and the signed webhook is sent once AFTER commit via `revalidateAfterCommit` (`src/hooks/revalidate.ts`), only on `replaced`, one `engine_write_accepted` row with `detail.action = "replace_hero"` (no new activity event, no migration). `ScopedUpdateArgs` gained optional `req` / `depth`. The intake create path now calls `uploadHeroLenient` (moved, behaviour pinned by tests). SSRF: https only, no userinfo, private/metadata literals and DNS answers refused, `redirect: manual`, magic-byte sniff, streamed 15 MB cap, REQUIRED exact host list `ENGINE_HERO_REPLACE_URL_HOSTS` (empty = fail closed: 403 `feature_disabled` "hero replace url hosts not configured" + `engine_action_denied` row, before any article read; review fix 10-11-26), DNS lookup bounded by the fetch timeout, `application/octet-stream`/missing type accepted when the sniff passes, decoded-header pixel cap per sniffed type (JPEG/PNG 50 MP, WebP 16.8 MP, `maxPixelsFor`; over = 422 `hero_too_large`), `invalid_hero_url` logged as `integration_error` (guard reason only, never the URL); `ENGINE_HERO_REPLACE_ALLOW_LOCAL=true` relaxes http/loopback for the local probe only (ignored with `VERCEL_ENV` or `NODE_ENV=production`). Residuals: DNS rebinding; a `_articles_v` draft insert between gate 2 and the write (same as hub-live); orphan Media when gate 2 refuses after the upload; old bytes stay public. Gotcha found by the probe: with localization + versions, Payload writes TWO `_articles_v` rows (version + snapshot) per non-draft save, for any update, not only this route. Checks: `npm run test:engine-hero`, `npm run probe:hero-replace` (HP1-HP11, plus HP12 in-process for the fail-closed host list).

### Engine intake body images (2026-12-01, content-engine wad multi-image P1, branch `claude/wad-body-images-p1`, draft PR #81, NOT merged, NOT VERIFIED)

**Placement rule (07-12-26, owner).** Every image received (max 7) is used, minus fetch/validation/budget drops; nothing is "trimmed" any more. With M plain root paragraphs, up to 0 (M <= 2), 1 (3-4), 2 (5-6) or M-1 (M >= 7, i.e. long bodies get every image, at most one per gap between paragraphs) images go inline, evenly spread and never next to an existing upload; all other successful images are appended, in array order, as a consecutive gallery after the last root child. Node ids stay keyed by input index, so a refresh with the same inputs writes an identical body. Response shape unchanged.

**Inline markers (10-12-26, PR inline body images phase 1; branch `claude/pr-inline-body-images` from `main` `3a8d529`, local commit only, NOT pushed/merged, NOT VERIFIED; plan in the content-engine repo `process/features/pr-intake/active/pr-inline-body-images_PLAN_10-12-26.md` §7).** No new switch, no migration, no new dependency.

- **Marker:** a standalone paragraph `![](body-image:N)`; N = 1-based index into the RAW request `bodyImages` array (`parseIntakeBodyImagesIndexed` keeps `rawIndex`). Regex `^!\[\]\(body-image:([A-Za-z0-9_-]{1,64})\)$` (no `m` flag), lines split on `\n` only, both neighbouring raw lines strictly empty (or start/end), outside ``` / ~~~ fences (same fence logic as `findMediaTokenLines`), duplicate key keeps the first. Scanner: `src/lib/body-image-marker.ts` (`scanIntakeMarkdown`, `cleanIntakeMarkdown`, `stripLooseBodyImageText`).
- **Always-strip (every tenant, every mode):** marker-shaped lines, any other `body-image:` text, and every line matching `MEDIA_TOKEN_RE` (`![<any alt>](cms-media:<id>)`) are removed before conversion; `readMin` is computed on the cleaned text (`bodyStep.text`); `POST /api/engine/translation` applies `cleanIntakeMarkdown` too. A body with neither scheme is passed through unchanged.
- **Marker mode** (`buildIntakeBody` → inline branch in `intake-body-images-core.ts`) needs ALL of: >= 1 valid marker, non-empty `bodyImages`, tenant in `ENGINE_BODY_IMAGES_TENANTS`, non-empty `ENGINE_BODY_IMAGES_URL_HOSTS`. Named images are fetched with the existing core (same budget), in marker order; success ⇒ line becomes `![](cms-media:<id>)`, failure/deadline ⇒ line removed; a key naming a dropped or out-of-range item ⇒ line removed, code `invalid_item`; images without a marker are not placed, code `trimmed` (plan D1). Conversion: `mediaTokenConverters(lexicalConverters(editorConfig)).toLexical` with the editor config cached per instance (`intakeBodyConverters`). Then the subset check: every upload id in the tree must be an `ok` result of THIS request (created or reused).
- **Exits:** (a) deadline ⇒ unresolved markers removed; (b) switch off / empty host list / no images ⇒ markers stripped, old rule (or plain conversion); (c) refresh decides the body lock BEFORE any conversion or fetch (`bodyStep = locked.has("body") ? null : ...`); (d) converter throws, token count mismatch, bad id or subset check fails ⇒ plain conversion of the cleaned text + old placement of the already-fetched ids (no refetch), one warn `[body-images] tenant <slug>: inline placement failed (<convert|token|id|ids>); used the auto placement instead` (no URL), `mode: "fallback"`.
- **Response / activity:** `bodyImages` and `detail.bodyImages` gain `mode: "inline" | "auto" | "fallback"` (`auto` = old rule, so existing no-marker image responses gain this one additive key; the stored body stays byte-identical). `dropped` stays `received - placed`; `invalid_item` items are not in `received`, so they appear only in `reasons`.
- **Refresh ordering change:** image fetches now run before the locked-field conflict-log writes, and a locked body is no longer converted at all.
- **Known pre-existing gaps found (not changed here):** (1) the plain converter (`markdownToLexical`) turns a legacy `![media:N]()` line into an upload node with value N, so the auto/plain path can still store an upload id the request did not fetch; marker mode catches it via fallback. (2) A refresh with ANY locked field returns 500 `The following field is invalid: Engine Value`: `EngineConflictLog.engineValue` is a `json` field and Payload `JSON.parse`-s string values, while the route stores `"[richtext]"` or the raw title string (route conflict-log line unchanged from `main`). (3) Probe check `E4` expects 4 placed for M = 8, but the 07-12-26 rule places M - 1 = 7 (stale expectation).
- **Tests:** `test:engine-body-images` 107 (17 suites; was 54) incl. `body-image-marker.test.ts` (33) and `intake-body-images-marker.test.ts` (20, real converter for inline, throwing converter for fallback); `test:hub-media` 119; `test:engine-hero` 160; `probe:body-images` 59/60 on a disposable PG16 (new cases h inline, i fallback, j strip, k engine `cms-media` line, l locked body; the one failure is the stale E4, and case l records gap (2) as INFO).
- **Owner live check (plan §7 rollout):** one marker request to ONE tenant that is in BOTH content-engine `PUBLISH_BODY_IMAGES_PUBS` and Central `ENGINE_BODY_IMAGES_TENANTS` (owner picks it), expecting `mode: "inline"`. Rollback: revert the Central PR (the engine does not send markers before phase 2).


Optional `bodyImages: [{url, credit, alt}]` (max 7) on `POST /api/engine/intake` places images inside an article body. Code: `src/lib/intake-body-images.ts` (parse, constants, filename), `intake-body-images-place.ts` (placement), `intake-body-images-core.ts` (gate, fetch, Media create/reuse, deadline; never throws), `engine-body-images-switch.ts` (env reader), `engine-hero-upload.ts` (shared strict fetch `fetchStrictImage`, also used by the hero path), wiring in `src/app/api/engine/intake/route.ts` (`maxDuration = 60`).

- **Gate:** tenant must be in `ENGINE_BODY_IMAGES_TENANTS` (default OFF; with the switch off, a request with or without the field is stored, answered and logged identically, no `detail.bodyImages`). `ENGINE_BODY_IMAGES_URL_HOSTS` is ONE exact-host list shared by every enabled tenant; an empty list fails closed (every image `invalid_url`) and logs one `[body-images] ... URL_HOSTS is empty` warning without any URL.
- **Fetch:** `validateHeroFetchUrl` then the strict core: https only, explicit port other than 443 refused (body-images path only; exempt under the probe-only `ENGINE_BODY_IMAGES_ALLOW_LOCAL`), max 5 MB, jpeg/png/webp, max 16 MP (`BODY_IMAGE_MAX_PIXELS`), at most 3 fetches in flight and never more than k Media created per call.
- **Caption (14-12-26, content-engine plan `process/features/pr-intake/active/pr-body-image-captions_PLAN_14-12-26.md`):** optional per-item `caption` (string, whitespace collapsed, trimmed, ≤ 500 `BODY_IMAGE_CAPTION_MAX`; empty/non-string ⇒ no key; over the limit ⇒ the caption is dropped, the image kept, never a 400). Stored in `Media.caption` (default locale) on create; on reuse it fills only an EMPTY caption (a later engine/hub edit does not update an already reused Media: known gap). No caption sent ⇒ Media data byte-identical to before. The readers already print `{caption} Credit: …` from the populated Media. Hub reads: `editMedia` (`edit.hero`, `edit.bodyMedia`, `edit.live.*`) gains `caption` + `credit`; the default read gains `article.bodyMedia`. Rollout: Central ignores unknown keys, so either deploy order is safe; deploy apcg-cms first.
- **Media:** filename `bodyimg-<sha256(url) first 32 hex>.<ext>`, created with `{alt, credit, prefix: tenant.slug}` (+ `caption` when sent) under the engine's `create_article` right (no separate `upload_media` check, unlike hero replace); looked up by exact filename so a retry or refresh reuses it; reuse fills only EMPTY alt/credit and never overwrites editor edits.
- **Placement:** k = min(N, floor(M/2)) where M = plain paragraphs; `upload` nodes go after evenly spread plain paragraphs, never adjacent, never inside lists or quotes; node ids are keyed on the INPUT index so a partial failure does not shift ids; node `value` is the Media id, `fields: null`. Public API depth 2 populates `url`, `alt`, `credit`; wad-web renders a `<figure>` + credit per node.
- **Create vs refresh:** create runs after `markdownToLexical`. Refresh runs after the locked-fields / 409 / 403 gates and ONLY when the body is being written; otherwise the stored body is untouched. Repeat refreshes are idempotent (same media ids, identical body JSON).
- **Deadline and failure:** whole step races a 20 s hard deadline (`BODY_IMAGES_HARD_DEADLINE_MS`); past it the original body is kept and every image is reported `budget`. An orphan Media may remain after the deadline and is reused on the next refresh. Per-image failures drop only that image; the intake itself never fails because of images.
- **Observability:** response gains `bodyImages: {placed, dropped, reasons:{code:n}, mode}` (create AND refresh; `mode` since 10-12-26, see Inline markers above) only when the step ran; the same summary (no URLs) goes into `detail.bodyImages` of the existing `engine_write_accepted` activity row. Reason codes include `invalid_url`, `budget`, `trimmed`, `invalid_item`.
- **Owner rollout order:** merge PR #81 -> set `ENGINE_BODY_IMAGES_URL_HOSTS` -> set `ENGINE_BODY_IMAGES_TENANTS=wad` on Preview only -> Redeploy -> check one test article (at least 2 images plus credit). Production stays OFF until content-engine P3. Runbook: `docs/11-operations.md` "Engine intake body images"; contract: `docs/08-content-engine-integration.md` "Body images".
- **Known gaps:** real Vercel/R2 timing unmeasured (local intake with 3 images took 338-481 ms; engine timeout is 25 s); on LOCAL disk storage Payload also renames a same-name file across tenants (shared static dir), which does not happen on R2 (see `database/all-database.md` §Media filename collisions).

## Two independent auth mechanisms (they do not share code or a resolution shape)

### 1. Human session — Payload-native, reused by both `/admin` and `/console`

Payload's own cookie-based auth (`Users` collection has `auth: {...}`, `Users.ts:33-37`).
`req.user.role` is `systemAdmin` (cross-tenant superuser, `isSystemAdmin()`) or `standard`
(tenant-scoped via the `Users.tenants[]` array the multi-tenant plugin injects — each row is
`{tenant, roles: MembershipRole[], canPublish}`, `MembershipRole ∈ {websiteAdmin, editor,
contributor}`). `src/access/helpers.ts` is the **security core**: it exposes both raw membership
lookups (`memberTenantIds`, `writableTenantIds`, `adminTenantIds`, `canPublishInTenant`) and ready
`access` function factories (`readOwnTenants`, `createInWritableTenants`, `deleteInAdminTenants`,
`updateEditorialContent`) that individual collections compose.

The Console (`src/console/auth.ts`) **reuses this exact session** — "no second auth system" per its
own docstring — and layers `tenantScope()` on top: `{all:true, ids:[]}` for a system admin (no
filter — see all tenants), otherwise `{all:false, ids:[...memberTenantIds]}`.

### 2. Machine bearer — two *different* schemes, each resolving to exactly ONE tenant per call

**Engine token** (`authenticateEngine()`, `src/lib/engine-auth.ts:46-142`): `Authorization: Bearer
<token>` → sha256 hash lookup on `ContentEngines.tokenHash` → the engine row must be `status:
active` → resolve **one** target `Tenant`, either from an explicit `publicationId` in the request
body or, only when the engine has exactly one `allowedTenants` entry, that single tenant (an engine
allowed on >1 tenant **must** pass `publicationId` or the call 400s) → the resolved tenant must be
in `allowedTenants` → the requested `action` must be in `allowedActions` → the tenant must be
`status: active`. Every failure branch calls `logActivity()` first (auth failed / tenant denied /
action denied). On success it best-effort stamps `lastSeenAt`/`lastSeenIp` on the engine row.

**Public read token** (`resolveReadToken()`, `src/lib/public.ts:129-171`): `Authorization: Bearer
<token>` → sha256 hash lookup against **`Tenants.readTokens[].tokenHash`** (a different table than
the engine token) → the matching tenant must be `active` and the token row `status !== "revoked"`.
Memoized 30s per token hash (`READ_TOKEN_TTL_MS`) — a deliberate trade-off documented in
`public.ts:92-106`: revocation is not instant, in exchange for removing an uncached tenant lookup
from every one of ~2.96M/month public requests.

**Both machine schemes resolve to exactly one tenant per authenticated call.** Neither has a
"list of tenants this credential may read" resolution mode analogous to `tenantScope()`.

---

## Cross-tenant reads — the structural gap most relevant to APCGHub/hub-style bridging

This is the single most consequential finding in this group for any work that bridges an external
console/hub into this CMS across multiple tenants at once (5 tenants, per the calling task's
framing).

**What already exists, today, verified by direct code reading:**

1. `authenticateEngine()` — machine bearer, resolves to **exactly one** `Tenant` per call. An
   engine allowed on multiple tenants makes one call per tenant (`publicationId` selects which).
   There is no "give me everything across my `allowedTenants`" mode.
2. `resolveReadToken()` — public bearer, resolves to **exactly one** `Tenant` per token, by
   construction (`src/lib/public.ts:1-10`: *"The read token implies the tenant, so callers never
   pass a tenant and cross-tenant reads are impossible by construction"*). This is a deliberate,
   load-bearing design choice for the public API, not an oversight — a reader site must never be
   able to pull another site's unpublished content by swapping a query param.
3. `tenantScope()` (`src/console/auth.ts:63-67`) — the **only** place in this codebase today that
   resolves "every tenant a caller may see" in one value (`{all:true}` for a system admin). It is
   gated on an authenticated **human Payload session**, not a bearer token, and it is consumed only
   by the Console's own Drizzle read layer (`src/console/data/stats.ts` etc. — see the `database`
   group).

**What does not exist:** any bearer-token/machine-credential shape that resolves to "N tenants in
one authenticated call." A hub/bridge that needs to read (or write) across all five tenants from a
non-interactive process cannot reuse `authenticateEngine()` or `resolveReadToken()` unmodified —
both are architecturally single-tenant-per-call. The realistic options, none of which are decided
in code today, are roughly:

- **(a) Extend `ContentEngines`** with a new capability class — e.g. an engine whose
  `allowedActions` includes a new "read" action and whose `authenticateEngine()` call is allowed to
  omit `publicationId` when the caller explicitly wants "all of `allowedTenants`" — this is a real
  code change to `engine-auth.ts`'s tenant-resolution branch (`engine-auth.ts:74-96`), not just a
  new `ContentEngines` row.
- **(b) Mint N per-tenant credentials** (either N engine tokens or N `readTokens`) and have the hub
  make N sequential/parallel calls, one per tenant — reuses existing auth unmodified, at the cost of
  N round trips and N credentials to manage/rotate.
- **(c) Model a new mechanism on `tenantScope()`** — a system-admin-scoped, human-session-adjacent
  credential (e.g. a signed service token minted for a specific admin-equivalent identity) rather
  than an engine-shaped one. Closer in spirit to the Console than to the engine intake pattern.

This is a genuine design decision for INNOVATE/PLAN, not something this scan can resolve — it is
flagged here specifically so the next agent does not assume a cross-tenant read path already exists
and start "finding" it in the wrong file.

### PARTIAL RESOLUTION (2026-09-24, APCGHub P4 / CMS-1) — articles only, read only

The gap above is **no longer total**. One cross-tenant read path now exists, and it is deliberately
narrow. Everything stated above about `authenticateEngine()`, `resolveReadToken()` and
`tenantScope()` remains true and unchanged — none of those three files was touched.

- `GET /api/hub/articles` (`src/app/api/hub/articles/route.ts`) — reads **articles** across every
  tenant in one authenticated machine call.
- `authenticateHubEngine()` (`src/lib/hub-auth.ts`) — a NEW function living beside
  `authenticateEngine()`, not a modification of it. Same credential store (`ContentEngines`), same
  bearer → sha256 → document → `status === "active"` handshake, same audit events
  (`engine_auth_failed` / `engine_action_denied` / `engine_tenant_denied`). It diverges at exactly
  two points: permission comes from a new `ContentEngines.hubRead` checkbox
  (`src/collections/ContentEngines.ts`) rather than `allowedActions`, and it resolves **every**
  active tenant in `allowedTenants` instead of demanding exactly one.
- `scopedFindMultiTenant()` (`src/lib/hub-scoped.ts`) — fans `scopedFind` out once per tenant and
  merge-sorts the union. It does NOT hand-write a `tenant: { in: [...] }` clause, because that would
  mean calling `payload.find` directly and re-implementing the filter `scoped.ts` exists to enforce.

**Which of options (a)/(b)/(c) above was taken:** essentially (a), but WITHOUT the change to
`engine-auth.ts` that option (a) assumed was unavoidable — the multi-tenant branch lives in a new
file, so the single-tenant write path keeps its invariant. The capability is also NOT a new
`ENGINE_ACTIONS` value: that array is consumed in **three** places (`src/lib/constants.ts:91-101`
type + the array itself; `ContentEngines.ts:119` Payload admin select options; and, easy to miss
with a `grep --include=*.ts` that filters out `.tsx`, the hand-written Console form —
`src/app/(console)/console/engines/engine-form.tsx:4,95` renders one checkbox per `ENGINE_ACTIONS`
value, and its submit path (`src/app/(console)/console/engines/actions.ts:48,73`,
`createEngineAction`/`updateEngineAction`) writes `allowedActions` by **replacing the whole array**
with whatever is checked) — so adding a value to `ENGINE_ACTIONS` would have both grown `/console`'s
checkbox list AND changed what every existing engine's next Console save persists. This is why CMS-1
added a dedicated `ContentEngines.hubRead` checkbox field instead (`ContentEngines.ts`) — outside
`ENGINE_ACTIONS` entirely, so it does not appear on `/console` (verified: the form lists named
`<Field>`s by hand, does not enumerate collection fields dynamically) even though it does appear on
Payload's own `/admin` (a different surface, not covered by the "don't change console" constraint).

**What is still missing** (the gap above is still the right description for all of it):

- Any cross-tenant **write**. The hub path grants read only; nothing in `hub-auth.ts` is consulted by
  any write route.
- Rate limiting. `ContentEngines.rateLimitPerMin` is declared but enforced nowhere in this repo, so
  `/api/hub/*` inherits no limit. Known gap (`cms1-hub-route-has-no-rate-limit`), not an oversight —
  and CMS-2 (below) widened the attack/cost surface this gap applies to (sequential-scan `q` search,
  `2N`-query taxonomy).

**Response safety:** each `/api/hub/*` route emits a hand-written allowlist on top of a `select`
allowlist, and never populates the `Tenants` relationship on articles — the owning tenant travels as
an internal id stamp and is emitted as a bare slug, so the `Tenants` document (which carries
`readTokens`) never enters the response path via relationship population. See §Security patterns: a
route that does its own `select`/populate owns its own output; `defaultPopulate` is not a sufficient
guarantee for it.

### EXTENDED (2026-09-24, APCGHub P4 / CMS-2) — search/filter on articles, plus tenants + taxonomy

CMS-2 (plan `apcg-hub-p4-cms2-hub-read-routes_PLAN_24-09-26.md` in the `content-engine` repo; code
here at `e66cf8a`+`70232a5`, PR #19 draft, not yet merged) closed most of the "still missing" list
above, reusing the CMS-1 credential (`ContentEngines.hubRead`) for all three routes rather than
adding per-route permissions.

- **`GET /api/hub/articles` extended, backward-compatible.** Added `q` (title/dek/slug substring
  search, matches `Articles.listSearchableFields`), `pillar` (CSV of slugs, resolved per-tenant to
  ids before filtering — a slug absent from a tenant's `pillars` naturally yields zero matches for
  that tenant, not a 400), `sort=-views|views` (in addition to CMS-1's `-publishedAt|publishedAt`).
  Response gains `views: number|null` and `pillar: {slug,title}|null` per article; existing fields
  are unchanged (Hub-1's consumer parses defensively and ignores unknown fields).
- **`GET /api/hub/tenants` (new).** Tenant metadata for the settings-style surfaces of a hub. Same
  3-layer allowlist discipline as articles: a `select` allowlist (`TENANT_SELECT`, `src/lib/hub-sanitize.ts`)
  narrows the DB query itself, then `sanitizeHubTenant` builds a fresh object (no spread) from only
  the allowed keys. **Never returned, by design, verified against every field on `Tenants.ts:77-294`:**
  `readTokens` (the secret this whole group exists to protect), `contact.*` (4 email fields),
  `allowedEngines` (a relationship into the secret-bearing `ContentEngines` collection),
  `autoPublishEngineDrafts`, `brand.themeTokens` (unstructured JSON — can't be allowlisted safely),
  `dashboards.*`. Upload fields (`logo`, `brand.ogImageDefault`, `seo.defaultOgImage`) are returned as
  raw numeric/string ids (`depth: 0`), never populated into Media documents — deferred to a future
  media phase. Lookup lives in a dedicated `findHubTenants(payload, ids)` helper
  (`src/lib/hub-tenants.ts`), not inline in the route: `ids.length === 0` short-circuits to `[]`
  with **no DB call** (Payload's `limit: 0` means "unlimited," not "zero," so this guard is
  load-bearing, not decorative).
- **`GET /api/hub/taxonomy` (new).** Pillars + authors across every tenant the caller's token allows.
  Explicit caps (`limit: CAP + 1` per tenant — 200 for pillars, 1000 for authors) with a `truncated`
  flag per tenant when the cap is hit; `pagination: false` is deliberately NOT used (it cannot be
  passed through `scopedFind`'s typed args, and would not bound result size anyway). Authors drop the
  `user` relationship field entirely (never allowlisted — the collection field itself,
  `Authors.ts:51-56`, links to a user account).
- **Fixed a latent ordering bug in CMS-1's own shared helper (D14).** `scopedFindMultiTenant()`
  (`src/lib/hub-scoped.ts`) issues one query per tenant and merge-sorts the union **in application
  memory**. Its original `comparatorFor` sorted `null` values to the END on both ascending and
  descending sorts. Postgres does the opposite for `DESC` (NULL FIRST is the Postgres default for
  `DESC`; Drizzle's `buildOrderBy.js` never emits an explicit `NULLS` clause, so the DB default
  governs) — so on a tenant with more null-`publishedAt` articles than fit in one page, the
  in-memory merge could silently drop that tenant's dated articles off page 1. This bug pre-dates
  CMS-2; CMS-2 found it while adding a second sort key (`views`) and fixed the shared helper for
  both callers. Fix: every route now passes an explicit sort-key array ending in `-id`/`id` (a
  globally unique tie-breaker Payload's own implicit `-createdAt` fallback is NOT — `createdAt` is
  not unique), and the merge comparator sorts multi-key with `null` FIRST on `DESC`, LAST on `ASC`,
  matching Postgres exactly. Verified red-before-fix (`actual=[15,14,13,12,11]` vs
  `expected=[33,32,31,30,29]` from a direct `payload.find` ground truth) and green-after, reproduced
  independently in EVL by reverting the helper and re-running the same fixture.
- **Empty/absent scope parameters still mean "all allowed," not "none" (D17) — a caller-side trust
  boundary, not a CMS bug.** `tenants` absent/empty = every tenant the token allows (unchanged from
  CMS-1, `hub-auth.ts:190-192`); `pillar`/`kinds` absent/empty = no filter, matching what a caller
  who forgot to set a filter would expect. Every route's docblock states this explicitly. **Any new
  caller (a hub, a console) MUST treat an accidentally-empty scope value as a bug in itself and
  refuse to send the request** — do not rely on this API to reject it. Hub-1 already learned this the
  hard way (its own empty-tenant guard, `hub-cms-client.ts`); it is now a named gap
  (`cms2-empty-param-means-all-hub2-must-guard`) for whatever calls `/tenants` and `/taxonomy` next.
- **Two known project-level decisions this pass did NOT change:** (1) whether a `publishedAt: null`
  article should be excluded from a caller's "published" view is left to the caller — CMS-2 returns
  DB order faithfully (now correctly, see D14); the project decided (2026-09-24) that the *consuming*
  hub should carve nulls into a separate "no publish date yet" bucket rather than asking this API for
  a `publishedAt IS NOT NULL` filter. (2) `q` uses Payload's `contains` operator, which lowers to
  Postgres `ILIKE '%...%'` with **no automatic escaping of `%`/`_`/`\`** (verified directly in
  `@payloadcms/drizzle/dist/queries/sanitizeQueryValue.js` and `parseParams.js` — neither escapes).
  The route escapes `\` → `%` → `_` itself before the value reaches Payload; any other `/api/hub/*`
  (or `/api/public/*`) route adding a `contains`/`like` filter on user input needs the same escaping
  — it is NOT provided by the framework.

**Still missing after CMS-2:** cross-tenant read of anything besides articles/tenants/pillars/authors
(media, translations, sub-sections, stats); cross-tenant write (unchanged); rate limiting
(unchanged, now a bigger surface — see above). Live-traffic verification of all three routes is
blocked on the project owner minting a hub credential — as of this pass, `/api/hub/*` has never been
called outside a local Docker Postgres harness and a clean-clone `vercel-build`.

### WRITE (2026-09-25, APCGHub P4 / CMS-3) — one article's status, one tenant, one call

`POST /api/hub/articles/{id}/status` (`src/app/api/hub/articles/[id]/status/route.ts`) is the first
and only hub route that writes. It changes ONE article's `workflowStatus` and nothing else:

- **Two operations only** (`src/lib/hub-transition.ts`, pure): "Ẩn"/hide = `published → archived`;
  "Đăng lại"/republish = `hidden → published` and `archived → published`. Every other pair → 422
  `invalid_transition`. Hide writes `archived` (not `hidden`) on purpose: since apcg-cms PR #20,
  `syncNativePublish` revives a `hidden` article when a human clicks Publish/Publish changes in
  `/admin`, but deliberately not an `archived` one — so a hub-hidden article stays hidden until
  someone republishes it on purpose (owner decision 25-09-26; pinned by `--check3` AC23 with a
  naturally-`hidden` control case).
- **Auth = `hubRead` handshake + a new `ContentEngines.hubWrite` checkbox** (`src/lib/hub-write-auth.ts`,
  `authenticateHubWriteEngine()` → reuses `authenticateHubEngine()`, then `hubWrite === true`,
  strict: the column is nullable like `hub_read`, NULL/false/absent all 403 + `engine_action_denied`
  log with `action:'hub_write'`). `hub-auth.ts` is untouched and still READ ONLY. A key with only
  `hubRead` can never write.
- **Tenant = exactly one, named in the body, required non-empty BEFORE any lookup**
  (`resolveHubWriteTenant`); it deliberately does NOT reuse `narrowHubTenants()` (empty = "all" is
  right for reads, wrong for a write). Outside the grant → 403 with `allowedTenants` (never empty).
- **Body is closed**: exactly `{tenant, to, expectedStatus, reason, actor:{email, role, id?}}`;
  any other key (top level or inside `actor`) → 400. `reason` 5–500 chars after trim.
- **Not found and "exists in another tenant" return the byte-identical 404 body** (no existence leak).
- `expectedStatus` ≠ current status → 409 with `currentStatus`. Not atomic (findByID then update —
  gap `cms3-toctou-findbyid-then-update`).
- **Write = `payload.update({data:{workflowStatus}, overrideAccess:true, context:{hubWrite:{actor,
  reason}, engineId}})`** — no `req.user`, no `_status`, no `draft`. Two shared-hook branches in
  `src/hooks/article-workflow.ts` key off `context.hubWrite`: `articleBookkeeping` returns early
  (like `translationWrite`/`systemWrite` — no `version` bump, so up-to-date translations are NOT
  re-queued on republish); `articleActivity` sets `actorType:'engine'` and puts
  `detail:{via:'hub', actor, reason}` on the ONE status row it already writes (`article_archived` /
  `article_published`). The route never calls `logActivity` for a success. `actor` is hub-asserted,
  not verified here (gap `cms3-actor-role-is-hub-asserted`; blocking `viewer` is Hub-3's job).
- **Behavior worth knowing**: republishing an article that was NEVER published before (e.g. created
  directly as `archived`) queues its first translation jobs (one per target locale, plus one
  `translation_queued` ActivityLog row each) — normal first-publication behavior of
  `enqueueTranslations`, not a hub side effect.
- Migration `20260925_000000_add_content_engines_hub_write` (hand-written, `boolean` nullable
  `DEFAULT false`, same shape and same "without it every `content-engines` query fails" warning as
  `hub_read`). Same deploy rule as CMS-1: Preview shares the Production DB but does not migrate, so
  this PR's own Preview 500s on every `content-engines` query until merge — do not verify on it.
- Verified only on a disposable PG16 (`PAYLOAD_DB_PUSH=false`, real migrations) with
  `scripts/hub-probe.ts --setup3 --out <file>` / `--check3 --in <file> [--hooks-only]` (tokens go to
  a file, never stdout) plus the unchanged CMS-1/CMS-2 regression modes. Never called against a
  deployed database; enabling `hubWrite` on the real hub key is an owner decision after merge.

**Still missing after CMS-3:** content edits from the hub, bulk writes, any write other than these
two status transitions, rate limiting (unchanged).

**FIXED 2026-09-28 (CMS-4b) — was gap `hub-id-over-int4-returns-500`.** History: the id regex
(`^[1-9][0-9]{0,15}$`) accepted shapes up to 16 digits, past `int4`; an id like `2147483648` or
`9999999999999999` reached Postgres and the route returned **HTTP 500** `internal_error` plus one
`integration_error` ActivityLog row (measured 2026-09-25 and re-measured red-first 2026-09-28 on a
disposable PG16; a prior review note claiming "still resolves 404" was wrong). Now both hub article
routes call the one pure helper `isHubArticleId` (`src/lib/hub-article-id.ts`): digits only, no
sign / leading zero / whitespace, AND `Number(id) <= 2147483647` (`PG_INT4_MAX`). Any id failing it
gets the route's ordinary byte-identical 404 `not_found` body, no ActivityLog row, and never reaches
Postgres. Check order unchanged (auth, body, tenant grant all still run first). Probe:
`scripts/hub-probe.ts --check5 --unit-only` (U1-U14) and `--check5 --in <setup4 file> --in3 <setup3
file>` (live L1-L8 against an in-range missing-id baseline). New gap
`hub-int4-bound-not-generalized-beyond-hub-routes`: no other route takes a raw numeric id from a
request today (unfiltered grep of `src/app/api`, plus the Console), but any future one should import
`isHubArticleId` instead of writing its own regex.

---

### READ ONE ARTICLE (2026-09-25, APCGHub P4 / CMS-4) — full article, one tenant, one call

`GET /api/hub/articles/{id}?tenant=<slug>` (`src/app/api/hub/articles/[id]/route.ts`) returns ONE
article in full for the hub's article view page. Read only; coexists with the CMS-3 POST at
`[id]/status` (different method, different depth).

- **Auth = `authenticateHubEngine()` unchanged — `hubRead` only.** Viewing never needs `hubWrite`;
  a read-only hub key can open the page, only the two action buttons need the write key.
- **Tenant = exactly one, `?tenant=` required and non-blank BEFORE any lookup** (400 otherwise),
  resolved with the imported pure `resolveHubWriteTenant` — never `narrowHubTenants()` (empty =
  "all"). Outside the grant → 403 + `allowedTenants` + `engine_tenant_denied` log.
- **Malformed id, missing article, article in another tenant: one byte-identical 404 body.** Id
  check = `isHubArticleId` (shape + `int4` range, shared with CMS-3; CMS-4b).
- **No `workflowStatus` filter** — hidden/archived/pending articles are returned on purpose.
- **Two barriers, like every hub read:** `HUB_ARTICLE_DETAIL_SELECT` (allowlist select,
  `src/lib/hub-article-detail-select.ts`) + `sanitizeHubArticleDetail` (fresh object, never spread).
  `findByID` runs at `depth: 2` (`HUB_ARTICLE_DETAIL_DEPTH`; body Upload nodes need ≥1,
  `resolveArticleVideo` expects 2) with `select` applied — verified to still populate body uploads,
  `heroImage` and `video`. Emitted: id, tenant.slug, title, slug, dek, workflowStatus, publishedAt,
  updatedAt, contentType, readMin, takeaways (the textarea split per line), pillar/subSection/tags
  `{slug,title}`, author/coAuthors `{name,role}`, views (NULL stays null), heroImage
  `{url,alt,caption,credit}`, video (`resolveArticleVideo`), bodyMarkdown, bodyState, and (14-12-26,
  additive) `bodyMedia: [{id,url,alt,width,height,caption,credit}]` (own-tenant body Upload media,
  distinct, tree order, `[]` when > 30; same walker `hubBodyMedia` as `edit.bodyMedia`). Never:
  lastEngine, assignedTo, lastEditedBy, translationStatus, any Tenants/Users/ContentEngines field.
- **Body → Markdown** (`src/lib/hub-article-markdown.ts`): `convertLexicalToMarkdown` with
  `editorConfigFactory.default({config})` (built once, failure not cached). `bodyState`:
  `empty` (null / no root / only empty paragraphs — converter not called), `ok`, or `error`
  (config or conversion threw; a non-empty body converted to "" — the converter SWALLOWS Lexical
  parse errors such as an unregistered node type via `console.error` and returns "", so this is
  treated as a failure, not an empty article; or the post-conversion scrub found a
  `javascript:`/`vbscript:`/non-media `data:` link target — policy HARD BLOCK). Every error is
  200 with `bodyMarkdown: ""` + one `integration_error` ActivityLog row (article id, tenant, kind,
  error NAME — no body text, no token). Relationship nodes export as `"{relationTo} relation to
  {id}"` only; `sanitizeUrl()` in the Link transformer rewrites dangerous schemes to `https://` at
  export time (the real barrier; save-time `validateUrl()` is not a security layer).
- **No ActivityLog on a successful read** (CMS-1/2 convention). No migration, no new field.
- Verified only on a disposable PG16 with `scripts/hub-probe.ts --setup4 --out <file>` /
  `--check4 --in <file> [--unit-only]` (fresh fixtures each run; tokens to a file, never stdout)
  plus the unchanged CMS-1/2/3 regression modes.

**Still unmeasured after CMS-4:** conversion cost on a long real article
(`cms4-body-conversion-cost-unmeasured`); `linkType:'internal'` links and Block nodes not tried;
the `bodyState:"error"` branch has never run on a real production article body — no DB access from
the EVL/review sessions that produced this section (gap `cms4-body-error-on-real-articles-unmeasured`,
closes when the owner opens a few real articles through the hub's article view).

**FIXED 2026-09-28 (CMS-4b, shared with CMS-3):** an id past `int4` used to return HTTP 500 + one
`integration_error` log row here too; it now returns the same byte-identical 404 body as a missing
or wrong-tenant article, no log row. See the WRITE section above for the helper and probe.

---

### ARTICLE PICTURES (2026-12-29, Social › Reels) — published articles by picture count, read only

Logic in `src/lib/hub-article-images.ts` (its docblock is the authority on what counts as a picture);
routes in `src/app/api/hub/article-images/`. Auth and tenant narrowing as `GET /api/hub/articles`;
the detail route as `/api/hub/articles/{id}`.

- List: `tenants`, `sort=quality|time` (default `quality`), `days=30|90`, `min` (default 4), `page`,
  `limit` (default 24, max 48). Only `workflow_status = 'published'`, never `_status`.
- Detail: the article's pictures in reading order (hero first, repeats once), plus `totalImages` =
  the count BEFORE unreadable media are left out of `images`, so a caller can report a gap.
- "Sharp" = short edge >= 1000 px (`SHARP_SHORT_EDGE`, echoed as `sharpShortEdge`); size only.
- The list reads every published body (no index on `body`); each call logs `ms=` / `sql=`.
  Production 29-12-26: 1.23 to 1.83 s over 12 tenants, 0.1 to 0.3 s for one, detail about 20 ms
  (gate: 3 s). No migration, no env var.

---

### AUTHOR DRAFTS (2026-10-06, APCGHub P5.1) — create + edit a TEXT draft from the hub

Merged as apcg-cms#25 (2026-10-06T02:18:18Z, merge commit `574ed20`). Answer first: the hub composer
can now create and edit **text-only drafts** in the CMS through three routes, under a **separate
credential** (a second `ContentEngines` record with `hubRead` + `hubAuthor`); nothing can publish.

| Route | Code | What it does |
|---|---|---|
| `POST /api/hub/articles` | `src/app/api/hub/articles/route.ts:72` → `handleHubDraftCreate` (`src/lib/hub-author-handlers.ts:244`) | Create ONE draft. 201 `{ok,id,tenant,slug,workflowStatus:"draft",version}` (`:324-333`). |
| `PATCH /api/hub/articles/{id}` | `src/app/api/hub/articles/[id]/route.ts:58` → `handleHubDraftUpdate` (`hub-author-handlers.ts:341`) | Edit a hub-authored draft. 200 `{…,version,changed}`; nothing changed ⇒ 200 `changed: []`, no write (`:568`). `expectedVersion` optimistic lock ⇒ 409 `version_conflict` + `currentVersion`. |
| `GET /api/hub/articles/{id}?tenant=<slug>&view=edit` | `[id]/route.ts:102,133-151`, gate in `src/lib/hub-article-edit-select.ts:156-182` | Same detail body plus an `edit` block. Any other `view` value is ignored (default response unchanged). |
| `GET /api/hub/taxonomy?kinds=` (extended) | `src/app/api/hub/taxonomy/route.ts:8-17` | New `kinds`: `subsections`, `tags`, `countries` (global, not tenant-filtered), `cities` (a tenant without `citiesMap` ⇒ empty block, `disabled:true`). Caps 500/3000/300/1000; never silently cut (`truncated`). |

- **Auth = `authenticateHubAuthorEngine`** (`src/lib/hub-author-auth.ts:35-57`): runs
  `authenticateHubEngine()` (`hubRead` handshake) then requires `engine.hubAuthor === true` (strict;
  NULL/false/absent deny) ⇒ 403 `hub author not allowed for this engine`, logged as
  `engine_action_denied` with `detail.action:"hub_author"`. Separate from `hubRead` (reads) and
  `hubWrite` (CMS-3 status route). The author record should hold `hubRead`+`hubAuthor` only (no
  `hubWrite`, no `create_article`/`update_article`) so it can neither flip a status nor use
  `/api/engine/intake`. Tenant = ONE explicit slug via `resolveHubWriteTenant`, never
  `narrowHubTenants`.
- **Flag + migration:** `ContentEngines.hubAuthor` (checkbox, default false;
  `src/collections/ContentEngines.ts:184-192`). Migration
  `src/migrations/20260930_000000_add_content_engines_hub_author.ts`: `SET LOCAL lock_timeout='5s'`;
  `ALTER TABLE content_engines ADD COLUMN IF NOT EXISTS hub_author boolean DEFAULT false`; has a
  `down` that drops the column. Hand-written, no `.json` snapshot (same reason as `hub_read` /
  `hub_write`). Applied by the production build (`scripts/migrate-prod.mjs`, production env only).
  **Hazard:** Preview shares the DB and does not migrate, so a Preview of this code fails engine/hub
  auth until the column exists (the merge applied it). **Rollback = revert the PR** (the `down`
  drops the column); no data to restore.
- **What a draft is:** created with `data._status: "draft"`, `workflowStatus: "draft"`,
  `origin: "manual"`, `editedByHuman: true`, `contentType: "article"`, `lastEngine` = the hub engine
  (`hub-author-handlers.ts:280-294`). [STALE since 2026-10-06 (P5.1b, `#32`): create now passes `draft: true`, see §HUB AUTHORING P5.1b–P5.6] The create call did NOT pass Payload's `draft: true` option
  (`:312-318`), so Payload validates required fields on create today (`pillar`, `author`). PATCH
  DOES save with `draft: true` (`:582`), which skips field-level required validation: the main table
  row stays frozen until a human publishes (plan D20 branch B), so a
  published article can never be taken down by this route. Public API stays gated on
  `workflowStatus === "published"`, so a draft is not visible (404 on the public URL).
- **Edit gate** (`editableReasonOf` + `isHubAuthoredDoc`): editable only when the MAIN row AND the
  latest draft are `origin === "manual"` and `workflowStatus === "draft"`, and the latest draft's
  `lastEngine` has `hubAuthor === true` **right now**. Otherwise `editable:false` with reason
  `origin` | `status` | `not_hub_authored`; PATCH answers 422 `not_editable` with the same reason.
- **Body contract:** Markdown in, Lexical out (`convertMarkdownToLexical` /
  `convertLexicalToMarkdown`), only `bodyMarkdown` is accepted. Check order, first failure wins
  (`src/lib/hub-author-body.ts:5-14`): size ≤ 200,000 (`too_large`) → NUL/C0/lone surrogate → trim →
  whitespace run > 256 (`ws_run`) → linear pre-checks "1b" (thresholds
  `hub-author-limits.ts:55-62`) → `![` images rejected (`image`) → dangerous-link scanner (`link` /
  `url`; any HTML entity in a link target is refused, "O1" rule, `hub-author-convert-core.ts:199`) →
  conversion in ONE `node:vm` call, guard T = 1500 ms (`too_slow`; other throws `node`) → tree caps →
  round-trip stability gate (`unstable`). Request body cap 1,000,000 bytes ⇒ 413. Closed list of 23
  `fields.*` codes (15 common + 8 body-only) in `hub-author-limits.ts:97-126`; a 422 carries one
  code per field, never free text. The hub keeps a hand-checked copy of the limits: change a value
  only with a plan supplement. `HUB_BODY_CONVERT_TIMEOUT_MS` is a smoke-test switch (clamped to T);
  never set it on Vercel.
- **Check order overall** (first failure wins; `hub-author-handlers.ts:5-30`): POST = auth →
  413 → JSON/tenant/unknown keys (400) → pure checks incl. body (422) → tenant ∈ grant (403, logged) →
  `features.articles` (403 `feature_disabled`) → references + blocked pillar (422) → conversion (422)
  → slug in use in main table OR latest draft (409 `slug_conflict`) → create. PATCH adds: id shape +
  int4 (404), latest draft AND main row in that tenant, editable gate (422), `expectedVersion` (409),
  stored-body round-trip (422 `body_not_editable`), merge rules, then a re-read of the main row right
  before the write.
- **Pillar rules interplay:** `ENGINE_BLOCKED_PILLARS` (`src/lib/hub-author-refs.ts:48`) is applied to
  the hub author too ⇒ `fields.pillarSlug = blocked_pillar` (e.g. an engine-blocked pillar that is not single-home) [CHANGED 2026-11-05, #60: the hub may write a single-home pillar such as `pressroom`/`press-room` as PRIMARY, via `isHubBlockedPillar`; secondary rows still refuse every engine-blocked pillar]; the
  single-home rule (previous section) still runs in the Articles hooks. Create currently REQUIRES
  `pillarSlug` and `authorId` [STALE since 2026-10-06: P5.1b is built and merged, see §HUB AUTHORING P5.1b–P5.6]; **P5.1b (planned, not built)** will make them optional on create
  (title-only draft) by adding `draft: true` to the create call. Payload already accepts such drafts
  with that flag (probe P-5 in the content-engine stage-0 report) and refuses them without it
  (ValidationError "Pillar, Author"); PATCH cannot clear a pillar/author (set/change
  only). Do not implement from this note.
- **Activity log** (`src/hooks/article-workflow.ts:247-306`): exactly one row per call, actor type
  `engine`, `actorEngineId` = the hub engine. Create ⇒ `article_created` with
  `detail {via:"hub", actor, action:"create"}`; edit ⇒ `human_edit` with
  `detail {via:"hub", actor, action:"update", fields:[names]}` (field NAMES only, never content;
  logs never carry `err.message`, body text or a token). Failures are not logged except tenant
  denial (`engine_tenant_denied`), auth denial and `integration_error`.
- **Operating procedure (owner):**
  1. Create the author engine record in the CMS **Console** `/console/engines/new` (the server
     generates the token with `randomBytes(24).toString("hex")` and shows it ONCE;
     `src/app/(console)/console/engines/actions.ts:39`; rotate at `/console/engines/[id]`). Do
     NOT try the `/admin` "Raw Token" field: `rawToken` is `virtual: true`
     (`ContentEngines.ts:96-98`) and Payload sanitize forces virtual fields read-only in `/admin`.
  2. Then in `/admin` → Content Engines → that record, tick **Hub Read** and **Hub Author** (the
     Console form has no hub flags and its update action never names them), and set Allowed
     publications. Put the token only in the hub's server-side env (never in chat).
  3. **Never delete or replace the record:** `Articles.lastEngine` is an FK `ON DELETE SET NULL`, so
     deleting it makes every hub draft read `not_hub_authored` (uneditable from the hub). Rotate the
     token instead.
  4. **Kill-switch:** untick **Hub Author** on the record. Writes answer 403 (`hub_author`) at once,
     and every hub draft reads `not_hub_authored` when opened. Re-ticking restores editing (proved
     live 06-10-26: save worked again after untick → re-tick).
  5. Where to look in `/admin`: article → tab **Engine contract** has Origin and Last engine; the
     **Activity Log** collection is under the **System** group. Do NOT click "Publish changes" on a
     test draft; delete test drafts last.
- **Verification (all on a disposable local Postgres, never a deployed DB):**
  `npx tsx scripts/hub-probe.ts --setup6 --out <file>` (fixtures + one 0600 token file per engine,
  tokens never printed), then with `npm run dev` up and `HUB_PROBE_BASE` pointing at it:
  `--check6 --in <file>` (every group), `--check6 --unit-only` (group U, no DB/server),
  `--check6 --hooks-only` (group H, DB only) — header `scripts/hub-probe.ts:3948-3960`; it refuses to
  run unless `DATABASE_URL` and `HUB_PROBE_BASE` are local. Error bodies are compared verbatim.
  The PR body reported the family counts 19/17/12/125/79/87/31 (CMS-1..CMS-4b checks), the
  `--check6` run as hub 134/0, `test:single-home` 181, `probe:single-home` 66/66 and 76/76 `--http`;
  those counts are from the PR, not re-run by the context pass (the probe needs a disposable DB).
- **Live acceptance 06-10-26 (production CMS, hub on a Vercel Preview):** WorldTravelBrief draft id
  10734 created (v1), edited to v4; `/admin` showed Draft / origin `manual` / last engine
  `apcghub-author`; Activity Log rows `article_created` + `human_edit` with Actor Engine
  `apcghub-author` (the `detail` JSON itself was not seen); the draft's public URL answered 404 while
  a published control answered 200; no new `publish_failed`. Not exercised live: real `marketer` /
  `editor` / `viewer` roles, the write-path 403 message. The owner's "ok" was a general confirmation.
  **Post-merge intake regression check is PENDING** (no publish attempt after the merge as of
  ~03:40Z; do not claim it clean until `cms_publish_logs` shows attempts after 02:18Z all
  `success`/201).
- **Known follow-ups (not implemented):** P5.1b (optional pillar/author on create, and a clearer
  note when Hub Author is merely switched off); `POST /api/engine/translation` can still write
  translated text onto a Pressroom article (owner: keep); `isHubAuthoredDoc` checks the flag NOW,
  not at creation time.

### HUB AUTHORING P5.1b–P5.6 (reconciled 2026-10-15) — publish, images, live edit, preview, pen names, tags

Answer first: on top of the P5.1 draft routes above, the hub family now has routes to publish/schedule
(P5.2), upload an image (P5.3), edit a PUBLISHED article (P5.4), mint a preview link and create a pen
name or a tag (P5.6). **Merged on `main`:** P5.1b (`apcg-cms#32`, `44391e1`, 2026-10-06T08:36:34Z) and the
two P5.2 routes (`#33` CMS-A advisory lock, `#34` CMS-B, merge `f8505b8`). **NOT merged:** P5.3–P5.6 exist
only on branch `claude/awesome-wright-x5iwsf` (head `5d5b28c`), draft PR `apcg-cms#36`; nothing of them
is deployed. Nothing here is `VERIFIED`: no phase of P5.2–P5.6 has had a live acceptance and there is no CI
here. The planning/evidence source is the content-engine repo
(`process/features/apcg-hub/{active,reports,backlog}/`, plans `apcg-hub-p5-{2..6}-*_PLAN_30-09-26.md`).
**Correction to the AUTHOR DRAFTS section above:** P5.1b is BUILT and merged — `POST /api/hub/articles`
now saves in Payload draft mode (`hub-author-handlers.ts:345-349`, "D6 (P5.1b)"), so a draft needs only a
title; pillar and author are validated again at publish. The "planned, not built" notes there are stale.

| Route | Phase | Credential (flags on the `ContentEngines` record) | Code | State |
|---|---|---|---|---|
| `POST /api/hub/articles/{id}/publish` | P5.2 | `hubRead` + `hubWrite` (`authenticateHubWriteEngine`) | `src/lib/hub-author-publish-core.ts` | merged (#34) |
| `POST /api/hub/articles/{id}/schedule` (also unschedule: `scheduledFor: null`) | P5.2 | `hubRead` + `hubWrite` | same file | merged (#34) |
| `POST /api/hub/media?tenant=<slug>` (multipart) | P5.3 | `hubRead` + `hubAuthor` | `src/app/api/hub/media/route.ts`, `hub-media-validate.ts`, `media-create.ts`, `hub-author-media-token.ts` | branch only |
| `PATCH /api/hub/articles/{id}/live` | P5.4 | `hubRead` + `hubWrite`; a key that ALSO has `hubAuthor` is refused (403, D14) | `src/lib/hub-author-live-core.ts`, `hub-author-live-pure.ts` | branch only; OFF unless env `HUB_LIVE_EDIT_TENANTS` lists the tenant |
| `POST /api/hub/articles/{id}/preview` | P5.6 | `hubRead` + `hubAuthor` | `hub-author-preview-core.ts`, `hub-author-preview-pure.ts` | branch only |
| `POST /api/hub/authors` | P5.6 | `hubRead` + `hubAuthor` | `hub-taxonomy-create-core.ts`, `hub-taxonomy-create-pure.ts` | branch only |
| `POST /api/hub/tags` | P5.6 | `hubRead` + `hubAuthor` | same files | branch only |
| `POST /api/hub/media/sign?tenant=<slug>`, `POST /api/hub/media/register?tenant=<slug>` | docx import A | `hubRead` + `hubAuthor` | `src/lib/hub-direct-upload-{pure,core}.ts`, `src/app/api/hub/media/{sign,register}/route.ts`, `src/lib/r2.ts` (staging) | on `main` (#55, 04-11-26); OFF unless env `HUB_DIRECT_UPLOAD_TENANTS` lists the tenant (production: `gcv,wad,dtw,brief-asia,world-travel-brief`) |

All are internal (no CORS), all return `{ok:false,status,…}` JSON with frozen bodies, and none logs a
token, a title, a name or an e-mail (error NAME/CODE only; one known leak class remains, see limits).

**P5.2 publish / schedule** (`hub-author-publish-core.ts` header). Body exactly `{tenant, expectedVersion,
actor}` (+ `scheduledFor` UTC, > now + 60 s, ≤ 365 days; unschedule adds `expectedScheduledFor`). Works
only on hub-authored manual drafts, on the SAVED latest version (the hub sends no content). One
transaction under `withHubArticleLock` (advisory lock; busy ⇒ 503 `busy` + Retry-After). Publish = a
non-draft update of `_status`, `workflowStatus`, `publishedAt = now` (the revalidate webhook fires);
schedule/unschedule write with `disableRevalidate` (no public cache change); the existing cron
`publish-scheduled` publishes when due. 422 `invalid` lists every K4/K13 field; 409 `slug_conflict`,
`version_conflict`, `schedule_conflict` (unschedule only: `due` / `changed`).

**P5.3 media upload.** multipart with a closed field set: `file`, `alt` (1–300), optional `credit` (≤ 300),
`articleId` (a hub-authored manual draft of THIS tenant), `actorRole`, optional `actorId` (never an
e-mail). Body cap 4,065,536 bytes by `Content-Length` (411 if missing, 413 before reading), file ≤
4,000,000 B, edge ≤ 4096 px and ≤ 16.8 MP, mime allowlist + magic bytes (415), JPEG SOS ≤ 64. The server
re-encodes with `sharp` (drops EXIF/GPS, keeps alpha) and stores `hub-<uuid>.<ext>`; Activity Log
`media_uploaded` without e-mail. `heroImageId` / `leadImageCaption` ride on POST/PATCH `/api/hub/articles`;
`?view=edit` gains `edit.hero`, `edit.leadImageCaption`, `edit.bodyMedia`. Body images are Markdown tokens
`![](cms-media:<id>)` alone on a root-level paragraph (strict-empty neighbouring lines). **Known limit
(R12/OQ14, undecided):** `Media.ts:43` `read: () => true`, so `GET /api/media` (and GraphQL) lists media
of every tenant to anonymous callers, including a draft's image and alt text; `Media.ts` was NOT changed.

**P5.4 live edit.** Body `{tenant, expectedVersion, actor, fields}` (15 live keys; `slug`, `heroImageId`,
`leadImageCaption` and the flags breaking/aiAssisted/sponsored/affiliate are locked ⇒ 422
`not_live_editable`). Gate: the article is published, not scheduled, hub-authored, origin `manual`, no
`engineDraftId`, and its latest draft equals the main row (else 409 `draft_diverged`). The write is a
NON-draft update with only the changed fields inside one transaction plus `FOR NO KEY UPDATE` on the row,
then a post-write comparison (D12: roll back + 409 on divergence). The revalidate webhook fires **before**
the commit (measured: a public GET during the webhook still saw the old title; accepted gap
`hub-p5-4-revalidate-before-commit`). On a translation-enabled tenant (e.g. `dtw`) one live edit bumped
the version 1 → 3 and queued 19 jobs (gap `hub-p5-4-translation-tenant-double-write`).
**Switch:** env `HUB_LIVE_EDIT_TENANTS` (CSV of CMS tenant slugs, default OFF, read on EVERY call, exact
slug match; `liveEditTenants` in `hub-author-live-pure.ts`) — set only by the owner on this repo's Vercel
project; a tenant not listed gets 403 `feature_disabled` before any article read.

**P5.6 preview mint** (`POST /api/hub/articles/{id}/preview`). Body EXACTLY `{tenant, actor}` (≤ 4,096
bytes, 413 before JSON; `actor` = `{email, role, id?}`, only RECORDED). Order: auth (401 / 403 `hubRead` /
403 `hubAuthor`) → size → JSON/shape/unknown keys (400) and `actor` (422 `fields.actor.*`) → tenant ∈ grant
(403 + `engine_tenant_denied`) → `features.articles` (403) → id shape + int4 (404) → the LATEST version
(`draft: true`) of that article in THAT tenant, any status/origin/engine (404 with the same body as an
unknown id) → tenant `frontendUrl` (409 `preview_unavailable` reason `no_frontend_url` | `bad_frontend_url`:
must be a clean https URL, or http only on localhost / 127.0.0.1 / [::1], no query/fragment/credentials)
→ slug of the latest version (409 `preview_unavailable` reason `no_slug`) → sign → 200
`{ok, id, tenant, url, expiresAt}` with `Cache-Control: no-store`. The token carries exactly `{tenant,
slug, draft: true, exp}` with TTL 600 s (a constant, never from env or request), signed by `signPayload`
with `CENTRAL_SIGNING_SECRET`; the URL is `<origin><path>/preview?token=…&slug=…` and is read by the
EXISTING verifier `/api/public/preview`. **Writes nothing** (no article change, no ActivityLog row on
success). Limits: the token is not single-use (reusable ≤ 600 s) and appears in the verifier's request
path in platform logs; an article imported without a version row mints 200 but the verifier answers 404;
whether each of the five frontends actually has a `/preview` page is UNVERIFIED.

**P5.6 pen name / tag create** (`POST /api/hub/authors`, `POST /api/hub/tags`). Same auth and the same
≤ 4,096-byte reader. Author body `{tenant, name, role?, actor}`: name NFC-normalised, 2–120 chars, closed
character class; `role` from a closed list of 9 (`Desk`, `Staff writer` (default), `Senior writer`,
`Correspondent`, `Contributing writer`, `Columnist`, `Analyst`, `Guest contributor`, `Freelance /
stringer`). Tag body `{tenant, title, actor}`: title 2–60 chars, slug derived (`tagSlugFrom`). Order after
auth/body/tenant/feature checks: LOOKUP first (author by exact name, tag by slug, in THAT tenant) ⇒ 200
`{ok:true, created:false, author|tag}` even when the tenant is full → soft cap (authors 950, tags 2,900;
409 `taxonomy_full`) → create through `scopedCreate` (tenant id always from the grant) → one `human_edit`
ActivityLog row (`detail {via:"hub", action:"author_create"|"tag_create", actor:{role,id?}, created:true}`,
no name/title/e-mail) → 201 `{ok:true, created:true, …}`. A tag create that loses a race re-reads once
(found ⇒ 200 `created:false`; else 500). Authors have no lock around find + create, so two concurrent
creates of the same name can both succeed (known gap). **Do not rely on creating pen names/tags live
until the owner measures real per-tenant totals (O9): the 950/2,900 soft caps are untested at scale and
a tenant already above them would answer `taxonomy_full` from day one.**

**Direct image upload (hub docx import phase A; built 28-10-26, merged 04-11-26 as #55 `019c724`, production switch set 05-11-26).** Content-engine plan
`process/features/apcg-hub/active/hub-docx-ai-import-pa-cms-media_PLAN_28-10-26.md` (decisions PA-1..PA-12),
spike report `process/features/apcg-hub/reports/hub-docx-ai-import-pa_REPORT_28-10-26.md` (both in the
content-engine repo). Two routes, both JSON ≤ 4,096 bytes (`Content-Length` required: 411 / 413), both
answering frozen bodies (`HUB_DIRECT_ERROR_TABLE`, `src/lib/hub-direct-upload-pure.ts`) with
`Cache-Control: no-store`. Common order: auth (401/403) → `tenant` (400) → grant (403 + `engine_tenant_denied`)
→ `features.articles` (403) → switch `HUB_DIRECT_UPLOAD_TENANTS` (403 `feature_disabled`, reason "direct upload
disabled for tenant"; CSV of CMS tenant slugs, exact match, read on every call, default OFF; the multipart
`POST /api/hub/media` never reads it) → body.
- `sign` body EXACTLY `{articleId, mime, size, actorRole, actorId?}`: mime ∈ JPEG/PNG/WebP/GIF (415), size ≤
  20,971,520 (413), `loadHubEditableArticle` (404 / 422 `not_editable`), staging configured (503
  `staging_unavailable`) → 200 `{ok, uploadId, put:{url, method:"PUT", headers:{"Content-Type"}, expiresInSec:300},
  limits:{maxBytes, maxPixels, maxEdge}, expiresAt}`. Key `<prefix><tenant>/<articleId>/<uuid>` built by the server.
  `uploadId` = `v1.<b64url JSON {t,a,k,m,s,e,n}>.<b64url HMAC-SHA256>`, key = HMAC(`PAYLOAD_SECRET`,
  "hub-direct-upload-v1") (no new secret), 900 s, stateless. Writes nothing, no ActivityLog row.
- `register` body EXACTLY `{uploadId, alt, caption?, credit?, actorRole, actorId?}`: token (422 `upload_invalid` /
  410 `upload_expired`) → token tenant = requested tenant (422) → article gate → staging (503) → token key under
  `<prefix><tenant>/<article>/` (422) → HEAD (absent 409 `object_missing`; size or Content-Type ≠ signed ⇒ object
  deleted + 422) → read with a hard cap = signed size (over ⇒ deleted + 413) → `validateMediaFile` with the direct
  limits (magic = declared mime, header size, JPEG SOS ≤ 64, edge ≤ 12,000, pixels ≤ `maxPixels`; 415 / 422 ⇒
  deleted) → alt (422 / 400), credit, caption (≤ 500, one line; 400) — a text error KEEPS the object for a retry →
  name `hub-<sha256(articleId + ":" + original bytes)[:32]>.<ext>` → same filename already in this tenant ⇒ only
  alt / caption / credit updated (absent ⇒ cleared), 200 `deduped:true`; else `createTenantMedia` with the PA-7
  ladder (JPEG/WebP q 90 → 80 → 70; PNG level 9 → long edge 4096 → 3072; > 20 MiB or past 45 s ⇒ 413) → 201 →
  staging object deleted (best effort) → ActivityLog `media_uploaded` `detail {via:"hub-direct", actor, articleId,
  deduped}`. 201/200 body = the multipart allowlist + `caption` + `deduped`. GIF: first frame only, stored as PNG.
  Replaying a used `uploadId` ⇒ 409 (staging already deleted; the hub signs again).
- Staging (`stagingConfig`): `R2_STAGING_BUCKET` (private, ≠ `R2_BUCKET`, no prefix) else the main bucket under
  `R2_STAGING_PREFIX` (default `_hub-staging/`); `R2_ENDPOINT` + `R2_STAGING_ACCESS_KEY_ID`/`R2_STAGING_SECRET_ACCESS_KEY`
  (both, else the main pair). Its own S3 client with `requestChecksumCalculation: "WHEN_REQUIRED"` (the SDK default
  puts a CRC32 of an empty body into a presigned URL; measured offline). The URL SIGNS `content-type` and
  `content-length`; whether R2 enforces them is spike A1 (owner-run, NOT run) — the HEAD + capped read + delete above
  do not depend on it. Lifecycle 1 day on the staging area is the owner's safety net. CORS: `npm run r2:cors --
  --staging [--dry-run]` (PUT/HEAD; origins = the HUB's origins).
- Limits: `HUB_DIRECT_UPLOAD_LIMITS` (20 MiB, edge 12,000) plus a PER-FORMAT pixel cap on the SNIFFED mime,
  `HUB_DIRECT_MAX_PIXELS` / `maxPixelsFor` (`2e5fe28`, decision D-A2, functions are Vercel Standard 2 GB): JPEG and
  PNG 50 MP, WebP 16.8 MP, GIF 16.8 MP (first frame, stored as PNG); `sign` returns the cap of the declared mime in
  `limits.maxPixels`, `register` applies the sniffed one. Known residuals: two
  concurrent `register` of the same bytes can both create (no unique constraint); in prefix mode staging objects sit
  in the PUBLIC main bucket until deleted.
- **Multipart route unchanged.** `POST /api/hub/media` still has its 6-field closed form, 4 MB / 16.8 MP caps and its
  frozen table; it does NOT take `caption` (only `register` does; the tests and probe `--check8` U-3 / C-1 pin the
  field list and the 201 keys). Its 201 builder moved verbatim to
  `mediaResponseBody` in `hub-media-validate.ts`.
- `GET /api/hub/taxonomy`: each pillar item has `blocked: boolean` = `isHubBlockedPillar(tenant, slug)` since
  05-11-26 (engine-blocked minus single-home, so Pressroom is `blocked:false`; before that `isEngineBlockedPillar`)
  (`markBlockedPillars`, `hub-taxonomy-blocks.ts`); probe `--check2` G-P9 key list updated.
- Tests: `npm run test:hub-direct-upload` (pure, core, taxonomy blocks, CORS rules; 85 tests, 05-11-26);
  `test:hub-media` (113) gained appended direct-path cases (old cases unchanged).
- Env (Vercel apcg-cms): `HUB_DIRECT_UPLOAD_TENANTS` (production `gcv,wad,dtw,brief-asia,world-travel-brief`),
  `R2_STAGING_BUCKET=apcg-hub-staging` (owner-created private bucket, 1-day lifecycle, CORS PUT/HEAD for the hub
  origins content-engine-navy, content-engine-apcg and the branch preview), optional `R2_STAGING_ACCESS_KEY_ID` /
  `R2_STAGING_SECRET_ACCESS_KEY`. Kill-switch: remove the tenant from `HUB_DIRECT_UPLOAD_TENANTS` (read on every call). Spikes: `scripts/hub-direct-upload-spike.ts`
  (`--a1-offline`, `--a1` owner, `--a2`, `--a4`), `scripts/hub-md-quote-hr-probe.ts` (A5, no DB).

**Hero focal point (P1, 10-11-26; branch `claude/hub-hero-focal-p1`, NOT merged, NOT deployed, NOT verified).**
Content-engine plan `process/features/apcg-hub/active/hub-hero-focal-point_PLAN_10-11-26.md` (pilot GTP).
- Closed key `heroFocal: {x, y} | null` (integers 0-100; unknown inner key ⇒ 400; bad value ⇒ 422
  `fields.heroFocal` = `type` / `required` / `out_of_range`) on `POST`/`PATCH /api/hub/articles` and as a
  live key on `PATCH …/live` (17 live keys; `heroImageId` stays `not_live_editable`). Never an article
  column, never in `changed`, no version bump: a focal-only PATCH / live edit takes the `changed: []` branch.
- Write: AFTER `withHubArticleLock` commits and only on a 2xx (`src/lib/hub-hero-focal-core.ts`): re-read the
  article (draft: latest version; live: main row), take ITS hero, check article + media tenant = this tenant,
  then `payload.update({collection:"media", data:{focalX, focalY}})` on a fresh `createLocalReq` (no
  transaction, no file). `null` ⇒ 50/50 (never NULL; 50/50 = "not set", every media is created 50/50).
  Switch on + object focal + no hero after the save ⇒ 422 `fields.heroFocal: unknown_ref` before the lock.
  Failure, or tenant not in `HUB_FOCAL_TENANTS` ⇒ same status/body + `warnings: ["hero_focal_not_applied"]`.
  No ActivityLog row (the hub logs it). Request without `heroFocal` ⇒ unchanged behaviour.
- Reads: `mediaResponseBody` (`/api/hub/media`, `register`) and `?view=edit` `edit.hero` (also `edit.live.hero`)
  add `focalX`/`focalY`; body media do not. The public API already returned `heroImage.focalX/focalY`.
- Media hook `src/hooks/media-revalidate.ts` (renamed from `media-focal-revalidate.ts` 14-12-26): ONE signed
  `{tags:["articles:all"]}` webhook on `operation=update` + a real change of `focalX`, `focalY`, `caption`,
  `credit` or `alt`, for EVERY tenant (the `HUB_FOCAL_TENANTS` gate on this hook is gone; it still gates the
  hub's `heroFocal` write); `context.disableRevalidate` skips it (the intake body-image reuse update sets it,
  the article write right after revalidates); never throws. Tests: `npm run test:media-revalidate`.
- Env (Vercel apcg-cms, owner): `HUB_FOCAL_TENANTS` (CSV of CMS tenant slugs, exact match, read on every
  call, default OFF; plan: `gtp` right after the P1 deploy). Turn off: remove the slug from the hub's
  `HUB_FOCAL_PUBS` FIRST (else every hub save carrying `heroFocal` to an old CMS is a 400), then here; Redeploy.
- Tests: `npm run test:hub-focal` (no DB). In-process check on a disposable PG16 (17/17, not kept as a script).

**Credentials and flags (summary).** `hubRead` = reads; `hubWrite` = status change (CMS-3), publish /
schedule (P5.2), live edit (P5.4); `hubAuthor` (+ `hubRead`) = drafts (P5.1/P5.1b), image upload (P5.3),
preview, pen name, tag. Keep the author key WITHOUT `hubWrite`/`create_article`/`update_article` and the
write key WITHOUT `hubAuthor` (the live route refuses a key that has both). Kill-switches: untick the
flag on the record; for live edit also unset `HUB_LIVE_EDIT_TENANTS`. Nothing here needs a migration:
P5.3–P5.6 add NO migration. The SEO title/meta fields are NOT in this repo (see §Open Questions in
`all-context.md`).

**Verification (disposable local Postgres only; see `tests/all-tests.md`).** `npm run test:hub-media`
(100), `test:hub-live` (27), `test:hub-p56` (127) — all re-run green on `5d5b28c` by the 2026-10-15
context pass; probes `hub-probe.ts --setup7/--check7` (P5.2), `--setup8/--check8` (P5.3, 99 by EVL),
`--setup9/--check9` (P5.4, 48 by EVL), `--setup10/--check10` (13/13 by EVL) and `--check11` (14/14 by EVL)
were NOT re-run by the context pass (they need a disposable DB + dev server; counts come from the
independent EVL reports in the content-engine repo). `--check10` has a hidden precondition:
`HUB_LIVE_EDIT_TENANTS=dtw,gcv,world-travel-brief,p54-hook` must be in the server's environment.

---

## Single-home pillar rule (BriefAsia Pressroom, 2026-10-05)

**Updated 2026-11-05 (hub Pressroom authoring, owner decision, apcg-cms#60 `a6d2780`, deployed):** the HUB may
write a single-home pillar (Pressroom / Press Room) as the primary pillar. `isHubBlockedPillar(tenant, pillar)`
(`src/lib/constants.ts`) = `isEngineBlockedPillar` minus the tenant's `SINGLE_HOME_PILLARS`; used by
`resolvePillar` (primary role only), the publish core and the taxonomy `blocked` flag. Author is optional there
(existing optional-author rule); sub-section, secondary sections or `exclusive` on a Pressroom article stay refused
with 422 `single_home`; secondary rows still use `isEngineBlockedPillar`. Engine intake is unchanged (still 422
`pillar not writable by engine`). Test: `npm run test:hub-pressroom` (10). Not yet live-accepted: the owner has to
save a Pressroom article from the hub.

**Optional author (05-10-26):** `Articles.author` is `required: false` + `articleAuthorValidate`
(`src/hooks/single-home-pillar.ts`): a single-home (Pressroom) article may have no author; every other
article gets Payload's stock required check ("This field is required.", non-draft saves only, as before);
unresolvable pillar or lookup error = author required (fail closed). REST/GraphQL `author` can be null
for Pressroom articles only (merged as #27). Known gap: the admin required asterisk on Author is lost for all articles.

A pillar listed in `SINGLE_HOME_PILLARS` (`src/lib/constants.ts:68`, `{ "brief-asia": ["pressroom"], gcv: ["pressroom"], gtp: ["press-room"], vowasia: ["press-room"], wad: ["pressroom"] }`,
keyed by **tenant slug + pillar slug**, beside `ENGINE_BLOCKED_PILLARS` at `:40`) owns its articles
exclusively: a code constant, **no schema field, no migration**. **Updated 2026-10-20 (WAD Pressroom
parity, owner decision, plan `process/general-plans/active/wad-pressroom_20-10-26/`):** WAD `pressroom` is
now single-home AND engine-blocked exactly like GCV (`wad: ["pressroom"]` in both maps, no migration; the
owner runs the read-only WAD violator SQL in `docs/11-operations.md` before deploy; hub authoring into WAD
pressroom now gets `blocked_pillar` via the generic `hub-author-refs.ts` check). The tests' and probe's
negative control is now a fixture-only `(world-travel-brief, pressroom)` pillar (WTB has no such row in
production). **Updated 2026-11-04 (Opentechwire/OTW Pressroom, owner decision, plan
`dtw-web/process/general-plans/active/otw-pressroom_04-11-26/`):** `dtw` `pressroom` is now single-home AND
engine-blocked like WAD (`dtw: ["pressroom"]` in both maps, no migration; the dtw `pressroom` row does NOT exist
yet in production, the owner creates it in /admin after the CMS + dtw-web deploys; read-only dtw violator SQL in
`docs/11-operations.md`). The probe creates its dtw pressroom row only in its `[DTW]` block, after the
move-into-dtw checks, so `dtw` is still pressroom-free while those run. The rule (`src/lib/single-home-pillars.ts:7-15`): V1 primary = P means no
secondary rows (a persisted duplicate of the primary counts), V2 no sub-section, V3 a secondary row = P
is refused whatever the primary is, V4 P cannot have sub-sections, V5 P's `(tenant, slug)` cannot be
renamed, moved to another tenant, or deleted in use, V6 primary = P cannot be `exclusive`. Keying is by
the **referenced pillar doc's own tenant + slug**, never client-supplied `data.tenant` (drafts skip the
required check; the multi-tenant default comes from a cookie). Messages are a frozen contract
(`ruleMessage`/`MSG`, `single-home-pillars.ts:44-54`), all starting `pillar rule:`.

**Where it is enforced** (every write path: admin incl. Save Draft, REST, GraphQL, Local API, Console,
intake, scripts):

- **Articles `beforeChange` hook `singleHomePillar`** (`src/hooks/single-home-pillar.ts:60`, registered
  first at `src/collections/Articles.ts:123`) is the real boundary — field `validate` is skipped on drafts.
  It judges the **RESULTING state** with the effective-value rule (`:65`: on `update` an absent key is
  the stored `originalDoc` value, keyed on `operation`, never `originalDoc` presence). It must NOT rely on
  Payload's backfill of absent keys, which is disabled under `req.context.isRestoringVersion` (a GraphQL
  request shares that context across `restoreVersionX` + `updateX` in one request — probed). Unchanged
  taxonomy and no `exclusive` flip to true returns with no lookups (`:85`), so status-only writers (hub,
  cron, translation write-backs) are untouched. Lookups fail closed (D-B); only the admin `filterOptions`
  fails open.
- **Fail-closed normaliser** `normalizeTaxonomy` (`single-home-pillars.ts:143`) throws on any malformed
  shape, notably `secondarySections: { $push: ... }` which Payload 3.85.1 forwards to the DB untouched.
- **Field validators** (non-draft only): `secondarySections[].pillar` (`Articles.ts:303`, hook file `:114`;
  an unchanged row id-matched to `previousValue` passes so legacy rows don't block status-only writers) and
  `SubSections.pillar` (`SubSections.ts:51`, hook file `:130`). `filterOptions` (`Articles.ts:301`, hook
  file `:148`) is UX only.
- **Pillars row guards** (`src/hooks/single-home-pillar-row-guard.ts:35,66`, wired `Pillars.ts:28-29`):
  `beforeChange` no-op unless `operation === 'update'`; blocks slug rename (ValidationError, path `slug`)
  and tenant move (APIError 400), `beforeDelete` refuses while articles (primary or secondary), sub-sections,
  newsletter `vertical` or latest draft version reference the pillar. Creating the row stays allowed.
- **Intake** (`src/app/api/engine/intake/route.ts`): two pure gates run **before** the idempotency lookup
  (so they cover create AND refresh and avoid orphan tag/author/hero writes), in this order: **3b
  engine-blocked pillar** (`isEngineBlockedPillar`, see below) then **3c single-home pre-check**
  (`checkIntakeSingleHome`). Both are logged as `integration_error`; the catch maps ONLY `pillar rule:`
  errors (`isSingleHomeRuleError`, `single-home-pillars.ts:288`) to 422, everything else keeps its 500.
- **Console** unwraps ValidationError field messages via `humanErrorMessage` (`single-home-pillars.ts:298`;
  `articles/actions.ts:84,129`, `manage/collection-actions.ts:52,69`); the Pillars delete button now shows
  a refused delete.

**Engine is blocked from Pressroom (Amendment 1, 2026-10-05; owner instruction: Pressroom takes no
content-engine articles).** `ENGINE_BLOCKED_PILLARS = { gcv: ["exclusive", "pressroom"], "brief-asia": ["pressroom"] }`
(`src/lib/constants.ts:40`; GCV `pressroom` added 05-10-26 for GCV Pressroom parity, same 422 on create and refresh); `normalizeEngineBlockedSlug` (trim + lower-case) and `isEngineBlockedPillar`
make the match case/whitespace-insensitive. Gate 3b in `intake/route.ts:156` runs after auth + tenant/pillar
resolution and BEFORE 3c and the idempotency lookup, so engine create AND refresh get 422
`pillar not writable by engine: pressroom` plus an `integration_error` row. WAD `pressroom` is blocked too
since 20-10-26; tenants not listed are unaffected. Pressroom articles are created by editors only, so "teach the engine Pressroom" and the
`autoPublishEngineDrafts`-for-Pressroom concern are moot. Rollback: remove the `brief-asia` entry (engine
writes re-enabled; the single-home rule still applies). Only `engine/intake` takes a pillar from an engine actor.

**Press-release exception (14-12-26, branch `claude/pr-pressroom-default`, NOT merged).** The owner reversed
"Pressroom takes no content-engine articles" for ONE source: press releases from the content engine's PR lane
(Email Engine packages) default to the tenant's Press Room. `isEnginePressReleaseException` (`src/lib/constants.ts`,
next to `SINGLE_HOME_PILLARS`) opens gate 3b only when the body has `pressRelease === true` AND `pillarSlug` is
EXACTLY one of the tenant's `SINGLE_HOME_PILLARS` (no second list). Gate 3c (single-home) still runs after it, so
sub-sections / secondary sections on the Press Room stay 422. Other blocked pillars (GCV `exclusive`, AGR, ASN,
VowAsia, AER) are unaffected; the hub gate (`isHubBlockedPillar`) is unchanged. Refresh never writes the pillar,
so an editor's later section change sticks. Test `npm run test:engine-press` (27). Rollout: Central first, then the
content engine (an older Central answers 422).

**Press releases have no author (15-12-26, branch `claude/pr-press-room-no-author`, NOT merged; the exception above
is on `main` via PR #90, merge `c6fc699`).** Owner rule: a PR article needs no author and normally never has one. On
the intake CREATE path, `engineIntakeAuthorStep` (`src/lib/engine-intake-author.ts`, called where the old
`if (!byline) … 400` sat) answers `resolve` for any non-empty byline (match or create the author, unchanged), `none`
for an empty byline when `isEnginePressReleaseException` holds (article created with `author` undefined ⇒ NULL; no
author lookup or create), and `refuse` (400 `missing byline (required author)`, same text) for every other empty
byline, incl. an ordinary pillar with `pressRelease: true` and the asn daily brief. The save is accepted by the
existing `articleAuthorValidate` (single-home primary ⇒ author optional); nothing else on the save path reads
`author` (hooks `syncNativePublish`/`syncNativeUnpublish`/`enforceStatusAuthority`/`singleHomePillar`/
`articleBookkeeping`/`revalidate`/`articleActivity`/`enqueueTranslations`, slug `uniqueWithinTenant`; no search
plugin). `refreshExisting` never reads the byline or writes `author`. Null-author consumers checked: public
one-article/list/refs/[module]/preview return the raw doc (no deref); hub list does not select `author`; hub detail
`person()` and edit `idOf()` are null-safe; hub publish/schedule/live `checkPublishable` exempts single-home; Console
list `author?.name ?? "—"`; Payload admin `defaultColumns` omit author. No migration (`articles.author_id` and
`_articles_v.version_author_id` were always nullable). Tests: `test:engine-press` 54 (27 new in
`engine-intake-author.test.ts`), `test:single-home` 391 (+1 engine-create case); an in-process probe on a disposable
PG16 (real route handlers, not kept as a script) passed 26/26 after, 15/26 before (old route: 400). The web apps
must render `author: null` on a Press Room article (checked separately). Rollout: Central first, then the engine
stops sending a byline for press releases (an older Central answers 400).

**`POST /api/engine/translation` is NOT gated (owner decision 2026-10-05: keep).** It takes no pillar, so it can
still write translated text onto an EXISTING brief-asia Pressroom article.

**Engine-contract 422 reasons** (mirrored in `docs/08-content-engine-integration.md`):
`pillar not writable by engine: <slug>` (above; terminal) and
`pillar rule: "<slug>" is a single-home pillar: ...` (Pressroom may carry no other `sections[]` entry, no
`subSectionSlug`/`subSectionSlugs[]`/`secondarySubSections`; no article may list `pressroom` in
`sections[]`, so the pre-check still refuses cross-posts; `secondaryPillarSlugs` is never checked). Both are
terminal: fix the payload, do not retry. Engine 4xx-terminal behaviour is UNVERIFIED (client code lives in
the content-engine repo).

The production `pressroom` Pillars row now exists (rollout merged 2026-10-05, PRs #26 and #27); the owner
created it by hand in /admin, not via `npm run audit:add-pressroom` (script and runbook in
`docs/11-operations.md` remain for fresh environments).

**Accepted residuals** (all outside the application trust boundary or by design): raw SQL / psql /
Supabase-Neon consoles bypass every hook; deleting a Tenant (systemAdmin) sets `pillars.tenant_id` NULL
before plugin cleanup, orphaning pillars so V5 never fires; FK `ON DELETE SET NULL` fires on any of
these; an authenticated hostile engine can flood 422s (`rateLimitPerMin` unenforced); hook-less windows
(the unchanged-skip persists any violation created while the hook was absent — run the read-only audit of
articles + versions referencing Pressroom before re-enabling after a rollback); a tunnelled prod DB on
`localhost` defeats any hostname guard (`scripts/lib/local-db-guard.ts:18`); a brief-asia article can point
its primary pillar at another tenant's non-single-home pillar (keyed by the referenced doc's own
`(tenant, slug)`; since 20-10-26 WAD's `pressroom` is single-home, so it no longer qualifies) — needs membership in BOTH tenants; cross-tenant pillar create ignores the access Where, so
an editor can create a `pressroom` pillar in another tenant early. Known gaps: /admin Save Draft shows only
Payload's generic "field is invalid: secondarySections" toast (rule text is in the response/field
description; Console shows it fully).

---

## AER tenant rules (Asia Economic Review, aer launch W2, 2026-10-19)

- Tenant slug `aer` (name "Asia Economic Review", domain `asiaeconomicreview.com`, web repo
  `aer-web`). `ENGINE_BLOCKED_PILLARS.aer = ["long-view", "interviews", "in-focus"]`
  (`src/lib/constants.ts`); NO `SINGLE_HOME_PILLARS` entry (the rule code reads the key with
  `?? []` / `Object.hasOwn`, so an engine-blocked tenant without a single-home entry is
  handled; pinned in `scripts/lib/aer-taxonomy.test.ts`). Blocked pillars keep sub-sections,
  secondary sections and a required author.
- Taxonomy source of truth: `scripts/lib/aer-taxonomy.ts` (6 pillars, 12 sub-sections,
  1 newsletter `weekly-review`, 4 authors, 6 tags = 29 rows); OWNER-RUN
  `npm run audit:add-aer-taxonomy` (dry run default, host + `/neondb` name guard).
- Status 19-10-26: code only, branch `claude/festive-pasteur-280l52`, not pushed; tenant,
  rows, read token and engine record `content-engine-aer` do not exist. Runbook:
  `docs/11-operations.md` "Asia Economic Review rollout".

## ASN tenant rules (Asianomist, asn launch W2, 2026-11-05)

- Tenant slug `asn` (name "Asianomist", domain `asianomist.com`, web repo `asianomist-web`).
  `ENGINE_BLOCKED_PILLARS.asn = ["the-brief", "columns", "explainers", "press-room"]`;
  `SINGLE_HOME_PILLARS.asn = ["press-room"]` (hyphenated; `pressroom` is not special for asn, pinned in
  `scripts/lib/asn-taxonomy.test.ts` and `src/lib/single-home-pillars.test.ts`). No booths, no `exhibition`
  feature, no migration.
- Taxonomy source of truth: `scripts/lib/asn-taxonomy.ts` (9 pillars, 17 sub-sections with informational
  design descriptions, 2 newsletters, 6 authors, 6 tags = 40 rows; design apostrophes written as ASCII);
  OWNER-RUN `npm run audit:add-asn-taxonomy` (dry run default, host + `/neondb` name guard). The
  content-engine asn publication runs a parity check against this file.
- Legacy import profile `scripts/migrate/network/profiles/asn.json` + mapping `mappings/asn.mapping.json`
  (FINAL, owner 05-11-26, `_provisional` empty: published only (1,435 of 1,997 rows at discovery; the old
  site still publishes, so catch-up runs follow), `economies/greater-china` -> `china`,
  `the-brief/morning-brief` -> `the-brief` with no sub-section, legacy `banking-fintech`/`wealth` subs and
  empty subs -> the pillar with no sub-section, only the 6 approved tags (a legacy tag equal to one is kept);
  bare `columns-explainers` unmapped on purpose); old site `asianomist` (id in the owner overlay), discovery
  05-11-26 (`sql/01-discover-asn.sql`, rehearsed on a disposable local PG16 05-11-26 together with 02/02p/03).
- Status 05-11-26: code only, branch `claude/happy-cori-31qi49`, not pushed; tenant, rows, read token and
  engine record `content-engine-asn` do not exist. Runbook: `docs/11-operations.md` "Asianomist rollout".

## AMB tenant rules (AsiaMaterialsBrief, amb launch W2, 2026-10-27)

- Tenant slug `amb` (name "AsiaMaterialsBrief", domain `asiamaterialsbrief.com`, web repo `amb-web`).
  `ENGINE_BLOCKED_PILLARS.amb = SINGLE_HOME_PILLARS.amb = ["press-room"]` (hyphenated; `pressroom` is
  not special for amb, pinned in `scripts/lib/amb-taxonomy.test.ts` and `src/lib/single-home-pillars.test.ts`).
  Central has NO sub-section block: the engine-side amb publication keeps the engine off
  `projects/specified` and `projects/design-voices` (`AMB_ENGINE_EXCLUDED_SUBSECTIONS`).
- Taxonomy source of truth: `scripts/lib/amb-taxonomy.ts` (6 pillars, 18 sub-sections with informational
  design descriptions, 3 newsletters, 6 authors, 6 tags = 39 rows); OWNER-RUN `npm run audit:add-amb-taxonomy`
  (dry run default, host + `/neondb` name guard; rehearsed on a disposable local PG16 27-10-26: 39 create,
  39 created, 39 exists). Tenant needs feature `exhibition` ON.
- The Exhibition reuses `booths` (abb, 20261022): four new `enum_booths_hall` values (migration
  `20261027_000000_add_amb_booth_halls`, additive, down no-op) and a per-tenant allowlist
  `BOOTH_HALLS_BY_TENANT` (`src/lib/booth-halls.ts`) enforced by the `hall` field validate
  (`src/hooks/booth-hall.ts`; another title's hall is refused, unmapped tenants allow all). AMB hall order
  (website Hall 01..06): `manufacturers`, `brands`, `design-studios`, `distributors-showrooms`, `services`,
  `country-pavilions`.
- Legacy import profile `scripts/migrate/network/profiles/amb.json` + mapping `mappings/amb.mapping.json`
  (FINAL, owner 27-10-26, `_provisional` empty: published only (252 of 440), `projects/design-voices` ->
  `projects` with no sub-section, only the 6 approved tags; `intelligence`, `exhibition`, `events-awards`
  unmapped on purpose); old site `asiamaterialsbrief` (id in the owner overlay), discovery 27-10-26.
  Booths are a separate later step (`sql/01b-inspect-amb-booths.sql`, read-only).
- Status 27-10-26: code only, branch `claude/sharp-ramanujan-6bxu4n`, not pushed; tenant, rows, read token and engine record
  `content-engine-amb` do not exist. Runbook: `docs/11-operations.md` "AsiaMaterialsBrief rollout".

## AGR tenant rules (AsiaGolfReview, agr launch W2, 2026-10-23)

- Tenant slug `agr` (name "AsiaGolfReview", domain `asiagolfreview.com`, web repo `agr-web`).
  `ENGINE_BLOCKED_PILLARS.agr = ["course-reviews", "rankings", "press-room"]`;
  `SINGLE_HOME_PILLARS.agr = ["press-room"]` (hyphenated, like gtp/vowasia; `pressroom` is
  not special for agr, pinned in `scripts/lib/agr-taxonomy.test.ts`). `course-reviews` and
  `rankings` keep sub-sections, secondary sections and a required author.
- Taxonomy source of truth: `scripts/lib/agr-taxonomy.ts` (7 pillars, 29 sub-sections,
  2 newsletters `sunday-round` / `golf-business-brief`, 5 authors, 7 tags = 50 rows);
  OWNER-RUN `npm run audit:add-agr-taxonomy` (dry run default, host + `/neondb` name guard).
- Legacy import profile `scripts/migrate/network/profiles/agr.json` + mapping
  `mappings/agr.mapping.json` (owner decisions still in `_provisional`, so `--require-final`
  refuses; `events-awards` unmapped on purpose). `categories.map` entries may carry
  `addTags` (applied by `withAddedTags`, `scripts/migrate/lib/gtp-transform.ts`).
- Status 23-10-26: code only, branch `claude/eloquent-galileo-muecfh` (stacked on the AER
  branch), not pushed; tenant, rows, read token and engine record `content-engine-agr` do not
  exist. Runbook: `docs/11-operations.md` "AsiaGolfReview rollout".

## GTP tenant rules (GlobalTravelPost, gtp-launch P1/P4, 2026-10-12)

PR hieuhn09/apcg-cms#35 MERGED (`925ba0b`). Code verified locally. Status of production steps as of 13-10-26:

- DONE: tenant `gtp` (id 7) created; G17 taxonomy script run (40 rows: 6 pillars, 20 sub-sections, 2 newsletters, 6 authors, 6 tags; 0 articles); read token minted (prefix `9f3af5e9`, label `frontend-preview`, used as CMS_READ_TOKEN by gtp-web on Vercel); engine record `content-engine-gtp` (id 5, writer, tenant gtp only, create_article + update_article, token prefix `41877086`; the Console create form has no hub-flag checkboxes, hub flags live only in /admin, so none are ticked for an intake-only engine; the full token is shown once); `frontendUrl` = https://gtp-web-lac.vercel.app.
- OPEN: idempotency re-run (expect 40 `exists`); author bios/cities; revalidate webhook (gtp-web lacks REVALIDATE_SECRET, which must equal the shared CENTRAL_SIGNING_SECRET; owner cannot read it; do NOT rotate it; until decided gtp relies on time-based ISR, each save logs a failed best-effort webhook); `frontendUrl` to https://globaltravelpost.com at cutover (P5); migration import on real data.
- Backlog: `npm ci` reports 37 vulnerabilities (pre-existing; no `npm audit fix` run).

- `src/lib/constants.ts`: `SINGLE_HOME_PILLARS.gtp = ["press-room"]` (exact hyphenated slug; same single-home enforcement and optional author as the Pressroom pillars). `ENGINE_BLOCKED_PILLARS.gtp = ["press-room"]` (the engine checks the PRIMARY pillar only). `events-awards` is NOT single-home: it keeps sub-sections, secondary sections and a required author. The other five gtp pillars (incl. `events-awards`) are engine-writable.
- **Owner decision 02-12-26 (branch `claude/gtp-events-awards-engine`, content-engine plan `gtp-events-awards-engine_PLAN_02-12-26.md` phase P1):** `events-awards` removed from `ENGINE_BLOCKED_PILLARS.gtp` (was `["press-room", "events-awards"]` since 12-10-26). The engine writes it with no sub-section; `industry-calendar` / `gtp-events` stay editor-only by convention (no Central sub-section block). `isHubBlockedPillar` derives from the same map, so the hub composer opens `events-awards` too (owner answer Q1); gtp's derived hub-blocked set is now empty (press-room is single-home, hub-writable as primary, still refused as secondary). No migration.
- Taxonomy source of truth: `scripts/lib/gtp-taxonomy.ts` (tests in `scripts/lib/gtp-taxonomy.test.ts`, now part of `test:single-home`). Production rows come ONLY from the owner script `npm run audit:add-gtp-taxonomy` (gate G17, run 13-10-26); the tenant is created by hand in /admin. `SEED_INCLUDE_GTP=true` is a local-only seed fixture guarded like the Pressroom seed.
- Migration tooling `scripts/migrate/**` (legacy GTP site to Central): discover, export, validate-mapping, import, rewrite-links, rollback, redirects, verify; run guide `scripts/migrate/GTP-LEGACY.md`, runbook `docs/12-migration.md`. Importer correctness on the real source is UNPROVEN (synthetic fixture only; owner residuals G15/C10/G53). Known: the loader stalls on about 30% of starts (root cause unknown, mitigated by watchdog and retries).
- Lexical to Markdown conversion loses tables and in-body images and merges quote cites; editors must not rely on them for gtp.
- `src/hooks/revalidate.ts` was not changed.
- Exclusive for gtp (owner decision 25-11-26): gtp uses the existing `exclusive` FLAG (brief-asia/dtw model), NOT a GCV-style `exclusive` pillar. GCV needed a pillar because its exclusive interviews had no fitting pillar and needed a single home; gtp already has homes (Business of Travel People, Destination Marketing, Experiences & Luxury sub-sections). Choose a pillar only if gtp later runs interviews outside travel/lifestyle or wants Exclusive sub-sections. See "Exclusive flag" below.

## Exclusive flag (`Articles.exclusive`, tenant-neutral since 2026-10-20)

`Articles.exclusive` is a checkbox on the article (`src/collections/Articles.ts`, near line 381), not a pillar. Since apcg-cms#46 (`aa0e692`, copy only, no migration) its admin description and code comment are tenant-neutral. It is used by brief-asia, by dtw (Opentechwire, dtw-web#60) and, since 25-11-26, by gtp (gtp-web#19, merge `cad2ed5`: `/exclusive` page, nav entry and chip), each listing it through `GET /api/public/articles?flag=exclusive`. It is unrelated to GCV's `exclusive` pillar (`SINGLE_HOME_PILLARS`/`ENGINE_BLOCKED_PILLARS.gcv`); the two share only a name. Only editors and website admins can tick it in /admin, and APCGHub can set it (`HUB_FLAG_KEYS` in `src/lib/hub-author-input.ts:42` and `HUB_LIVE_EDITABLE_FLAGS` in `src/lib/hub-author-live-pure.ts:65` both include `exclusive`); only the content-engine intake cannot set it. Single-home Pressroom articles can never be exclusive (V6). No apcg-cms code or data changed for gtp.

---

## AsiaBeautyBrief booths API (abb, 2026-10-22, branch only)

- `GET /api/public/booths?hall=&article=<articleSlug>&page=&limit=` (limit default 24, max 100,
  sort name,id) returns the Payload list envelope (`docs, totalDocs, limit, page, totalPages,
  hasNextPage, hasPrevPage, nextPage, prevPage, pagingCounter`); unknown hall/article gives the
  usual empty envelope `{docs:[],totalDocs:0,page:1,totalPages:0,hasNextPage:false}`.
- `GET /api/public/booths/{slug}` returns `{ doc }`; 404 `{ok:false,status:"not_found"}` for
  unknown/unpublished slugs and for any tenant without feature `exhibition`.
- Same read-token + CORS + `scopedFind` + depth 0 conventions as `/api/public/*`. Shapes are
  BUILT by an allowlist (`src/lib/public-booths.ts`, tests `npm run test:booths`); media are
  looked up tenant-scoped (`src/lib/public-booths-media.ts`) and reduced to url/alt/filename.
- Only `published: true` booths are public. Engines cannot write booths (no engine path; an
  engine bearer does not authenticate Payload REST). Probe: `npm run probe:abb-booths`
  (local disposable DB + running dev server).

## Security patterns already load-bearing in this API surface

Both verified in `process/general-plans/active/cms-cost-remediation_09-09-26/` and directly in code:

- **`overrideAccess: true` (used by every `scopedFind`/`scopedCreate`/`scopedUpdate` call) bypasses
  a collection's `access.read` for the outer document, but relationship *population* into another
  document is a separate mechanism (`defaultPopulate`) that is NOT bypassed.** Three collections
  currently carry an explicit `defaultPopulate` allow/deny-list specifically to stop a
  secret/PII-bearing field from leaking through a populated relationship on a public response:
  `ContentEngines` (allow-list: `name`/`engineType`/`status` — keeps `tokenHash`/`tokenPrefix`/
  `lastSeenIp` off `Articles.lastEngine`), `Users` (allow-list: `name`/`role` — keeps
  email/session/auth state off `Articles.lastEditedBy`), `Tenants` (deny-list: `{readTokens:false}`
  — keeps the hashed public-API credentials off `Articles.tenant`, which the public `[slug]` route
  populates at `depth:2`). **A new collection with a secret-bearing field, or a new relationship to
  an existing one, needs the same treatment — this is not automatic.**
- The public articles list route (`src/app/api/public/articles/route.ts:62-73`) uses an
  **exclusion-mode** `select` (`LIST_SELECT`, all keys `false`) rather than an allow-list, on
  purpose: the reader contract keeps growing fields, and an allow-list would silently drop each new
  one until a reader noticed a blank card. It excludes `body` (weight), the four `video*` fields
  (no list surface renders them), and `tenant`/`translationStatus`/`lastEngine`/`lastEditedBy`/
  `assignedTo` (internal bookkeeping, confirmed zero reader usage by a cross-repo audit). Keep this
  select in exclusion mode if extending it.
- Response bodies are gzip'd server-side (`jsonPublic()`, `src/lib/public.ts`) rather than relying
  on the edge, specifically so the compressed byte count is what Vercel bills as Fast Origin
  Transfer — a cost-driven design choice, not just a performance one.

---

## Activity logging from a route handler

Call `logActivity({payload, eventType, tenantId, actorType, ...})` (`src/lib/activity.ts`) — never
`payload.create({collection:'activityLog', ...})` directly (the collection's `access.create` is
hardcoded `false`; only `logActivity()`'s internal `overrideAccess: true` can write it).
`logActivity()` **never throws into its caller** — a logging failure must not break the real write
it is annotating, so failures are caught and logged via `payload.logger.error` instead. When adding
a new significant event to a route handler, check whether it fits an existing `ACTIVITY_EVENTS`
value (`src/lib/constants.ts:142-163`) before adding a new one.

## Revalidation (cache invalidation on the reader side)

`src/hooks/revalidate.ts` — an `afterChange`/`afterDelete` hook on tenant-scoped collections. Unlike
some sibling repos that used one global revalidate target, this resolves the **changed document's
own tenant** and POSTs an HMAC-signed webhook (`CENTRAL_SIGNING_SECRET`) to that tenant's
`frontendUrl + /api/revalidate` only. Bulk/out-of-request callers (seed, import scripts) set
`context.disableRevalidate` to avoid hammering frontends during a large import, then trigger one
explicit warm at the end.

## Preview

`GET /api/preview/mint` (human session only) → verifies tenant access → mints a 10-minute HMAC
token (`signPayload`) → redirects to `<tenant.frontendUrl>/preview?token=...&slug=...`. The
frontend then calls the **public** `GET /api/public/preview` with that token to fetch the draft — a
leaked article slug alone is not enough to view an unpublished draft, the signed token is required.
