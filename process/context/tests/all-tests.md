---
name: context:all-tests
description: "Verification quick-start for apcg-cms — there is no general test framework and no CI here (scoped node:test scripts: test:media-redirect, test:single-home, test:hub-article-images, test:hub-media, test:hub-direct-upload, test:hub-pressroom, test:hub-live, test:hub-p56, all on main; local-only DB probes probe:single-home and scripts/hub-probe.ts); the real gates are typecheck + lint + manual/live verification. Read before claiming any change is verified."
keywords: test, tests, testing, verify, verification, typecheck, lint, gate, validate-contract, evl, pvl, ci, test:hub-media, test:hub-live, test:hub-p56, hub-probe, check8, check9, check10, check11
related: [context:all-database, context:all-integrations]
date: 15-10-26
metadata:
  read_when: "running verification after implementation, deciding what a validate-contract's test gates should be, or debugging a failing typecheck/lint"
---

# apcg-cms — All Tests

Last updated: 2026-12-01 (engine intake body images, draft PR #81 branch `claude/wad-body-images-p1`, NOT merged: NEW `npm run test:engine-body-images` **64** (4 files incl. switch, no DB) and `npm run probe:body-images` **41/41** (disposable PG16); `test:engine-hero` now **160** (156 in the table below was the 10-11-26 count; 160 measured 01-12-26 before and after the refactor of `engine-hero-upload.ts`); same-run: `test:intake-caption` 14, `test:hub-media` 119, `test:hub-direct-upload` 92, `test:hub-live` 55, `test:single-home` 390, `test:booths` 9, typecheck, loose tsc, lint, build and clean-copy `VERCEL_ENV=preview npm run vercel-build` all green)

Previously: 2026-11-10 (hero focal point P1, branch `claude/hub-hero-focal-p1`, NOT merged: NEW `npm run test:hub-focal` **42** (2 files, fake Payload, no DB); pinned tests updated on purpose: `test:hub-live` 27 (17 live keys, `edit.hero` focal), `test:hub-media` 113 and `test:hub-direct-upload` 92 (`focalX`/`focalY` in the media body); same run all 0 failed: hub-p56 127, hub-pressroom 23, engine-hero 156, hub-delete 11, single-home 390; typecheck 0 errors; lint 20 warnings / 0 errors; 8 mutations all red; an in-process check on a disposable PG16 (`/var/lib/postgresql/focal-probe-data`, deleted) passed 17/17, not kept as a script.) Previously: 2026-11-10 (engine hero replace review fix cycle 1: `test:engine-hero` **156** (5 files; was 139), `probe:hero-replace` **72/72** (HP1-HP12; HP12 = fail-closed host list, in-process) on a disposable PG16 + `next dev -p 3511`; `test:hub-p56` re-measured **127** (an EVL count of 100 did not reproduce), other scoped suites unchanged. Earlier same day: engine hero replace, branch `claude/engine-hero-replace`, NOT merged: NEW `npm run test:engine-hero` **139** (5 files, no DB) and `npm run probe:hero-replace` **69/69** (HP1-HP11) on a disposable PG16 (`/tmp/hero-pg.*`, port 55433, deleted afterwards) + `next dev -p 3511` (webpack, own process group); same run: `probe:gtp` 64/64, `probe:single-home -- --http` 95/95; scoped suites 0 failed: intake-caption 9, single-home 390, hub-live 27, hub-media 113, hub-p56 127, hub-direct-upload 92, media-redirect 175; typecheck 0 errors, lint 0 errors; clean-clone `VERCEL_ENV=preview npm run vercel-build` exit 0, route listed, migrations skipped.) Previously: 2026-11-05 (hub image upload + hub Pressroom merged; scoped scripts re-run on `a6d2780`, all 0 failed: `test:hub-direct-upload` **85** (4 files: pure, core, taxonomy blocks, r2-cors-rules), `test:hub-media` **113** (was 100), `test:hub-pressroom` **10** (NEW, `src/lib/hub-pressroom.test.ts`, fake Payload), `test:single-home` **365** (10 files incl. abb/aer/agr/amb taxonomy), `test:hub-live` **27** (a count of 19 given in the handoff did not reproduce; 27 measured), `test:hub-p56` **127**; all pure `node:test`, no DB, no network. Spike A1 (R2 enforcing content-length on the presigned PUT) not run; the HEAD + capped-read fallback is covered by the core tests. All these P5.x scripts are now on `main`, no longer branch-only.) Previously: 2026-11-04 (OTW Pressroom, Stream A: `npm run test:single-home` **365** tests / 0 fail (was 355), `npm run test:hub-direct-upload` **85** (was 84), `npm run probe:single-home` **85/85** fresh and **95/95** with `--http` (was 76/76 and 86/86; the 86 baseline was recorded 20-10-26), measured on a disposable native PG16 cluster (random localhost port, `/tmp/otwpr-pg.*`, deleted afterwards) + `next dev -p 3511`; the probe has no `.env.local` here, so pass `DATABASE_URL`, `PAYLOAD_SECRET`, `PAYLOAD_DB_PUSH=true` and for `--http` `SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD=change-me-now` (seed defaults) explicitly, otherwise `admin login — HTTP 400`. dtw `pressroom` is single-home with a `[DTW]` probe section created after the move-into-dtw checks. Unchanged: media-redirect 175, hub-media 113, hub-live 27, hub-p56 127, booths 9, migrate-gtp 84, migrate-network 38; typecheck 0 errors; lint 20 warnings / 0 errors.) Previously: 2026-10-20 (WAD Pressroom parity, Stream A: `npm run test:single-home` **276** tests / 0 fail (6 files; was 267), `npm run probe:single-home` **76/76** fresh and **86/86** with `--http` (was 66/66 and 76/76), measured on a disposable native PG16 cluster (random localhost port, `/tmp/wadpr-pg.*`, deleted afterwards) + `next dev -p 3511`. WAD `pressroom` is now single-home and has its own `[WAD]` probe section; the only negative control is the fixture-only `(world-travel-brief, pressroom)` pillar. Other scoped suites re-run unchanged: media-redirect 175, hub-media 100, hub-live 27, hub-p56 127, migrate-gtp 83.) Previously: 2026-10-15 (APCGHub P5.2–P5.6 scoped tests and probes, branch `claude/awesome-wright-x5iwsf` head `5d5b28c`, draft PR `apcg-cms#36`, NOT merged. Scoped `node:test` scripts re-run by this context pass on 2026-10-15, all 0 failed: `npm run test:hub-p56` **127** (4 files: preview pure/core, taxonomy-create pure/core; P5.6), `test:hub-live` **27** (2 files; P5.4), `test:hub-media` **100** (3 files; P5.3), `test:single-home` **181**, `test:media-redirect` **173** — each needs no DB and no network. `scripts/hub-probe.ts` gained `--setup7/--check7` (P5.2), `--setup8/--check8` (P5.3), `--setup9/--check9` (P5.4), `--setup10/--check10` (P5.6 preview) and `--check11` (P5.6 pen name / tag; f10 comes from a `--setup10`); counts below come from the independent EVL reports in the content-engine repo and were NOT re-run by the context pass (they need a disposable Postgres and a dev server): `--check8` 99/0, `--check9` 48 PASS (23/23 groups), `--check10` 13/13 (3/3 with `--unit-only`), `--check11` 14/14 (19 PASS + 2 OBS; 5/5 `--unit-only`), `--check7` 119/0 under `next dev` (118/1 under `next start` when the server has `CRON_SECRET`: a pre-existing CR-1 case, not caused by P5.x). **Hidden precondition of `--check10`:** the server's environment must contain `HUB_LIVE_EDIT_TENANTS=dtw,gcv,world-travel-brief,p54-hook` (case X12), otherwise it fails with no obvious reason (gap `hub-p5-6-check10-hidden-precondition`). **`next build` rewrites `importMap.js`**, run `git checkout --` on it afterwards (gap `hub-p5-6-next-build-rewrites-importmap`). **Clean-clone `vercel-build` gate (G-C3) for uncommitted code:** a `git clone` does not contain it; build a copy with `git ls-files -z --cached --others --exclude-standard | tar --null -T - -cf - | tar -xf - -C <dest>`, delete `src/payload-types.ts` and `.env.local` in the copy, symlink `node_modules`, run `VERCEL_ENV=preview npm run vercel-build` with throwaway `DATABASE_URL` / `DATABASE_DIRECT_URL` / `PAYLOAD_SECRET` / `CENTRAL_SIGNING_SECRET`; the route table must list the hub routes. **Start dev servers for probes with webpack, not Turbopack, and in their own process group** (`setsid sh -c "echo $$ > <pgid-file>; exec npx next dev -p <port>"`, stop with `kill -- -<PGID>`). The independent SEO probe `hub-seo-probe.ts` is part of the SEO patch that is NOT in this repo.) Previously: 2026-10-06 (APCGHub P5.1: `scripts/hub-probe.ts` gained `--setup6` / `--check6` (+ `--unit-only`, `--hooks-only`, internal `--guard-child`) for the hub draft author routes; local DB + local server only). Previously: 2026-10-05 (GCV Pressroom parity: test:single-home now 181 tests, probe 66/66 fresh, 76/76 with `--http`, incl. a [GCV] section where gcv pressroom is single-home and WAD stays the only negative control) Previously: 2026-10-05 (optional Pressroom author: test:single-home now 171 tests, probe 59/59 fresh, 69/69 with `--http`; earlier: test:single-home 166 tests after the engine-block amendment; single-home pillar rule: `npm run test:single-home`, `npm run probe:single-home`, disposable-PG recipe notes). Previously: 2026-09-29 (R2_PUBLIC_BASE_URL redirect; `npm run test:media-redirect`, the one scoped `node:test` script). Previously: 2026-09-24 (APCGHub P4 / CMS-2 — `scripts/hub-probe.ts` gained `--setup2`/`--nullorder`/`--check2`; disposable one-shot local Postgres 16 pattern (not the Docker stack) used for CMS-2's `/api/hub/tenants`+`/api/hub/taxonomy` data-shape checks; corrected the CMS-1-era note claiming local seed tenant slugs don't match production — they do, the earlier note had the production slugs wrong, see Known Gaps). Previously: APCGHub P4 / CMS-1 — `npm run build` promoted to mandatory gate; loose-vs-strict Payload types trap + cheap `tsc` gate without `payload-types.ts`; `PAYLOAD_DB_PUSH=true` migration-hiding trap; Docker/seed/port pitfalls; unfiltered-grep lesson

Previously: 2026-10-12 (gtp-launch P1/P4 scripts added on branch `claude/clever-gates-h5xyd8`, PR #35 draft: `test:single-home` now 4 files, new `test:migrate-gtp`, `lint:migrate`, `probe:gtp`, `rehearse:gtp`; test counts for the new files not re-measured here). Previously: 2026-10-06 (APCGHub P5.1: `scripts/hub-probe.ts` gained `--setup6` / `--check6` (+ `--unit-only`, `--hooks-only`, internal `--guard-child`) for the hub draft author routes; local DB + local server only). Previously: 2026-10-05 (GCV Pressroom parity: test:single-home now 181 tests, probe 66/66 fresh, 76/76 with `--http`, incl. a [GCV] section where gcv pressroom is single-home and WAD stays the only negative control) Previously: 2026-10-05 (optional Pressroom author: test:single-home now 171 tests, probe 59/59 fresh, 69/69 with `--http`; earlier: test:single-home 166 tests after the engine-block amendment; single-home pillar rule: `npm run test:single-home`, `npm run probe:single-home`, disposable-PG recipe notes). Previously: 2026-09-29 (R2_PUBLIC_BASE_URL redirect; `npm run test:media-redirect`, the one scoped `node:test` script). Previously: 2026-09-24 (APCGHub P4 / CMS-2 — `scripts/hub-probe.ts` gained `--setup2`/`--nullorder`/`--check2`; disposable one-shot local Postgres 16 pattern (not the Docker stack) used for CMS-2's `/api/hub/tenants`+`/api/hub/taxonomy` data-shape checks; corrected the CMS-1-era note claiming local seed tenant slugs don't match production — they do, the earlier note had the production slugs wrong, see Known Gaps). Previously: APCGHub P4 / CMS-1 — `npm run build` promoted to mandatory gate; loose-vs-strict Payload types trap + cheap `tsc` gate without `payload-types.ts`; `PAYLOAD_DB_PUSH=true` migration-hiding trap; Docker/seed/port pitfalls; unfiltered-grep lesson

Attach this file first when the task involves testing, verification, or gate design.

**The single most important fact in this file: apcg-cms has no general test framework and no
CI.** Do not assume `npm test` exists, do not invent a test command, and do not design a
validate-contract around a test runner this repo does not have. The exceptions are scoped
`node:test` scripts — `npm run test:media-redirect` (`src/lib/media-redirect.ts` only) and
`npm run test:single-home` (single-home pillar rule), plus, on the unmerged P5.6 branch only,
`test:hub-media`, `test:hub-live` and `test:hub-p56` — and local-only DB probes,
`npm run probe:single-home` and `scripts/hub-probe.ts`.

---

## How This File Works

This is the `all-tests.md` entrypoint for the `tests/` context group, following the `all-*.md`
routing convention: agents read `process/context/all-context.md` first and get routed here for
testing/verification tasks.

## What This Covers

- what verification commands actually exist in this repo (two: typecheck, lint)
- why there is no test-runner command to route to
- the verification pattern this repo's own plans have actually used in practice
- known testing/CI gaps worth remembering so nobody re-discovers them from scratch

## Read This When

Use this file when you need to:

- verify a change before calling it done
- decide what a validate-contract's test gates should be for this repo
- explain why `npm test` does not work here

## Quick Routing

No deeper `tests/` docs exist. This repo's verification surface is small enough (2 real commands,
no framework) that it fits entirely in this entrypoint — do not create a deeper doc for it unless a
real test framework is adopted later.

## Quick Decision Guide

### Use `npm run typecheck` for

any TypeScript change — `tsc --noEmit`, whole repo, strict mode is on
(`noUncheckedIndexedAccess` / `noImplicitOverride` / `noFallthroughCasesInSwitch`). No
package-scoped variant; it always checks the whole repo.

### Use `npm run lint` for

code-style / `next/core-web-vitals` concerns — but `next.config.ts` sets
`eslint: { ignoreDuringBuilds: true }`, so a lint failure will **not** block a Vercel deploy. Treat
it as a manual/review-quality signal, never as something that automatically gates anything.

### There is no automated behavioral test tier

No general unit/integration/e2e suite, and no `vitest` / `jest` / `playwright` /
`mocha` dependency anywhere in `package.json` (confirmed by direct inspection, not inference). A
validate-contract for this repo cannot cite a "run the tests" command that asserts pass/fail on
behavior — design test gates around the tiers that actually exist here (typecheck/lint as the
fully-automated tier; manual/live verification as the remaining tier), per the tier model in
`.claude/skills/vc-test-coverage-plan/SKILL.md`. The single exception is
`npm run test:media-redirect` (Node's built-in `node:test` via `tsx`, no new dependency): unit
tests for `src/lib/media-redirect.ts` only — cite it only for changes to that file. Likewise
`npm run test:single-home` for changes to the single-home pillar rule (`src/lib/single-home-pillars.ts`,
`src/hooks/single-home-pillar*.ts`, `scripts/lib/local-db-guard.ts`).

### Use manual/live verification for

anything behavioral: a route's actual response shape, a hook's actual side effect, a migration's
actual effect on data. This repo's own completed plans do exactly this —
`process/general-plans/active/cms-cost-remediation_09-09-26/` is a fully worked example: curl
probes against a live Preview/Production deployment, direct admin-panel/SQL counts, and Vercel
Observability dashboard reads, all recorded as verification evidence in the plan body and its EVL
iteration reports (`cms-cost-remediation-pvl-iteration-*.md`, `results.tsv`).

## Default Verification Order

1. `npm run typecheck` — cheapest, catches the most common class of break
2. `npm run lint` — cheap, style/best-practice only, non-blocking for deploy
3. **`npm run build` — MANDATORY gate for any code change, not optional/nice-to-have.** Added to
   this ordering 24-09-26 after `npm run typecheck` + `npm run lint` both passed clean on a change
   that then failed Vercel Preview's build (APCGHub P4 / CMS-1). `next build` runs Next's own
   generated-route type-checking (`.next/types/app/**`, picked up by `tsconfig.json`'s `include`)
   and pre-render/import-map steps that `tsc --noEmit` alone does not reach — this is the tier that
   would have caught a bad route export or import-map issue if the CMS-1 Preview failure had turned
   out to be code-caused (it did not — see the note below).
   **⚠️ A green `npm run build` on your machine does NOT prove the Vercel build is green — and the
   reason is now known.** `src/payload-types.ts` is gitignored (`.gitignore:28`), and `build` runs
   only `payload generate:importmap`, never `generate:types`. So Vercel (a fresh clone) builds
   WITHOUT that file, the `declare module 'payload'` augmentation in it (`payload-types.ts:2446`)
   never applies, and Payload falls back to its **loose** types (e.g. `find().docs` is
   `JsonObject & TypeWithID`). A dev machine has the file (the dev server regenerates it), so every
   local gate — `typecheck`, `lint`, `npm run build` — checks against **strict** types. Because
   `tsconfig.json` includes `**/*.ts`, `next build` type-checks `scripts/` too, not just `src/app/`.
   CMS-1's Preview failed (twice, ~60 s) on exactly this: a direct cast in
   `scripts/hub-probe.ts:328` that only compiled under strict types. Fixed by casting through
   `unknown`; reproduced red/green on a clean clone and confirmed `784424f` (pre-hub) builds green.
   - **Cheap gate (seconds) — MANDATORY before pushing any code change:** move
     `src/payload-types.ts` out of the tree, run `npx tsc --noEmit` (must be 0 errors), then move it
     back and confirm with `ls` (it is gitignored, so `git status` will NOT tell you it is missing).
   - **Full gate:** clean `git clone` + `npm ci` + `VERCEL_ENV=preview npm run vercel-build`, with no
     `src/payload-types.ts` and no `.env.local` (set `DATABASE_URL`/`DATABASE_DIRECT_URL`/
     `PAYLOAD_SECRET`/`CENTRAL_SIGNING_SECRET` in the shell, pointing at the local Docker DB).
   - Gap `cms-gates-run-with-strict-types-but-vercel-builds-loose`: the root cause is NOT fixed.
     Options (adding `generate:types` to `build`, or committing `payload-types.ts` once the
     pre-existing strict-type casts are fixed — see the `.gitignore` comment) are a separate
     decision, out of scope here.
4. manual/live verification scoped to exactly what changed — the only tier that can confirm
   *behavior*, not just that the code compiles, lints, and builds

## Commands

| Command | What it does | Notes |
|---|---|---|
| `npm run typecheck` | `tsc --noEmit`, whole repo | strict; no partial/package-scoped variant |
| `npm run lint` | `next lint` (flat config, `eslint.config.mjs`) | not a deploy gate |
| `npm run build` | `payload generate:importmap && next build` | **MANDATORY gate as of 24-09-26** (see §Default Verification Order #3) — closest thing to an integration check; a bad Payload config, an import cycle, or a Next route-typing issue can fail here even when `typecheck` passed clean. Green locally ≠ green on Vercel — local builds see strict Payload types, Vercel builds loose ones (see §Default Verification Order #3 for the cheap loose-type gate). |
| `npm run db:status` | `tsx scripts/db-status.ts` | quick live DB-connectivity/migration-state check — closest thing to a smoke test |
| `npm run test:media-redirect` | `tsx --test src/lib/media-redirect.test.ts` (Node's built-in `node:test`) | unit tests for `src/lib/media-redirect.ts` only (R2 public URL formula, the shared R2 switch, the 302 redirect for old `/api/media/file` links); no DB, no network; not a general test runner |
| `npx tsx scripts/hub-probe.ts --setup / --check / --paging` | one-shot data-layer probe for the `/api/hub/*` route family (added APCGHub P4 / CMS-1, kept in `scripts/` for reuse by future CMS-N hub routes) | requires the Docker Postgres local stack running (see §Debugging Quick Reference); `--setup` seeds two `ContentEngines` fixture rows + articles and prints a fresh test token (never hardcode a token in code/plan/report); `--check` runs the read/leak/filter assertions; `--paging` runs mutation-based red/green checks on `scopedFindMultiTenant`'s pagination invariants. Not a general test runner — scoped to this one route family. |
| `npx tsx scripts/hub-probe.ts --setup2 / --nullorder / --check2` | CMS-2 (24-09-26) extensions to the same probe, for `/api/hub/tenants`+`/api/hub/taxonomy`+the extended `/api/hub/articles` (`q`/`pillar`/`sort=views`) | **run order matters and is NOT interchangeable with the CMS-1 trio**: `--setup`/`--check`/`--paging` must run BEFORE `--setup2` (which adds 201 pillars to `wad`, 12+ authors to `dtw`, and writes values into `dtw`'s previously-empty withheld fields — `contact`/`themeTokens`/`dashboards`/`socials`/`additionalDomains` — specifically so the `/tenants` leak-check test has something to leak if the allowlist regresses); `--paging`'s "at most 10 articles" assumption goes red for the wrong reason if run AFTER `--setup2`. `--nullorder` isolates the D14 null-ordering fix (see `process/context/integrations/all-integrations.md` §Cross-tenant reads EXTENDED) — run it on the unfixed helper first to confirm a genuine red (wrong article ids, not a crash), then again after the fix for green. `--check2` is the umbrella: 125 assertions across search-escaping, pillar filtering, tenant/taxonomy allowlists (recursive key-set diff + raw-body string grep for `readTokens`/`tokenHash`/`contact`/etc.), and auth (401/403) on all three routes. |
| `npx tsx scripts/hub-probe.ts --setup6 --out <file>` then `--check6 --in <file>` (also `--check6 --unit-only`, `--check6 --hooks-only`) | APCGHub P5.1 (06-10-26) probe for `POST /api/hub/articles`, `PATCH /api/hub/articles/{id}`, `GET …?view=edit` and the taxonomy composer `kinds` (header `scripts/hub-probe.ts:3948-3960`) | `--setup6` creates fixtures and writes one 0600 token file per engine (author engine = `hubRead`+`hubAuthor`, grant dtw, gcv, world-travel-brief; wad present but not granted) — tokens are never printed. `--check6 --in <file>` needs the dev server on `HUB_PROBE_BASE`; `--unit-only` runs group U with no DB and no server; `--hooks-only` runs group H (Local-API hook observations) with DB only. Refuses to run unless `DATABASE_URL` and `HUB_PROBE_BASE` are localhost/127.0.0.1/::1 (except `--unit-only`). Error bodies compared verbatim (status + reason + extras). Use a DISPOSABLE Postgres (recipe below). PR #25 reported hub 134/0 for the run; the whole family (`--check` 19, `--paging`, `--check2` 125, `--check3` 79, `--check4` 87, `--check5`) must stay green too. Not re-run by the context pass. |
| `npm run test:hub-article-images` | `tsx --test src/lib/hub-article-images.test.ts` — 16 tests (29-12-26) | `/api/hub/article-images` parameters, the two statements (rendered with `PgDialect`, no DB), row mapping, sanitizers |
| `npm run test:hub-media` | `tsx --test src/lib/hub-media-validate.test.ts src/lib/media-create.test.ts src/lib/hub-author-media-token.test.ts` — 113 tests (05-11-26; 100 at 2026-10-15) | P5.3 image upload validation, tenant media create, body image token module, plus direct-path cases; pure `node:test`, no DB; on `main` |
| `npm run test:hub-direct-upload` | `tsx --test src/lib/hub-direct-upload-pure.test.ts src/lib/hub-direct-upload-core.test.ts src/lib/hub-taxonomy-blocks.test.ts scripts/lib/r2-cors-rules.test.ts` — 85 tests (05-11-26) | hub direct image upload (sign + register, per-format pixel caps, staging config, taxonomy `blocked`, R2 CORS rules); injected fakes, no DB, no R2 |
| `npm run test:hub-pressroom` | `tsx --test src/lib/hub-pressroom.test.ts` — 10 tests (05-11-26) | hub may write single-home Pressroom as primary (`isHubBlockedPillar`), other engine-blocked pillars and secondary rows still refused, engine gate unchanged; fake Payload |
| `npm run test:hub-live` | `tsx --test src/lib/hub-author-live-pure.test.ts src/lib/hub-author-live-core.test.ts` — 27 tests (re-measured 05-11-26) | P5.4 live edit pure rules + core with injected fakes; on `main` |
| `npm run test:hub-focal` | `tsx --test src/lib/hub-hero-focal-pure.test.ts src/lib/hub-hero-focal-core.test.ts` — 42 tests (10-11-26) | hero focal point: parser/switch/columns, after-commit write through the real draft + live handlers with a fake Payload, tenant/hero guards, warnings (Media hook checks moved to `test:media-revalidate` 14-12-26; suite measured 42 after the move); branch `claude/hub-hero-focal-p1`, not merged |
| `npm run test:media-revalidate` | `tsx --test src/hooks/media-revalidate.test.ts` — 6 tests (14-12-26) | Media afterChange webhook (`src/hooks/media-revalidate.ts`): credit/caption/alt/focal change ⇒ one `articles:all` post for any tenant; no rendered change, create or `disableRevalidate` ⇒ none; failures logged, never thrown | `node:test`, injected tenant read + post, no DB, no network |
| `npm run test:hub-p56` | `tsx --test src/lib/hub-author-preview-pure.test.ts src/lib/hub-author-preview-core.test.ts src/lib/hub-taxonomy-create-pure.test.ts src/lib/hub-taxonomy-create-core.test.ts` — 127 tests (re-measured 05-11-26) | P5.6 preview mint + pen name / tag create; on `main` |
| `npx tsx scripts/hub-probe.ts --setup7/--check7`, `--setup8/--check8`, `--setup9/--check9`, `--setup10/--check10`, `--check11` | P5.2 / P5.3 / P5.4 / P5.6 route probes (headers in `scripts/hub-probe.ts:25-32`) | LOCAL disposable Postgres + local server only (the script refuses non-local `DATABASE_URL` / `HUB_PROBE_BASE`); `--check8` also guards R2; `--check10` has the hidden precondition above; tokens are written to 0600 files, never printed; counts in the header of this file |
| `npm run test:single-home` | `tsx --test src/lib/single-home-pillars.test.ts src/hooks/single-home-pillar.test.ts scripts/lib/local-db-guard.test.ts scripts/lib/gtp-taxonomy.test.ts scripts/lib/vowasia-taxonomy.test.ts scripts/lib/aer-taxonomy.test.ts scripts/lib/agr-taxonomy.test.ts scripts/lib/amb-taxonomy.test.ts scripts/lib/central-db-name-guard.test.ts scripts/lib/abb-taxonomy.test.ts` (10 files, 365 tests measured 05-11-26 on `a6d2780`; 355 before dtw Pressroom; 276 tests measured 20-10-26 after WAD Pressroom parity; 267 tests measured 16-10-26 on the PR #36 merged tree; 266 tests at vowasia launch P1, 13-10-26 on branch `claude/vowasia-launch`; 4 files / 212 tests before; 3 files, 181 tests at 05-10-26) | pure `node:test`, no DB, no network, no Payload instance (the rule module imports no value from `payload`; lookups take an injected `find`). Includes the local-DB guard's 27-URL accept/refuse table. Scoped to the single-home pillar rule, not a general runner. |
| `npm run test:migrate-gtp` | `tsx --test scripts/migrate/lib/*.test.ts` (83 tests, 20-10-26; 69 at 16-10-26) | pure `node:test` for the gtp migration libs (gtp-launch P4); no DB, no network |
| `npm run lint:migrate` | `eslint scripts/migrate` | lint gate for the migration tooling |
| `npm run probe:public-tags` (`npx tsx scripts/public-tags-probe.ts --preflight` first; `--compare <baseA> <baseB>` for the two-server additivity check) | `tsx scripts/public-tags-probe.ts` — `GET /api/public/tags`: published-only counting, duplicate rel, tenant isolation (both corrupt-rel directions), param algorithm (pure + HTTP), locale fallback, 401/404/OPTIONS/gzip/Vary, and query shape (exactly 1 statement on `articles_rels`, equal warm statement count at 50 vs 5,000 tags; needs `PUBLIC_TAGS_PROBE_PGLOG` = the disposable PG log with `log_statement=all`) | LOCAL disposable Postgres only (`assertLocalDb`, no override; loopback `PUBLIC_TAGS_PROBE_BASE`, default `http://127.0.0.1:3511`; fixture-token 200 before any assertion); run-tagged fixtures deleted in `finally`; 71/71 on 22-10-26. `next dev` prepends its own `Vary` tokens, so the probe checks the route's `Origin`/`Accept-Encoding` part and equality with `/authors` |
| `npm run test:engine-hero` | `tsx --test` on 5 files (`engine-hero-replace-pure`, `engine-hero-upload`, `hooks/hero-swap-bookkeeping`, `scoped-update`, `engine-hero-replace-core`), 160 tests (01-12-26; 156 on 10-11-26 after the review fixes, 139 before); the upload tests use real sharp-generated images (the strict path decodes the header) | `node:test`, fake Payload / fetch / DNS / lock, no DB, no network |
| `npm run probe:hero-replace` | `tsx scripts/hero-replace-probe.ts` — `POST /api/engine/articles/hero` cases HP1-HP12 (auth, switch, 404, 409, replace, noop, legacy shape, translations, intake unchanged, pending draft, concurrent Hide via Payload tx and raw SQL) | LOCAL disposable Postgres + `next dev` (default `PROBE_BASE_URL=http://127.0.0.1:3511`); server env `ENGINE_HERO_REPLACE_TENANTS=dtw ENGINE_HERO_REPLACE_ALLOW_LOCAL=true CENTRAL_SIGNING_SECRET=<same as the probe>`; needs `npm run db:seed`; creates its own engines/authors/media/articles and restores the dtw tenant in `finally`. HP12 calls the core in-process with an empty host list (no server env needed). 72/72 on 10-11-26 (69/69 before the review fixes) |
| `npm run test:engine-body-images` | `tsx --test` on the body-images files (`intake-body-images`, `intake-body-images-place`, `intake-body-images-core`, `engine-body-images-switch`), 64 tests (01-12-26; 56 before the EVL fix cycle); covers parse/limits, placement, gate, fail-closed host list, reuse, 20 s deadline (never-resolving `find`), partial failure, byte-identical when off | `node:test`, fake Payload / fetch / DNS, no DB, no network |
| `npm run probe:body-images` | `tsx scripts/body-images-probe.ts` — cases (a) create with 3 images, (b) two refreshes idempotent, (c) switch off identical with/without field, (d) other tenant untouched, (e) host not allowed, (f) filename collision, (g) timing, response summary 41/41 (01-12-26) | LOCAL disposable PG16 (initdb as `postgres`, scratchpad parents need `o+x`) + `npm run db:seed` (`PAYLOAD_DB_PUSH=true`) + `next dev -p 3511` (webpack, own pgid) with `ENGINE_BODY_IMAGES_TENANTS=dtw ENGINE_BODY_IMAGES_URL_HOSTS=127.0.0.1 ENGINE_BODY_IMAGES_ALLOW_LOCAL=true CENTRAL_SIGNING_SECRET=<same>`; the probe process needs `DATABASE_URL`, `PAYLOAD_SECRET`, `CENTRAL_SIGNING_SECRET`; set `PROBE_BASE_URL=http://127.0.0.1:3511` |
| `npm run probe:gtp` | `tsx scripts/gtp-probe.ts` | LOCAL disposable Postgres only (like `probe:single-home`) |
| `npm run rehearse:gtp` | `bash scripts/migrate/fixtures/gtp-legacy/rehearse-gtp.sh` | scripted fixture rehearsal; needs Docker or native PG16; slow (about 30 min observed, load stalls retried); synthetic fixture only, does not prove the real source |
| `npm run probe:single-home` (`-- --http` adds live REST + GraphQL) | `tsx scripts/single-home-probe.ts` — Local API checks: draft saves, `{$push}`, rename / tenant-move / delete guards (incl. draft-only version and newsletter references), world-travel-brief negative control (fixture-only pressroom row), gcv, wad AND dtw pressroom single-home checks (V1/V3/V4/V6 rejects, authorless publish, wad ordinary pillar still needs an author, rename/move/delete-in-use), the scripts path; `--http` also runs the GraphQL `restoreVersion` + `update` in ONE request probe (sub-section and `exclusive` variants — the case where Payload skips its backfill) | requires a DISPOSABLE LOCAL Postgres: it hard-refuses any non-local `DATABASE_URL` (`scripts/lib/local-db-guard.ts`, no override), creates AND deletes rows (run-tagged, cleaned in `finally`), needs `npm run db:seed` first (`--http` needs a running CMS at `SINGLE_HOME_PROBE_BASE`, default `http://127.0.0.1:3511`, and logs in with `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`). 85/85 fresh, 95/95 with `--http` (04-11-26, OTW Pressroom, `[DTW]` section; 76/76 and 86/86 at 20-10-26 WAD Pressroom parity; 66/66 and 76/76 at 05-10-26 GCV parity; was 59/59 and 69/69). Seed with `SEED_INCLUDE_PRESSROOM=true` for parity or let the probe create/remove the row itself. A benign `(cleanup) could not delete pillars N: Not Found` line at the end is pre-existing (probe double-delete bookkeeping), not a failure. |

There is no `npm test`. Do not add one to a plan's test-gate list without first adding an actual
test framework as its own, explicitly-scoped piece of work — that is a real, separate project, not
a one-line addition. (`test:media-redirect` and `test:single-home` are scoped `node:test` scripts, not a
framework.)

## Debugging Quick Reference

- **No CI**: `.github/` does not exist in this repo at all (not just an empty `workflows/` — the
  whole directory is absent, confirmed directly). Nothing runs typecheck/lint automatically on push
  or PR; a broken build is only caught at Vercel deploy time or by a human running the commands
  above locally.
- **Lint never gates a deploy**: see `next.config.ts`'s `eslint.ignoreDuringBuilds`. Do not report
  "lint failed, so I stopped" as equivalent to a blocking error.
- **Local dev DB vs. deployed DB use different schema-sync strategies**: local Docker Postgres uses
  `PAYLOAD_DB_PUSH=true` (schema synced live from collection config on boot, no migration file
  needed); deployed environments use committed migrations only, applied automatically as part of
  `vercel-build`. A local-only schema drift will not show up as a typecheck/lint failure — it shows
  up as a runtime DB error. See `process/context/database/all-database.md` §Migrations.
- **`src/payload-types.ts` can go stale**: if a collection's fields change, regenerate it
  (`npm run payload:generate-types`) before trusting `typecheck` — a stale generated-types file can
  make `typecheck` pass against types that no longer match the real schema.
- **`PAYLOAD_DB_PUSH=true` silently hides missing migrations.** `.env.docker.example:18` turns it on
  for local dev, which makes Payload sync the live collection config straight onto the schema on
  boot — including any brand-new field, with no migration file needed. This means a bootable,
  fully-working local dev server is **not evidence** that the corresponding migration exists or is
  correct: verified directly (APCGHub P4 / CMS-1) that a route/probe suite passing 19/19 and 17/17
  under `PUSH=true` completely failed to notice production would be missing the column entirely.
  **Any test of a schema change must additionally be run with `PAYLOAD_DB_PUSH=false` plus the real
  migration applied**, matching how `vercel-build`/`migrate-prod.mjs` actually runs in deployed
  environments — `PUSH=true` alone is not a valid verification of a schema change.
- **Docker daemon may need a manual start in this sandbox**: if `docker compose up -d` fails because
  the daemon isn't running, `sudo -n dockerd &` (non-interactive) was the working fix in this
  environment (24-09-26); daemon state may differ session to session.
- **Local dev server port is 3508, not 3000.** `docker-compose.yml`'s own comment and
  `.env.docker.example` both say `localhost:3000` — this is a pre-existing documentation error;
  the real port comes from `package.json`'s `next dev -p 3508`. Don't trust the compose-file comment
  for the URL; check `package.json` or pass the base URL explicitly to any script that calls the
  local server (e.g. `scripts/hub-probe.ts` reads `HUB_PROBE_BASE`).
- **`scripts/seed.ts` died partway through, at the Podcasts fixture, until CMS-2 patched it
  (24-09-26)** (`ValidationError: The following field is invalid: Youtube Url`, thrown from
  `scripts/seed.ts:348`) — a pre-existing bug, confirmed to still reproduce on unpatched `6adbb7a`.
  It seeds tenants first, so an unpatched `db:seed` run left you with a **partial** tenant set (the 4
  tenants the pre-CMS-2 fixture data declared: `brief-asia`, `dtw`, `world-travel-brief`, `gcv` — and
  NEVER `wad`, since the fixture didn't declare it at all) rather than failing cleanly with zero
  data. CMS-2's patch (`70232a5`) adds a valid `youtubeUrl` to the 3 podcast fixtures and a `wad`
  tenant fixture, so seed now completes and produces all 5 tenants. Any local test that assumes "N
  tenants seeded" should still verify the actual count after seeding rather than trusting the
  fixture file's declared count, in case the fixture changes again.
- **CORRECTED (24-09-26, was wrong in an earlier version of this note): local seed tenant slugs DO
  match production.** This file previously claimed local seed slugs (`brief-asia`,
  `world-travel-brief`) do NOT match what `content-engine`'s intake clients send in production
  (claiming production uses `briefasia`/`wtb`). That was backwards — the production
  `publicationId` values, confirmed directly from the sending code
  (`content-engine admin/src/lib/briefasia-intake-client.ts:184`, `wtb-intake-client.ts:177`), ARE
  `brief-asia` and `world-travel-brief`, matching the local seed exactly. See
  `process/context/all-context.md` §Open Questions, gap `cms-context-tenant-slugs-stale` (now
  resolved) for the full correction, and `process/context/database/all-database.md` §Tenants for the
  corrected slug list.
- **Disposable one-shot local Postgres 16, used for CMS-2's `/tenants`+`/taxonomy` data-shape
  checks instead of the Docker stack** (24-09-26). The Docker stack's data volume
  (`apcg-cms_central_cms_pgdata`) already held the CMS-1 session's data, and CMS-2 needed a
  guaranteed-clean DB without writing into it, so CMS-2 used a scratch instance:
  `P=$(mktemp -d /tmp/cms2-pg.XXXX); chown postgres:postgres $P`, then as the `postgres` user
  `initdb -D $P/data` and `pg_ctl -D $P/data -o '-p 54326 -k $P' -l $P/pg.log -w start` (exact
  command: the CMS-2 plan's checklist step 4 in content-engine). It is `/tmp`, not the session
  scratchpad, because `initdb`/`pg_ctl` refuse to run as root and the `postgres` user cannot enter
  the scratchpad (its parent `/tmp/claude-0` is `drwx------ root`). **TCP port 54326 is the port
  `.env.local`'s `DATABASE_URL`/`DATABASE_DIRECT_URL` already point at** (the Docker stack's host
  port), so `.env.local` is NOT edited — the Docker Postgres must simply be stopped so the port is
  free; `-k $P` only moves the Unix socket into the temp dir. Then
  `PAYLOAD_DB_PUSH=true npm run payload:migrate` (or just booting the dev server, which pushes
  schema on boot) to get a clean schema. **Cleanup is mandatory and must include**: stop the dev
  server (do NOT `pkill -f "next dev"` — it kills the invoking shell too, use the tracked PID or
  `next dev`'s own `Ctrl-C` semantics via a scoped process group instead), `pg_ctl -m fast stop`
  (as `postgres`), `rm -rf $P`, and compare `.env.local`'s sha256 before/after to prove it was never
  touched. This pattern
  is reusable for any future CMS-N work that needs a schema state the shared Docker volume doesn't
  have (e.g. testing a fresh migration against an empty DB, or testing `PAYLOAD_DB_PUSH=false` +
  real migrations rather than push-sync — see the `PAYLOAD_DB_PUSH=true` gap above).
- **Single-home probe recipe notes (05-10-26).** Reuse the disposable-PG pattern above, plus: PG16
  binaries are not on PATH in this sandbox, so run them as the `postgres` user
  (`runuser -u postgres -- <pg16 bin dir>/initdb ...` / `pg_ctl ...`; `initdb`/`pg_ctl` refuse root).
  **Preview and Production share ONE database**, so any Vercel Preview/Production environment is
  read-only for verification ("Env-P is read-only"): never run the probe or any write script against a
  deployed environment — the local-DB guard refuses it anyway. A GraphQL `restoreVersionX` + `updateX`
  in one request is a distinct code path from two requests (Payload shares `req.context` and skips the
  absent-key backfill under `isRestoringVersion`); test it explicitly for any hook that reads
  `originalDoc`/`data`. The probe deletes `translation_jobs` rows first because of the pre-existing
  FK issue noted in `database/all-database.md`.
- **Clean-clone build gate is now a standing pre-push check, not a one-off.** CMS-1 discovered the
  Vercel loose-Payload-types build gap (see §Default Verification Order #3); CMS-2 reused the exact
  same gate (`git clone` to a scratch dir with no `src/payload-types.ts`, `npm ci`,
  `VERCEL_ENV=preview npm run vercel-build`) as a standard pre-push step and it passed clean on the
  first try — treat this as evidence the gate is worth keeping in the default order for every future
  hub-route change, not just the one that originally surfaced the bug.
- **A `grep`/consumption-point check with a file-extension filter is a conditional result, not an
  absolute fact about the codebase.** A prior pass concluded `ENGINE_ACTIONS` had "exactly 2"
  consumption points using `grep --include=*.ts`, which silently excluded `.tsx` — the real count
  was 3, the third being a `.tsx` Console form (see
  `process/context/integrations/all-integrations.md` §Cross-tenant reads). When citing a grep result
  as evidence in a plan/report, **state the exact command run, including any filter flags** — a
  reader needs to know the scope of what was actually checked, not just the conclusion. Prefer
  running consumption-point checks with no extension filter (`grep -rn "SYMBOL" src/`) as the
  default, and only narrow afterward if the unfiltered result is too noisy to read.

## Known Gaps

- No general test framework (unit / integration / e2e) — the single largest testing gap in this
  repo; the only automated tests are the scoped `npm run test:media-redirect` (`src/lib/media-redirect.ts`) and `npm run test:single-home` (single-home pillar rule), plus the local-only `probe:single-home`.
- No CI.
- No automated regression check for the public API's response *shape* (the cross-repo wire
  contracts in `process/context/integrations/all-integrations.md`) — a field accidentally dropped or
  renamed would currently only be caught by a consuming frontend breaking, not by anything in this
  repo itself.
- `scripts/hub-probe.ts` query-count is not measured (gap `cms2-query-count-not-measured`, CMS-2) —
  the probe asserts response *correctness*, not how many DB round trips each `/api/hub/*` call makes
  per tenant; no automated check would catch a future change that turns one query into N.
