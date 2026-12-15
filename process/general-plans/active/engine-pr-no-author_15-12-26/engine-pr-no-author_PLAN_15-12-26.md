---
name: plan:engine-pr-no-author
description: "Engine intake: a press release filed in the tenant's Press Room (press-release exception) may come without a byline and is created with no author; every other empty byline keeps the 400"
date: 15-12-26
---
# Engine press release without an author — PLAN NOTE (SIMPLE)

**Date**: 15-12-26
**Status**: 🔨 CODE DONE on branch `claude/pr-press-room-no-author` (from `origin/main` `c6fc699`), NOT merged, NOT deployed
**Complexity**: SIMPLE

TL;DR: owner rule (15-12-26): a PR article needs no author and normally never has one. Central used to answer 400
`missing byline (required author)` for every engine create, so the content engine had to send a machine-picked name
even for Press Room articles. Now a press release under the existing press-release exception (`pressRelease: true` +
the tenant's single-home Press Room) may come with an empty byline and is created with NO author. No migration, no
env change.

## Overview

- Source of the spec: the owner-approved orchestrator brief of 15-12-26 (no separate SPEC/INNOVATE; this note records it).
- Context read: `process/context/all-context.md`, `process/context/integrations/all-integrations.md`
  (§Single-home pillar rule, §Press-release exception), `process/context/tests/all-tests.md`.
- Prior art: `process/general-plans/completed/pressroom-optional-author_05-10-26/` (made `Articles.author`
  optional for single-home pillars via `articleAuthorValidate`; this change is the engine-intake half).

## Acceptance Criteria

1. Press release (exception holds) + empty byline ⇒ 201, `author` NULL, no author record looked up or created.
2. Press release + non-empty byline ⇒ author matched by exact name or created, as before.
3. Any other engine create with an empty byline ⇒ 400 `missing byline (required author)` (text unchanged),
   including an ordinary pillar sent with `pressRelease: true` and the asn daily brief.
4. Press release whose pillar is engine-blocked but not single-home (gcv `exclusive`, …) ⇒ the existing 422.
5. Refresh (`refreshExisting`) never reads the byline and never writes `author`.
6. One rule: the author step reuses `isEnginePressReleaseException`; no second copy of the Press Room logic.
7. The Articles `author` validate accepts the author-less single-home article on create and on later saves.

## Touchpoints

- `src/lib/engine-intake-author.ts` (NEW): `engineIntakeAuthorStep(tenantSlug, body, byline)` ⇒
  `resolve` | `none` | `refuse`; `MISSING_BYLINE_REASON`.
- `src/app/api/engine/intake/route.ts`: the create path calls the step where `if (!byline) … 400` sat;
  `resolveOrCreateAuthor` only on `resolve`, else `author: undefined`; header doc line.
- `src/lib/engine-intake-author.test.ts` (NEW, 27 tests) wired into `npm run test:engine-press` (`package.json`).
- `src/hooks/single-home-pillar.test.ts`: +1 engine-create case for `articleAuthorValidate`.
- Docs: `docs/08-content-engine-integration.md` (400 row + "Press releases have no author"),
  `process/context/integrations/all-integrations.md`.

## Public Contracts

- `POST /api/engine/intake`: a request that used to get 400 (press release, empty byline) now gets 201; every other
  response unchanged. Response bodies unchanged.
- `/api/public/articles*`: such an article has `"author": null` (already possible for editor-written Press Room
  articles since apcg-cms#27). The web apps must render it; another agent checks them.

## Blast Radius

2 source files (1 new), 2 test files (1 new), `package.json` script, 2 docs. No schema, no migration, no env, no
auth surface. Risk class: public API contract (one 400 becomes 201 for a narrow, explicitly marked request).

## Verification Evidence

| Gate | Result (15-12-26) |
|---|---|
| `npm run typecheck` | clean before and after |
| `npm run lint` | 0 errors, 20 warnings before and after (all pre-existing) |
| all 22 `test:*` scripts | 1601 tests before, 1629 after, 0 failed (`test:engine-press` 27 ⇒ 54, `test:single-home` 390 ⇒ 391) |
| mutations (rule off / byline ignored on PR / route always resolves) | 7, 6 and 1 tests red respectively |
| in-process probe, disposable PG16, real route handlers (not kept) | 26/26 after; 15/26 on the old route (400 on the press release) |

Not verified: Payload admin UI, Console UI, the four web apps, production.

## Phase Completion Rules

Code-complete when the gates above are green; done only after the owner merges, Central deploys BEFORE the content
engine stops sending a byline for press releases, and one real press release lands with no author and renders on
its site.

## Implementation Checklist

- [x] Author step module + route wiring
- [x] Tests (pure mirror, static wiring, hook case) + mutation check
- [x] Consumer null-safety audit (see integrations context)
- [x] Docs 08 + integrations context
- [x] Typecheck, lint, all scoped tests; disposable-PG probe
- [ ] Owner: merge, deploy Central, then the content-engine change

## Validate Contract

generated-by: none (VALIDATE skipped: owner-approved narrow change, the brief is the spec)
date: 2026-12-15
Gates used: `npm run typecheck`, `npm run lint`, every `npm run test:*` script.

## Resume and Execution Handoff

1. Plan: this file. 2. Branch `claude/pr-press-room-no-author`, pushed; PR opened by the orchestrator.
3. Next Step: owner merge + deploy Central, then the content-engine PR lane stops sending a byline; then UPDATE PROCESS
to archive this note.
