---
name: plan:hub-live-body-images-edit
description: "Central side of the content-engine program published-body-images (P2 + P3, one PR): (1) relax the live-edit media rule D5 for wide tenants behind a new switch HUB_LIVE_BODY_MEDIA_NEW_TENANTS so a published body may carry a NEW media id of the same tenant; (2) new route PATCH /api/hub/articles/{id}/live/media/{mediaId} behind HUB_LIVE_MEDIA_META_TENANTS that updates alt/caption/credit of a media doc sitting in a published article's body and reports how many OTHER articles use it. Pointer plan: the source of truth is the content-engine umbrella."
date: 16-12-26
---
# Hub live body images: edit and add images in published articles (Central side) — PLAN (COMPLEX)

**Date**: 16-12-26
**Status**: 🧪 TESTING (updated 2026-12-21). Merged to `main` as `apcg-cms#93` (merge commit `cde5fa5`, 2026-12-17), redeployed, READY. Switches set on this repo's Vercel Production 2026-12-17: `HUB_LIVE_BODY_MEDIA_NEW_TENANTS` and `HUB_LIVE_MEDIA_META_TENANTS`, both = `gcv,wad,dtw,brief-asia,world-travel-brief,gtp,vowasia,aer,abb,agr,amb,asn` (same as `HUB_LIVE_EDIT_WIDE_TENANTS`). NOT VERIFIED: the owner has not yet run the manual test on production; plan stays in `active/`. Defaults accepted 2026-12-16: OQ14/R12 exposure, shared Media edited in place after an extra confirm, live uploads ≤ 4 MB, translations keep old images/text. History: 🔨 CODE DONE 2026-12-16 (C1 to C11, tests green, mutations red, usage SQL run on a disposable local PG 16). See «Execution results (16-12-26)».
**Complexity**: COMPLEX (changes a safety rule of the live-edit route, adds a write route on shared Media, raw SQL; one PR, two features)
**Repo / base**: `apcg-cms`, `main` HEAD `6794f84`. New branch from `main`, one PR. Preview and Production share ONE database: never call the new route on a Preview deployment.

TL;DR: two small, switch-guarded Central changes requested by the content-engine hub. P3 part: when the tenant is in
`HUB_LIVE_BODY_MEDIA_NEW_TENANTS` and `wide`, the live PATCH accepts `cms-media:<id>` of a media that is NOT yet in the
body (any media of the tenant). P2 part: a new route edits `alt` / `caption` / `credit` (locale `en`) of a media that is an
upload node of the article's current body, refuses to overwrite blindly (`expected` values), and answers 409
`shared_media` with a count when other articles use the media. No migration, no schema change, no change to
`PATCH /live` request or response shape. Both switches default OFF.

## Source of truth

The content-engine program umbrella and phase plans own the product decisions (D-1 to D-8), the hub side and the
execution order. They are not copied here; read them first:

- `/home/user/content-engine/process/features/media-engine/active/published-body-images_16-12-26/published-body-images-umbrella_PLAN_16-12-26.md` (section «Thứ tự thực thi P2 + P3»)
- `…/published-body-images-p3-replace-add_PLAN_16-12-26.md` (D5 relaxation, hub add/replace)
- `…/published-body-images-p2-edit-meta_PLAN_16-12-26.md` (media-meta route, hub edit form)

This file contains the exact Central scope so this repo's harness can execute without the other repo. Where this file and
the umbrella disagree, stop and ask the orchestrator.

Context read for this plan: `CLAUDE.md`, `process/context/all-context.md`, `process/context/tests/all-tests.md`,
`process/development-protocols/plan-lifecycle.md`; code read: `src/lib/hub-author-live-core.ts`,
`hub-author-live-pure.ts`, `hub-author-handlers.ts`, `hub-author-refs.ts`, `hub-author-media-token.ts`,
`hub-media-validate.ts`, `hub-hero-focal-core.ts`, `hub-tags-usage.ts`, `scoped.ts`, `src/collections/Media.ts`,
`src/hooks/media-revalidate.ts`, `src/app/api/hub/media/route.ts`, `src/lib/constants.ts` (ACTIVITY_EVENTS),
`src/migrations/20260702_231336_initial_schema.ts` (table and column names).

## Overview

- **P3 part.** D5 (`liveBodyMediaAllowed`, `src/lib/hub-author-live-core.ts:317-320`) requires every `cms-media:<id>` of the
  new body to already be an upload node of the live body. It is called unconditionally at `:388-389`, also for `wide`
  tenants (comment there: «kept for wide too; only the hero may be a new upload»). It runs AFTER `buildDraftUpdateData`,
  which already enforces: id ≤ int4, ≤ 30 distinct ids, media exists and belongs to THIS tenant
  (`resolveBodyMedia`, `hub-author-refs.ts:40-52`), and the rebuilt tree holds exactly the checked ids
  (`bodyMediaIdsMatch`, `hub-author-handlers.ts:572`). Relaxing D5 behind a switch therefore keeps the tenant, existence
  and count gates.
- **P2 part.** No route edits an existing Media (only the Payload admin). `Media.ts:56-59`: `alt` required localized,
  `caption` localized, `credit` NOT localized; access: tenant-managed write, `read: () => true`. The hook
  `mediaRevalidate` (`src/hooks/media-revalidate.ts:57-71`) posts `articles:all` to the tenant reader when alt, caption,
  credit or focal change. Media has no `versions`, so a wrong edit can only be undone by hand from logged old values.
- Owner decisions already taken (orchestrator defaults, owner may override at plan review): accept the OQ14/R12
  exposure (`Media.read: () => true` makes media metadata listable through `GET /api/media`) for tenants that turn the
  P3 switch on, same as the existing hero upload for live wide articles; shared media is edited in place after an
  extra confirm (no copy-on-write); other locales are not touched.

## Acceptance Criteria

P3 part:

1. Switch unset (or tenant not listed, or tenant not `wide`): behavior byte-identical to today: a new id ⇒ 422
   `fields.bodyMarkdown: unknown_ref`; removing an image still 200.
2. Switch on + `wide`: a body with a NEW `cms-media:<id>` of the tenant ⇒ 200 and the written tree holds that upload
   node; every other upload node of the body is kept.
3. Switch on: an id of ANOTHER tenant, a non-existing id, or more than 30 distinct ids ⇒ 422 (`unknown_ref`,
   `unknown_ref`, `too_many`), nothing written.
4. Replace in one request (old id removed, new id added) ⇒ 200; the post-write check passes.

P2 part:

5. Route off by default: tenant not in `HUB_LIVE_EDIT_TENANTS` ⇒ 403 `feature_disabled` («live edit disabled for
   tenant»); not in `HUB_LIVE_MEDIA_META_TENANTS` ⇒ 403 `feature_disabled` («live media edit disabled for tenant»);
   both before any article read. An engine key that also has `hubAuthor` ⇒ 403.
6. Media that is not an upload node of the article's current body, or belongs to another tenant ⇒ 422
   `media_not_in_body` / 404; nothing written.
7. `expected` differs from the stored values ⇒ 409 `media_conflict` with `current`; nothing written.
8. Other articles use the media (count ≥ 1) and `confirmShared` is not `true` ⇒ 409 `shared_media` with the count;
   nothing written. With `confirmShared:true` ⇒ written.
9. Nothing changes ⇒ 200 `changed: []`, no write, no `usage`.
10. A write goes through `payload.update` on the transaction `req`, `locale:"en"`, only the changed keys, WITHOUT
    `disableRevalidate` (the reader refresh hook fires). Article `version` is not bumped.
11. One ActivityLog row per write: `eventType: "human_edit"` (NOT a new event type, see Public Contracts),
    `targetCollection: "media"`, `detail` with old and new values; no email.

Both:

12. No migration, no schema change, no change to existing route bodies; existing `test:hub-live` and `test:hub-media`
    stay green (56 and 119 tests at `6794f84`, re-measure the baseline first); `npm run typecheck` clean; lint without
    new errors.
13. Every mutation listed in step C4 and C9 turns at least one test red.

## Touchpoints

Modified:

- `src/lib/hub-author-live-pure.ts`: add `liveBodyMediaNewTenants(env?)` and `isLiveBodyMediaNewTenant(slug, list)`
  (env `HUB_LIVE_BODY_MEDIA_NEW_TENANTS`), and `liveMediaMetaTenants(env?)` and `isLiveMediaMetaTenant(slug, list)`
  (env `HUB_LIVE_MEDIA_META_TENANTS`). Same parsing as `liveWideTenants` (split on `,`, trim, drop empty, exact
  case-sensitive match, default `[]`, read on every call). Update the file header.
- `src/lib/hub-author-live-core.ts`: `liveBodyMediaAllowed(bodyMarkdown, liveBody, allowNew = false)` returns `true`
  when `allowNew`; the call site passes `allowNew = wide && isLiveBodyMediaNewTenant(tenant.slug,
  deps?.bodyMediaNewTenants ?? liveBodyMediaNewTenants())`; add `bodyMediaNewTenants?: readonly string[]` to
  `HubLiveDeps`; update the header comment (D5 and the «kept for wide too» line); `export` `readGate` (no behavior
  change). Do NOT change `liveGateReason`, `livePostWriteCheck` or the check order.
- `src/lib/hub-author-live-pure.test.ts`, `src/lib/hub-author-live-core.test.ts` (block `:178-195` keep the OFF
  cases, add ON cases).
- `package.json`: new script `test:hub-live-media`.
- `scripts/hub-probe.ts` (optional, not blocking, needs a disposable Postgres): case P8-2 (`:11391`) stays valid because
  the probe runs with the switch unset; an extra case P8-2b with the switch set for tenant `gcv` may be added.

New:

- `src/lib/hub-live-media-meta-pure.ts` (+ `.test.ts`): body parser, value normalization, diff, frozen response bodies.
- `src/lib/hub-media-usage.ts` (+ `.test.ts`): the usage count query, in the style of `hub-tags-usage.ts`.
- `src/lib/hub-live-media-meta-core.ts` (+ `.test.ts`): `handleHubLiveMediaMetaWith(request, ctx, deps?)` and
  `lockMediaRow`.
- `src/app/api/hub/articles/[id]/live/media/[mediaId]/route.ts`: `PATCH`, `runtime = "nodejs"`,
  `dynamic = "force-dynamic"`, `maxDuration = 30`, header comment in the style of `live/route.ts`.

Not touched: `Media.ts`, `Articles.ts`, `payload.config.ts`, `src/migrations/**`, `src/lib/constants.ts`
(`ACTIVITY_EVENTS` is a Postgres enum: adding a value needs a migration, so reuse `human_edit`), the hub route
`POST /api/hub/media`, the engine intake.

## Public Contracts

### PATCH /api/hub/articles/{id}/live (P3 part)

Request and response unchanged. Changed meaning only: when the tenant is in `HUB_LIVE_EDIT_TENANTS` AND
`HUB_LIVE_EDIT_WIDE_TENANTS` AND `HUB_LIVE_BODY_MEDIA_NEW_TENANTS`, `fields.bodyMarkdown` may contain `cms-media:<id>` of
media not yet in the body. All other 422 outcomes are unchanged.

### PATCH /api/hub/articles/{id}/live/media/{mediaId} (P2 part, NEW)

Auth: `Authorization: Bearer` of a ContentEngines doc with `hubRead` and `hubWrite`; an engine that also has `hubAuthor`
is refused (403 `forbidden`, «author key cannot live-edit»).

Request JSON (exactly these keys; any other key ⇒ 400):

- `tenant` (string, CMS tenant slug), `actor` (`{email, role, id?}`, same validation as the live route).
- `expected`: `{alt, caption, credit}`, each a string or `null`: the values the client last read.
- `fields`: `{alt, caption, credit}`: `alt` required string 1 to 300 after trim (`checkMediaAlt`: no `]`, no CR/LF),
  `caption` string ≤ 500 or `null` (`checkMediaCaption`, `HUB_MEDIA_CAPTION_MAX`), `credit` string ≤ 300 or `null`
  (`checkMediaCredit`); `null` or blank means clear.
- `confirmShared`: boolean, optional, default `false`.

Check order, first failure wins: auth (401/403) → hubAuthor key (403) → body ≤ 1,000,000 bytes (413) / JSON (400) →
parse (400 structure; 422 `invalid` with `fields.alt|caption|credit` codes `required|format|too_long`, codes checked
against `HubFieldCode`) → tenant in grant + `features.articles` (403, `resolveTenant`) → tenant ∈ `HUB_LIVE_EDIT_TENANTS`
(403 `feature_disabled`, reason «live edit disabled for tenant») → tenant ∈ `HUB_LIVE_MEDIA_META_TENANTS` (403
`feature_disabled`, reason «live media edit disabled for tenant») → `id` and `mediaId` positive ints ≤ int4 (404
`not_found`) → gate 1 `readGate` with `wide` (404; 422 `not_live_editable` reasons `origin|scheduled|status|
not_hub_authored`; 409 `draft_diverged`) → the media id is an upload node of `main.body` (`uploadIdsInTree`, any depth;
else 422 `{ok:false,status:"media_not_in_body"}`) → `withHubArticleLock({tenantId, articleId}, …)` and inside: row lock
on the media row (`SELECT 1 FROM media WHERE id = $1 FOR NO KEY UPDATE`, same method as `defaultLockRow`) → gate 2 and the
in-body check again → read the media of THIS tenant, `locale:"en"`, depth 0 (404 if missing or other tenant) → compare
`expected` (normalized: trim, null equals empty) ⇒ 409 `media_conflict` → compute changed keys; none ⇒ 200 `changed: []`
without a write → usage count → `usage > 0` and `confirmShared !== true` ⇒ 409 `shared_media` → write
(`scopedUpdate({payload, collection:"media", tenantId, id, data: only changed keys, locale:"en", req: lk.req, depth:0})`,
no `disableRevalidate`) → re-read on the same transaction; a mismatch rolls back with 409 `media_conflict` → 200.
After the lock returned a 200 with a write: `logActivity({eventType:"human_edit", tenantId, actorType:"engine",
actorEngineId, targetCollection:"media", targetId, detail:{via:"hub-live-media-meta", action:"media_meta", articleId,
fields:changed, before, after, usage, confirmedShared, actor:{role, id?}}})` (never throws; no email).

Responses:

| HTTP | Body | When |
|---|---|---|
| 200 | `{ok:true, id, tenant, mediaId, changed:[…], usage, media:{alt, caption, credit}}` | written; `usage` only when `changed` is non-empty; `changed:[]` ⇒ no `usage` |
| 409 | `{ok:false, status:"shared_media", usage:N}` | N ≥ 1 other articles use it, no `confirmShared:true`; nothing written |
| 409 | `{ok:false, status:"media_conflict", current:{alt, caption, credit}}` | stored values differ from `expected`, or post-write mismatch |
| 409 | `draft_diverged` | as the live route |
| 422 | `media_not_in_body`, `not_live_editable`, `invalid` | see above |
| 403 / 404 / 400 / 413 | as the live route | |
| 503 | `{ok:false, status:"busy"}` | lock busy |
| 500 | `internal_error` | `logInternal` (error name only) |

`usage` = number of OTHER articles of the same tenant (id ≠ the request's article) for which ANY of these holds: the
main row's `hero_image_id` equals the media; some `articles_locales.body` (any locale) contains an upload node
(`type` upload, `relationTo` media) whose `value` equals the media id (number or digit string, any depth, via
`jsonb_path_exists` with bound variables); or the article's `_articles_v` row with `latest = true` has
`version_hero_image_id` equal to the media or a `_articles_v_locales.version_body` containing such a node. ONE statement
in the style of `hub-tags-usage.ts` (`sql` from `@payloadcms/db-postgres`, every value a bound parameter, the literals
`'upload'` and `'media'` only, tenant filter on every branch). Counts articles only; other collections are not counted.

### Environment (Vercel project apcg-cms, read on every call, default OFF, exact CSV of CMS tenant slugs, no `all`)

- `HUB_LIVE_BODY_MEDIA_NEW_TENANTS` (P3 part), `HUB_LIVE_MEDIA_META_TENANTS` (P2 part).
- Truth about changing them: the code reads the variable on every call (no module cache), but Vercel applies a changed
  variable only to NEW deployments, so a change needs a Redeploy. A production redeploy runs `vercel-build` →
  `scripts/migrate-prod.mjs`; this plan adds no migration, so that step does nothing.
- Rollout (orchestrator, at the owner's request): after the Central deploy, set both to the SAME value as the existing
  `HUB_LIVE_EDIT_WIDE_TENANTS`, then Redeploy. Do not set them on Preview.

## Blast Radius

- Live PATCH: one extra branch in the D5 gate, only when the new switch lists the tenant and the tenant is wide. With the
  switch unset nothing changes.
- New route: unreachable until `HUB_LIVE_MEDIA_META_TENANTS` lists a tenant. When on, it can change what every website
  shows for a media that several articles share (readers refresh through `articles:all`; reader window 60 s).
- Data: `media` rows (alt, caption `en`, credit) and `activity_log`; article rows are not written by the new route.
- Other locales of alt and caption keep their old text; translations are not marked outdated by a media edit.
- Not affected: engine intake, direct R2 upload routes, translations, the hero, other hub routes.
- Preview shares the production database: do not exercise the new route from Preview.

## Verification Evidence

Environment facts: no CI; scoped `node:test` scripts; baseline `test:hub-live` 56 pass and `test:hub-media` 119 pass at
`6794f84` (re-measure before editing); `npm run typecheck`; `npm run lint`; `npm ci` already done. `hub-probe.ts`
and any SQL check need a disposable Postgres (PG16 as in earlier probes); if none is available, say «not run»,
do not claim.

Test matrix:

| Test file | Cases |
|---|---|
| `hub-author-live-pure.test.ts` | both new switch readers: unset ⇒ `[]`; CSV with spaces and empty items; exact match; `*`, wrong case, inner spaces never match |
| `hub-author-live-core.test.ts` | OFF (kept): new id ⇒ 422 `unknown_ref`, 0 writes; removing an image ⇒ 200. ON + wide: new id of the tenant ⇒ 200 and update data holds the new upload node plus every old one; id of another tenant ⇒ 422; non-existing id ⇒ 422; 31 distinct ids ⇒ 422 `too_many`; switch on but tenant NOT wide ⇒ 422; tenant not in the list ⇒ 422; replace (drop old, add new) in one PATCH ⇒ 200 and `livePostWriteCheck` passes; `liveBodyMediaAllowed` unit with 3 arguments |
| `hub-live-media-meta-pure.test.ts` | unknown / missing keys ⇒ 400; wrong types; alt blank / `]` / CR LF / over 300 ⇒ 422 codes; caption over 500; credit over 300; `null` and blank both mean clear; diff (each key, trim-only change is no change); `expected` matching with null = blank |
| `hub-media-usage.test.ts` | every value is a bound parameter; no interpolated ids; tenant filter on every branch; `latest = true`; hero, published body, latest version body, version hero branches present; result parsing (bigint string, null, empty ⇒ 0) |
| `hub-live-media-meta-core.test.ts` | live switch off ⇒ 403; meta switch off ⇒ 403 with its own reason; `hubAuthor` key ⇒ 403; foreign tenant ⇒ 403 or 404; malformed ids ⇒ 404; scheduled / hidden / not-hub-authored on a non-wide tenant ⇒ 422; `draft_diverged` ⇒ 409; media not in body ⇒ 422; media of another tenant ⇒ 404; `expected` mismatch ⇒ 409 with `current`; usage 0 ⇒ write and `usage:0`; usage 2 without confirm ⇒ 409 with 2 and 0 writes; with confirm ⇒ write; nothing changed ⇒ 200 `changed: []`, 0 writes, usage not computed; write data holds only changed keys, `locale:"en"`, context without `disableRevalidate`; post-write mismatch ⇒ rollback and 409; ActivityLog `human_edit` row carries before/after, no email, only when written; article `version` untouched |

Mutations (record in the report, restore at once): C4 and C9 below.

Not verifiable here: the Payload admin UI, the websites' rendering of the new caption, production, the SQL on real
data (unless a disposable Postgres is available).

### Execution results (16-12-26)

Measured in the working tree of `claude/blissful-brown-tp2by8` (plan commit `90a6ff3` on top of `6794f84`), no commit.

- Baseline BEFORE editing (23 `test:*` scripts, all rc 0, 0 failed, 1,643 tests): booths 9, media-redirect 175,
  intake-caption 14, engine-hero 160, engine-brief 16, engine-press 54, engine-body-images 113, hub-media 119,
  hub-direct-upload 93, hub-pressroom 25, hub-delete 11, apcg-featured 14, hub-live 56, media-revalidate 6, hub-focal 42,
  apply-hero-focal 5, backfill-hero-from-body 7, hub-p56 127, prune-authors 28, reassign-authors 39, single-home 391,
  migrate-gtp 96, migrate-network 43. `npm run typecheck` rc 0. `npm run lint` rc 0, 20 warnings, 0 errors.
- AFTER (24 scripts, all rc 0, 0 failed, 1,695 tests): every script identical to the baseline except `test:hub-live`
  56 → 64 (+8: 3 in `hub-author-live-pure.test.ts` = one per new switch + their independence; 5 in
  `hub-author-live-core.test.ts` = D5 OFF matrix, ON + wide add, replace, id gates, 3-argument unit) and the
  new `test:hub-live-media` 44 (pure 14, usage 5, core 25). `npm run typecheck` rc 0. `npm run lint` rc 0, output
  identical to the baseline (20 warnings, 0 errors, none in a touched file).
- Runner note: two of three full sequential runs reported fewer tests for some scripts (e.g. engine-hero 107 or 89,
  hub-media 72, hub-live-media 31) with rc 0 and 0 failed; in each case a whole test FILE was reported as ONE passing
  test (`ok N - src/lib/<file>.test.ts`). Re-running those scripts alone gave the full counts twice each, and the
  third full run matched the baseline exactly. No failure was hidden; recorded as a count flake of the runner.
- C4 mutations (P3), each restored at once (`cmp` with the backup clean): `allowNewBodyMedia = true || …` ⇒ hub-live
  62/64, red: «live body adding a new media id is rejected unknown_ref» and «D5 OFF (switch unset, tenant not listed,
  or tenant not wide)…»; dropping `wide &&` ⇒ 63/64, red: «D5 OFF …» (sub-case listed but not wide).
- C9 mutations (P2), each restored at once (`cmp` clean): drop the meta switch check ⇒ 42/44, red: tests 9 and 10
  (switch off, env default); drop the gate-1 «media in body» check ⇒ 43/44, red: test 18; drop the gate-2 in-body check
  ⇒ 43/44, red: test 19; drop the `shared_media` branch ⇒ 42/44, red: tests 5 and 6; drop the `expected` comparison ⇒
  43/44, red: test 7; add `context: { disableRevalidate: true }` to the write ⇒ 43/44, red: test 1.
- C10: the exact statement (rendered by drizzle's `PgDialect`, run through node-postgres with its 9 bound parameters)
  ran on a throwaway PostgreSQL 16.15 cluster (unix socket only, under the scratchpad, deleted afterwards) with the
  real table / column names of the initial migration and synthetic rows. 9 of 9 cases as expected: media 42 of tenant 1
  excluding the request article ⇒ 6 (nested number in a published body, digit string in a `fr` body, main hero,
  nested node in the latest version body, latest version hero, one article matching every way counted once); not
  counted: the request article, an OLD version (`latest = false`), another tenant, a latest version whose
  `version_tenant_id` is another tenant, `relationTo` "documents", value 420 / "42x", a sibling node carrying 42.
  Media used by 0 / 1 / 2 other articles ⇒ 0 / 1 / 2. Other tenant ⇒ 1. A populated object value `{"id": 42}` is NOT
  counted (the stored body holds the id; noted, not in the plan's definition). `lax` vs `strict`: a node with
  `value: [42]` or `type: ["upload"]` matches in `lax`, not in `strict` (why the statement uses `strict`).
- Not run: `scripts/hub-probe.ts` P8-2b (optional; needs the full local Payload stack), anything on Preview or
  production, the Payload admin UI, the websites' rendering.

### Deviations / contract changes

None to a public contract (request / response shapes, status codes, switch names and semantics are as in «Public
Contracts»); the content-engine plans need no change. Clarifications made while coding (not in the plan text):

- Media 404 body: `{ok:false, status:"not_found", reason:"media not found for tenant"}` (the article 404 keeps
  «article not found for tenant»); the hub maps by `status`.
- 400 bodies of the new parser carry `{ok:false, status:"bad_request", reason, field}` like `parseLiveBody`; an unknown
  `actor` key gives the live route's 400 (`unknown field(s): actor.<k>`, no `field`), and actor field errors are 422
  `actor.*` (the live route's rules, via `parsePublishBody`); `fields.alt: null` is 422 `required`.
- Post-write mismatch: 409 `media_conflict` with `current` = the values read before the write (what the row holds
  after the rollback).
- A failing media write: Payload `ValidationError` ⇒ 422 `invalid`, lock / deadlock codes ⇒ 503 `busy`, else 500
  (`mapWriteError` + `logInternal`).
- The usage statement binds the jsonpath too, so its text holds no quoted literal at all (stricter than «the literals
  'upload' and 'media' only»).
- Exported names follow the content-engine P2 plan: `HUB_LIVE_MEDIA_META_BODY_KEYS`, `parseLiveMediaMetaBody`,
  `mediaMetaMatches(current, expected)`, `diffMediaMeta(current, next)`; plus `lockMediaRow`, `defaultFindMedia`,
  `defaultReadUsage`.

## Phase Completion Rules

- Status ladder: ⏳ PLANNED, 🚧 IN PROGRESS, 🔨 CODE DONE (code complete, tests green), 🧪 TESTING (deployed, waiting for
  the owner's manual check), ✅ VERIFIED (only after the user confirms in words).
- ✅ VERIFIED only on the owner's explicit confirmation after checking on production. An agent never writes it.
- Done = every acceptance criterion met, the report written, and the owner says it was checked.

## Implementation Checklist

Order is mandatory. One branch from `main`, one PR. Numbering is shared with the content-engine phase plans.

- [x] C1. `hub-author-live-pure.ts`: the two switch readers and `is*` helpers + tests in `hub-author-live-pure.test.ts`.
- [x] C2. `hub-author-live-core.ts`: `allowNew` parameter, call site, `HubLiveDeps.bodyMediaNewTenants`, header comment.
- [x] C3. `hub-author-live-core.test.ts`: keep OFF cases, add ON cases (matrix above). `npm run test:hub-live` green.
- [x] C4. Mutations (P3): drop the switch check (always allow) ⇒ the OFF case is red; drop the `wide` condition ⇒ the
  «not wide ⇒ 422» case is red.
- [x] C5. `hub-live-media-meta-pure.ts` + test.
- [x] C6. `hub-media-usage.ts` + test.
- [x] C7. `hub-author-live-core.ts`: `export readGate`. `hub-live-media-meta-core.ts` + test (fake Payload like
  `hub-author-live-core.test.ts`; `DATABASE_URL` placeholder the same way). `npm run typecheck`.
- [x] C8. The route file and the `test:hub-live-media` script (`tsx --test src/lib/hub-live-media-meta-pure.test.ts
  src/lib/hub-media-usage.test.ts src/lib/hub-live-media-meta-core.test.ts`). `npm run test:hub-live-media` green.
- [x] C9. Mutations (P2): drop the meta switch check ⇒ red; drop the «media in body» check ⇒ red; drop the
  `shared_media` branch ⇒ red; drop the `expected` comparison ⇒ red; add `disableRevalidate` to the write context ⇒ red.
- [x] C10. If a disposable Postgres is available: run the usage statement against synthetic data (media used by 0, 1, 2
  other articles; in a published body, in the latest version body, as hero; id as number and as digit string; nested
  node) and record the result. Otherwise record «SQL not run on a real database».
- [x] C11. Gates: baseline BEFORE editing, then after: `npm run typecheck`, `npm run lint`, every `test:*` script of
  `package.json`. Write the counts down. No new failure.
- [ ] Owner: review the PR, merge, wait for the production deploy, then the orchestrator sets the two variables and
  redeploys (see Environment). Do NOT set them before the content-engine side is ready to be switched on in the order
  of the umbrella.

## Validate Contract

Gates: `npm run typecheck`, `npm run lint`, `npm run test:hub-live`, `npm run test:hub-media`,
`npm run test:hub-live-media`, then every other `test:*` script (regression). Plan validator:
`node .claude/skills/vc-generate-plan/scripts/validate-plan-artifact.mjs process/general-plans/active/hub-live-body-images-edit_PLAN_16-12-26.md`.
VALIDATE as a separate phase is skipped: the owner-approved umbrella is the spec and the checks above are the contract.

## Resume and Execution Handoff

1. Execute anchor: THIS file, from the apcg-cms checkout, harness of apcg-cms. Pass this exact path.
2. Read the three content-engine plan files listed under «Source of truth» for intent; do not edit them or anything in
   `/home/user/content-engine`.
3. Forbidden: any migration (including adding an `ACTIVITY_EVENTS` value), changes to `Media.ts` / `Articles.ts`,
   edits under `process/context/**` (UPDATE PROCESS does that later: `integrations/all-integrations.md` for the two
   switches and the route, `tests/all-tests.md` for `test:hub-live-media`), running anything against a production
   database, setting Vercel variables (the orchestrator does that).
4. If a migration or a change of an existing contract seems necessary: STOP and tell the orchestrator.
5. Resume: C1 to C4 (P3 part) are independent of C5 to C9 (P2 part) except the shared files; C7 needs C1 and C5 and C6.
6. Next Step: after the owner says «ENTER EXECUTE MODE», run C1 to C11 in order, report counts and mutation results, leave
   the branch uncommitted unless the owner asks for a commit; the orchestrator opens the PR. After the Central deploy and
   the two variables, the content-engine hub PR (P3 then P2 hub steps) follows per the umbrella.
