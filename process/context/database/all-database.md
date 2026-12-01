---
name: context:all-database
description: "Payload collections, Postgres schema/migrations, the tenant/engine data model, and the two data-access lanes (Payload Local API vs Console's read-only Drizzle) — database context group entrypoint"
keywords: database, schema, migration, migrations, postgres, drizzle, payload, collection, collections, tenant, tenants, multi-tenant, articles, workflow status, content type, console, dashboard, drizzle-kit
related: [context:all-integrations]
date: 06-10-26
metadata:
  read_when: "schema/collection changes, migrations, tenant data model, or the console's Drizzle read layer"
---

# Database Context

Last updated: 2026-10-27 (AsiaMaterialsBrief: migration `20261027_000000_add_amb_booth_halls` adds four values to `enum_booths_hall` (`brands`, `design-studios`, `distributors-showrooms`, `country-pavilions`) with `ALTER TYPE ... ADD VALUE IF NOT EXISTS`; nothing else; `down` is a documented no-op (Postgres cannot drop enum values). Which halls a tenant may use is code (`BOOTH_HALLS_BY_TENANT`, `src/lib/booth-halls.ts`). Ran clean on a disposable local PG16 after every earlier migration. Branch only, not merged/applied.)

Previously: 2026-10-22 (AsiaBeautyBrief: NEW collection `booths` (feature `exhibition`, tenant-scoped, tables `booths`, `booths_capabilities`, `booths_rels`) and column `tenants.features_exhibition`, migration `20261022_000000_add_booths_exhibition` (hand-trimmed from `migrate:create`: the json snapshot is stale since 20260824, so the generator re-emits earlier hand-written migrations; never ship its raw output). Branch only, not merged/applied) Previously: 2026-10-15 (APCGHub P5.1b–P5.6: NO new migration or column after P5.1's `hub_author`; P5.3 media, P5.4 live edit and P5.6 preview / pen-name / tag routes write only through existing collections, and the SEO title/meta migration is NOT in this repo (it is a patch kept in the content-engine repo; it would add `articles.seo_title`, `articles.seo_description`, `_articles_v.version_seo_title`, `_articles_v.version_seo_description`). **Hazard for §Migrations:** `payload migrate` and `scripts/migrate-prod.mjs` read `src/migrations/` BY FILE (not `index.ts`, per `node_modules/payload/dist/database/migrations/readMigrationFiles.js`); production builds run them, Preview builds skip them but share the DB, so a migration file merged to `main` runs as DDL at the next production deploy and a PR carrying one breaks Preview reads until the columns exist. Details: `all-context.md` §Open Questions) Previously: 2026-10-06 (APCGHub P5.1: new `content_engines.hub_author` boolean column, migration `20260930_000000_add_content_engines_hub_author`, flag `ContentEngines.hubAuthor`; see §ContentEngines and §Migrations). Previously: 2026-10-05 (taxonomy hook + FK facts section for the single-home pillar rule). Previously: 2026-09-24 (APCGHub P4 / CMS-1 — `ContentEngines.hubRead` field + migration, and five migration-writing pitfalls found while adding it, see §Migrations)

Previously: 2026-10-12 (gtp tenant `gtp` groundwork on branch `claude/clever-gates-h5xyd8`: NO migration and no schema change; `SINGLE_HOME_PILLARS`/`ENGINE_BLOCKED_PILLARS` gain `gtp` entries in code only; production rows come from the owner script `audit:add-gtp-taxonomy`; see `integrations/all-integrations.md` §GTP tenant rules). Previously: 2026-10-06 (APCGHub P5.1: new `content_engines.hub_author` boolean column, migration `20260930_000000_add_content_engines_hub_author`, flag `ContentEngines.hubAuthor`; see §ContentEngines and §Migrations). Previously: 2026-10-05 (taxonomy hook + FK facts section for the single-home pillar rule). Previously: 2026-09-24 (APCGHub P4 / CMS-1 — `ContentEngines.hubRead` field + migration, and five migration-writing pitfalls found while adding it, see §Migrations)

This is the canonical database context entrypoint for **apcg-cms** (Central CMS).

Use it after `process/context/all-context.md` when the task needs the Payload schema, the
tenant/engine data model, migration workflow, or the two data-access lanes this repo uses.

For product-level "what does each module mean to an editor" narrative (not engineering schema
detail), read `docs/04-modules-and-data-model.md` instead — this group covers the *engineering*
shape; that doc covers the *business* shape. They are complementary, not duplicates.

---

## Scope

This group covers:

- The 26 Payload collections (`src/collections/*.ts`) and which are global vs tenant-scoped
- The `Tenants` collection as the site/publication registry (fields, feature flags, read tokens)
- The `ContentEngines` collection (machine identity registry) and `ActivityLog` (audit stream)
- Migration workflow (`src/migrations/`, `payload:migrate`, local `PAYLOAD_DB_PUSH`)
- The **two data-access lanes**: Payload Local API (hooks/access/versions run) vs the Console's
  read-only Drizzle layer (`src/console/data/`, bypasses Payload for aggregation speed)
- The dual article-status model (`_status` vs `workflowStatus`) and why public visibility keys off
  only one of them
- Locale/i18n configuration (`src/lib/locales.ts`) as it relates to localized fields

It does not cover:

- Auth/authorization mechanics (bearer tokens, read tokens, session, access-function factories) —
  those live in `process/context/integrations/all-integrations.md`
- API route contracts (request/response shapes) — also in the `integrations` group
- Business/editorial process (who approves what, roles) — `docs/03-roles-and-permissions.md`

---

## Read When

Read this entrypoint when:

- adding, removing, or changing a Payload collection or field
- writing or reviewing a migration
- deciding whether a new read path should use the Payload Local API or raw Drizzle
- investigating an article's public-visibility status (`_status` vs `workflowStatus`)
- working on the Console (`/console`) dashboards or its `src/console/data/` layer
- understanding what `Tenants` fields exist before adding a new per-tenant setting

## Quick Routing

- use `payload.config.ts` for the collection list, the `@payloadcms/plugin-multi-tenant`
  configuration (which collections are tenant-scoped, the `tenants` array row shape), R2 storage
  wiring, and locales
- use `src/collections/Tenants.ts` for the full site/publication registry field list (identity,
  brand, language, SEO, contact, feature flags, engine governance, hashed read tokens)
- use `src/collections/ContentEngines.ts` and `src/collections/ActivityLog.ts` for the two other
  global (non-tenant-scoped) collections
- use `src/migrations/` for the actual migration history (paired `.ts` + `.json` per migration)
- use `src/console/data/schema.ts` + `src/console/data/db.ts` for the read-only Drizzle mirror of
  the Payload-managed schema
- use `docs/04-modules-and-data-model.md` for the product-facing description of each module
- use `docs/12-migration.md` for the cross-repo cutover/import runbook (legacy site → Central)

## Source Paths

- `process/context/database/all-database.md` (this file, the entrypoint)

No deeper `database/` docs exist yet. Add routing entries here if this file grows past ~800 lines
or a sub-topic (e.g. a full migration runbook) becomes durable and reused enough to split out.

## Update Triggers

Update this group when:

- a collection is added/removed, or a tenant-scoped vs global collection changes category
- the migration workflow changes (e.g. `PAYLOAD_DB_PUSH` deprecated, a new migration tool adopted)
- the Console's Drizzle schema mirror (`src/console/data/schema.ts`) drifts from Payload's real
  schema in a way future agents should know about
- the dual-status (`_status`/`workflowStatus`) model changes (e.g. if `_status` ever becomes part
  of the public visibility filter)
- a new global (non-tenant-scoped) collection is added alongside `Tenants`/`Users`/`Countries`/
  `ContentEngines`/`ActivityLog`

---

## Collections (26 total, `payload.config.ts:93-124`)

**Global / not tenant-scoped** (5): `Tenants`, `Users`, `Countries`, `ContentEngines`, `ActivityLog`.

**Tenant-scoped** (21, listed in `multiTenantPlugin({ collections: {...} })`,
`payload.config.ts:176-199`): `Media`, `VideoMedia`, `Authors`, `Pillars`, `SubSections`, `Cities`,
`Sectors`, `Tags`, `Articles`, `Newsletters`, `Podcasts`, `Corrections`, `Subscribers`,
`SponsorSlots`, `MarketSnapshots`, `FxRates`, `FundingRows`, `AiLeaderboardRows`, `TrendingBlocks`,
`WireDrops`, `Menus`, `EngineConflictLog`, `TranslationJobs`. The `multiTenantPlugin` injects a
required `tenant` relationship field into each and scopes the Payload **admin** list/edit views by
the currently-selected tenant. It does **not** scope machine or public traffic — see
`process/context/integrations/all-integrations.md` for why every route handler must use
`src/lib/scoped.ts` instead.

`FEATURE_COLLECTIONS` (`src/lib/constants.ts:171-183`) maps each of the 11 `FeatureKey` flags
(`articles`, `newsletters`, `podcasts`, `marketData`, `sponsorSlots`, `wireDrops`, `corrections`,
`translations`, `dashboards`, `citiesMap`, `video`) to the collection slug(s) it gates. A disabled
feature is hidden in admin, 404s in the public API, and is rejected by engine intake — the gate is
checked independently in each surface, not centrally enforced by Payload.

### Tenants — the site/publication registry

`src/collections/Tenants.ts`. One row per publication. Live `slug` values, confirmed 2026-09-24
against the content-engine intake clients that actually send `publicationId` in production
(`content-engine admin/src/lib/briefasia-intake-client.ts:184`, `wtb-intake-client.ts:177`) and
independently by a CMS-2 probe against a local seed: **`gcv`, `wad`, `dtw`, `brief-asia`,
`world-travel-brief`** — NOT `briefasia`/`wtb` (an earlier version of this file had that wrong; see
`all-context.md` §Open Questions, gap `cms-context-tenant-slugs-stale`, now resolved). This file
still does not hardcode which slugs exist as a runtime constraint — confirm the current live set with
a direct `payload.find({collection:'tenants'})` or the Console's tenant list if a tenant may have
been added/removed since. Field groups:

- **Identity** (system-admin only after creation): `slug` (stable `publicationId`, must match the
  content-engine registry id, "Never change after launch" — `Tenants.ts:88`), `status`
  (`active`/`suspended`/`archived`), `domain`/`additionalDomains`/`frontendUrl`.
- **Brand** (website-admin editable): `logo`, `brandColor`, `brand.{faviconUrl,ogImageDefault,themeTokens}`.
- **Language** (system-admin only): `defaultLanguage`, `supportedLanguages` (subset of the platform's
  20-locale list, `src/lib/locales.ts`), `timezone` (default `Asia/Singapore`).
- **SEO / contact / socials** (website-admin editable).
- **`features`** (system-admin only): the 11 `FeatureKey` checkboxes described above.
- **`dashboards`** group: DTW AI Leaderboard methodology/disclaimer copy in 3 languages
  (`en`/`vi`/`ind` — **note the Indonesian key is `ind`, not `id`**: Payload's Postgres/Drizzle
  adapter silently drops any field literally named `id` at any nesting depth, `Tenants.ts:222-226`).
- **Engine governance**: `allowedEngines` (convenience relationship; source of truth is actually
  `ContentEngines.allowedTenants`, the reverse side), `autoPublishEngineDrafts` (per-tenant: engine
  drafts land `published` instead of `pending_review` — used during cutover for a site that
  auto-published on its old standalone CMS).
- **`readTokens`** (system-admin only, hashed): the per-tenant public-API credential array. See the
  `integrations` group for how it is consumed.

**Security note carried in the collection's own comment** (`Tenants.ts:22-51`): `defaultPopulate`
here is a **deny-list** (`{readTokens:false}`), the opposite of `ContentEngines`'/`Users`' allow-list
style — deliberately, because most `Tenants` fields ARE legitimately read by frontends, so an
allow-list risks silently stripping a field a reader actually consumes. Any **new** secret-bearing
field added to `Tenants` must be added to this deny-list explicitly; nothing enforces that
automatically.

### ContentEngines — machine identity registry

`src/collections/ContentEngines.ts`. Each machine caller (crawler, AI writer, translator, finance
feed, podcast generator, importer — `ENGINE_TYPES`, `src/lib/constants.ts:103-112`) is its own row
with its own hashed token (`tokenHash` via `hashToken()`, `src/lib/crypto.ts`), its own
`allowedTenants` (relationship, `hasMany`), and its own `allowedActions` (subset of
`ENGINE_ACTIONS`, `src/lib/constants.ts:91-101`: `create_article`, `update_article`,
`create_translation`, `update_translation`, `upload_media`, `create_podcast`,
`update_market_data`, `import`). No shared all-powerful credential exists — suspending one engine
(`status: suspended|revoked`) never affects another. A separate boolean field, **`hubRead`**
(checkbox, `defaultValue:false`, migration `20260924_000000_add_content_engines_hub_read` — see
§Migrations pitfall #3 for why this is NOT just another `ENGINE_ACTIONS` value), gates the
cross-tenant hub read path (`authenticateHubEngine()`, see
`process/context/integrations/all-integrations.md` §Cross-tenant reads) — deliberately kept outside
`allowedActions` so it does not surface on `/console/engines`' hand-written checkbox form. Two more booleans of the same shape follow it: **`hubWrite`** (CMS-3, status route; migration `20260925_000000_add_content_engines_hub_write`) and **`hubAuthor`** (APCGHub P5.1, 2026-10-06; `ContentEngines.ts:184-192`; migration `20260930_000000_add_content_engines_hub_author`: `hub_author boolean DEFAULT false`, `IF NOT EXISTS`, `SET LOCAL lock_timeout='5s'`, has a `down`, hand-written with no `.json` snapshot). `hubAuthor` gates the hub text-draft routes (`integrations/all-integrations.md` §AUTHOR DRAFTS). Operational facts: `Articles.lastEngine` is an FK to this collection with `ON DELETE SET NULL`, so deleting the author engine record orphans every hub draft (they read as not hub-authored); create the record in the Console (`rawToken` is virtual, hence read-only in `/admin`), then tick the hub flags in `/admin`. `rawToken` is a `virtual` field: paste a fresh
token, the `beforeChange` hook hashes it and clears the plaintext; it is shown to a human exactly
once. `defaultPopulate` here is an **allow-list** (`{name,engineType,status}`, `ContentEngines.ts:43-47`)
— see the `integrations` group for why this matters on public routes (`Articles.lastEngine`
populates through this collection).

### ActivityLog — append-only event stream

`src/collections/ActivityLog.ts`. `create: () => false` at the Payload access layer — the **only**
way a row is written is `logActivity()` (`src/lib/activity.ts`) calling `payload.create` with
`overrideAccess: true`. `read` is scoped to `memberTenantIds` (or all, for `isSystemAdmin`); `tenant`
is a **plain optional** relationship (not plugin-managed) because some events are global (e.g. an
engine-auth failure before any tenant is resolved). `eventType` is one of 19 values
(`ACTIVITY_EVENTS`, `src/lib/constants.ts:142-163`: article lifecycle, engine write
accepted/skipped, conflict logged, translation lifecycle, auth/tenant/action denials, media
uploaded, membership changed, integration error, pin expired). Per its own docstring this exists so
monitoring reports (counts per tenant/status, human vs engine, translation health, engine health,
blocked overwrites) "can be built later WITHOUT new modeling" — as of this scan there is no such
dashboard beyond the raw admin list and the Console's `stats.ts` aggregations (below); treat it as
instrumentation-only today, not a finished reporting feature.

### Countries — global reference data

Looked up by ISO code, **not** tenant-scoped (`src/app/api/engine/intake/route.ts:479-491`
resolves country ids via a plain `payload.find` with no tenant filter — this is the one collection
where that is correct, not a bug).

---

## Booths (AsiaBeautyBrief, 2026-10-22, branch only)

`src/collections/Booths.ts`, slug `booths`, feature `exhibition`, admin group Exhibition. Fields:
name, slug (unique per tenant: hook + `booths_tenant_slug_idx`), published (checkbox, public
gate), hall (enum, 6 values = `ABB_EXHIBITION_HALLS`), typeLine, city, country, verified, tier
(basic|verified|premium), summary, about (Lexical), capabilities[] (category, formats, moq,
leadTime), atAGlance group, logo/catalog (upload media; media is image-only today), website,
inquiryEmail, articles (hasMany, same tenant; the link lives on the booth, Articles unchanged).
The Console Drizzle schema has `featuresExhibition`.

## The dual article-status model (read this before touching Articles visibility)

`Articles` carries **two independent status fields** that are easy to confuse:

| Field | Owner | Surface |
|---|---|---|
| `_status` (`draft` \| `published`) | Payload's native versions engine | Admin's Publish / Unpublish / Save Draft buttons |
| `workflowStatus` (7 values: `draft`, `pending_review`, `approved`, `scheduled`, `published`, `hidden`, `archived` — `ARTICLE_STATUSES`, `src/lib/constants.ts:48-57`) | This repo's own editorial model | The Workflow tab / engine intake / cron publish |

**Public visibility is gated on `workflowStatus === "published"` alone** — `_status` is
deliberately **not** filtered (`src/lib/scoped.ts:36-51` docblock; enforced at
`src/app/api/public/articles/route.ts:108` and the `[slug]` route). This is load-bearing, not an
oversight: roughly 3,300 imported articles (the August 2026 cutover import, across all live
tenants) sit at `_status:"draft"` + `workflowStatus:"published"` and are correctly live — an
`_status` filter would hide most of every site's archive.

`syncNativePublish` (`src/hooks/article-workflow.ts`) syncs **one direction only**: a human clicking
the native Payload "Publish" button raises `workflowStatus` to `published`. A companion
`syncNativeUnpublish` was added recently (per
`process/general-plans/active/article-unpublish-sync_09-09-26/`, status `COMPLETE_WITH_GAPS`, shipped
at HEAD `141035e`/PR #6) to close the reverse gap — clicking native "Unpublish" previously left
`workflowStatus` at `published` so the article stayed live on the public site while looking taken
down in admin. The **Save-Draft** path (as opposed to Unpublish) is a separate, still-open, and
explicitly *accepted* gap per that plan's own scoping — do not assume it is fixed without checking
that plan/report directly.

**Any new read surface must key off `workflowStatus`, never `_status`, to match the platform's
public-visibility contract.**

`contentType` (`article` | `daily-brief`, `CONTENT_TYPES`/`toContentTypeValue()`,
`src/lib/constants.ts:74-86`) is a third, unrelated field: it says **what the document is**, not its
publication state. It carries a `NOT NULL DEFAULT`, so an absent/legacy value reads as the ordinary
`"article"` case rather than needing null-safe handling everywhere.

---

## Two data-access lanes

This codebase deliberately runs **two different ways of talking to Postgres**, chosen per caller
type. Getting this wrong is the concrete mechanism behind at least one real production PII leak
(see `process/context/integrations/all-integrations.md` and
`process/general-plans/active/cms-cost-remediation_09-09-26/`).

### Lane 1 — Payload Local API (the default; hooks/access/versions run)

Used by: `/admin` (Payload-generated), the Console's **writes** (`src/console/data/payload.ts`,
`overrideAccess: false` + the real signed-in `user`), and every machine/public route via the
`src/lib/scoped.ts` wrappers (`overrideAccess: true` + an **explicit tenant filter merged into
every `where`**). `scoped.ts`'s own docstring states the rule for reviewers plainly: *"a route
handler must not call `payload.find` / `payload.create` / `payload.update` directly. Use
scopedFind / scopedCreate / scopedUpdate."* Forgetting the tenant filter on a raw call is exactly
the cross-tenant leak class that plan exists to close.

### Lane 2 — Console's read-only Drizzle mirror (dashboard aggregation only)

`src/console/data/db.ts` opens a **separate**, read-only `drizzle-orm/postgres-js` client (singleton
on `globalThis` to survive Next.js dev hot-reload) against the **same** `DATABASE_URL`.
`src/console/data/schema.ts` is a **hand-maintained, intentionally partial** mirror of the
Payload-managed table shape — "If Payload's schema changes, update the touched columns here (or
regenerate with `drizzle-kit pull`)" (`schema.ts:10-11`). `src/console/data/stats.ts` runs
`GROUP BY`/`count()` aggregations straight against this schema for dashboard cards — bypassing
Payload's access-control layer entirely, which is why every query there takes an explicit `Scope`
(`{all:boolean, ids:number[]}`, sourced from `tenantScope()` in `src/console/auth.ts`) and filters
manually. **Writes never go through this client** — `db.ts`'s own comment states it outright.

**Why this matters for anyone extending or reusing this pattern:** the Console's `tenantScope()` is
currently the **only** place in this codebase that resolves "every tenant a single caller may see"
in one shot (`{all:true}` for a system admin, or an explicit id list otherwise) — and it only exists
for an already-authenticated **human Payload session**. See
`process/context/integrations/all-integrations.md` §Cross-tenant reads for why this is directly
relevant to any new machine/API-shaped cross-tenant read surface, and why no equivalent exists yet
on the bearer-token (engine / public-read-token) side.

---

## Migrations

`src/migrations/` — Payload's Postgres migration format (paired `<timestamp>_<name>.ts` +
matching `.json`), 9 migrations as of 2026-09-24 (`20260702_231336_initial_schema` through
`20260924_000000_add_content_engines_hub_read`; later hand-written hub flag migrations: `…_hub_write` 25-09-26 and `20260930_000000_add_content_engines_hub_author`, applied to production by the build when PR #25 merged 06-10-26 — the count of 9 is as of 24-09-26), run via `npm run payload:migrate`
(`payload migrate`) / created via `npm run payload:migrate:create`. `payload.config.ts:148`:
`migrationDir` points here.

**Deployed environments** always use committed migrations (`push: false`, gated on
`PAYLOAD_DB_PUSH === "true"`, `payload.config.ts:147`). The Vercel build itself applies pending
migrations before building: `package.json`'s `vercel-build` script runs
`node scripts/migrate-prod.mjs && npm run build` — migration application is part of every
production deploy, not a separate manual step.

**Local dev against the Docker Postgres** (no Supabase) sets `PAYLOAD_DB_PUSH=true` (see
`.env.docker.example`) so Payload syncs the schema directly from the collection config on boot —
no migration file is created or needed for that flow, per `docker-compose.yml`'s own header comment
("no committed migrations yet" for that path).

`DATABASE_URL` (pooled) vs `DATABASE_DIRECT_URL` (direct) — the direct URL is required for DDL
(migrations); the pooled one serves ordinary runtime queries. Both point at the same Supabase
Postgres instance in deployed environments.

### ⚠️ Five migration pitfalls found the hard way (APCGHub P4 / CMS-1, 24-09-26) — read before writing a new migration

1. **`payload migrate:create` will regenerate history it shouldn't, because the `.json` snapshot
   trail stopped.** The newest committed `.json` snapshot is
   `20260820_084629_add_content_type.json` — every migration authored *after* that date
   (`20260824_000000_add_exclusive_flag.ts` onward, including the `hub_read` migration) was
   **hand-written, with no matching `.json`**. Running `payload migrate:create` today would diff
   the live schema against the stale `20260820` snapshot and try to regenerate every change made
   since — producing "column already exists" failures against production. **Write new migrations by
   hand**, copying the shape of the most recent hand-written one
   (`20260824_000000_add_exclusive_flag.ts`), not by running `migrate:create`.
2. **Adding a field to a collection that some query reads without a `select` clause breaks that
   query the instant the column is missing, for every caller, with no graceful fallback.**
   `authenticateEngine()` (`src/lib/engine-auth.ts:55-61`) queries `content-engines` with no
   `select` — Payload's generated SQL reads every column in the collection config, including a
   brand-new one that has no migration applied yet. Verified directly: on a DB with 13 migrations
   applied (no `hub_read` column) calling `authenticateEngine()` throws at the SELECT itself —
   `CAUSE: error: column content_engines.hub_read does not exist` — **before any auth/permission
   check runs**. A collection field addition is not "additive and safe" from every caller's
   perspective; check whether anything queries that collection without an explicit `select` before
   assuming a missing migration merely means "the new field reads as undefined."
3. **`ENGINE_ACTIONS` (`src/lib/constants.ts:91-101`) looks like a plain enum but is stored as a
   Postgres enum type (`enum_content_engines_allowed_actions`, created in
   `initial_schema`) — adding a new allowed value needs a migration too**, not just an array literal
   edit; the DB will reject a value the enum type doesn't know about. This is a separate concern
   from the `/console` UI-surface issue documented in
   `process/context/integrations/all-integrations.md` §Cross-tenant reads.
4. **Preview and Production share one database, and `scripts/migrate-prod.mjs` skips migrations on
   any `VERCEL_ENV` other than `production`.** A Preview deployment with code that reads a new
   column will query that column against the **same** DB Production uses — if the migration hasn't
   been applied yet (via a Production deploy, or a deliberate manual
   `npm run payload:migrate`), the Preview build's runtime queries fail exactly like pitfall #2
   above. Concretely: schema changes cannot be verified live on Preview *before* merging — the
   practical order is **merge → Production deploy applies the migration → then verify**, not the
   usual "verify on Preview, then merge."
5. **The Payload migrate CLI discovers migrations by reading `migrationDir` off disk, not by
   reading `src/migrations/index.ts`.** Removing a migration's entry from `index.ts` does **not**
   stop the CLI from applying the file — it still applies anything sitting in the directory. To
   genuinely exclude a migration from a run (e.g. for a disprove/red-green test), move the file
   **out of** `src/migrations/` entirely, don't just unregister it in `index.ts`. Also:
   `payload migrate:down` rolls back an entire **batch** at once — running it on a DB where every
   migration applied in one shot will roll back everything, not just the most recent file.

---

## Taxonomy hooks and foreign-key facts (single-home pillar rule, 05-10-26)

- `Articles.author` is `required: false` in config since 05-10-26 (column already nullable, no migration); a custom validate keeps it required except for single-home (Pressroom) articles.

- **Hooks on the taxonomy collections** (rule detail: `process/context/integrations/all-integrations.md`
  §Single-home pillar rule): `Articles.hooks.beforeChange: [singleHomePillar, articleBookkeeping]`
  (`src/collections/Articles.ts:123`); `Pillars.hooks.beforeChange/beforeDelete` row guards
  (`src/collections/Pillars.ts:28-29`); `SubSections.pillar` field `validate` (`SubSections.ts:51`).
  No schema field and no migration: the rule key is the code constant `SINGLE_HOME_PILLARS`
  (`src/lib/constants.ts:68`; brief-asia and gcv `pressroom`, 05-10-26; wad `pressroom`, 20-10-26 — its read-only violator SQL is in `docs/11-operations.md`). The GCV Pressroom read-only
  violator query lives in `docs/11-operations.md` (optional: GCV had no Pressroom articles at merge).
- **Every pillar reference is `ON DELETE set null`** (`src/migrations/20260702_231336_initial_schema.ts`):
  `articles.pillar_id` (`:867`), `articles_secondary_sections.pillar_id` (`:858`),
  `_articles_v.version_pillar_id` (`:889`) and `_articles_v_version_secondary_sections.pillar_id` (`:879`)
  — the version tables hold draft-only references too — and `newsletters.vertical_id` (`:902`). The DB
  therefore will NOT stop a pillar delete; the `beforeDelete` guard (articles incl. secondary rows,
  sub-sections, newsletters, latest draft versions) is the only protection, and raw SQL / tenant delete
  bypass it.
- **Pre-existing bug (not caused by this work):** `translation_jobs.article_id` is NOT NULL but its FK is
  `ON DELETE set null` (`:928`), so deleting a published article that has a translation job fails at the
  DB. Test fixtures delete `translation_jobs` first. Backlog.

---

## Media filename collisions (Payload 3.85.1, found 01-12-26 in the body-images probe)

Payload 3.85.1 renames a duplicate upload filename to `-1`, `-2`, ... (`getSafeFilename`), and its duplicate check filters by `prefix` ONLY when `data.prefix` is passed to `create`. `generateFileData` runs BEFORE `beforeValidate`, so the multi-tenant `tenantKeyPrefix` hook is too late to influence the name. To get deterministic per-tenant filenames (for example the content-addressed `bodyimg-<sha256 32 hex>.<ext>` used by engine intake body images), pass `prefix: tenant.slug` explicitly in the create data and look the file up by exact `filename` (+ prefix) before creating. Caveat: with LOCAL disk storage (no R2 env) the check also looks at `${staticDir}/${name}`, and all tenants share one local dir, so a same-name file from another tenant is still renamed locally; on Vercel with R2 nothing is written locally and the prefix-scoped DB check is the only one. See `integrations/all-integrations.md` §Engine intake body images.

## Locales / i18n

`src/lib/locales.ts` declares a **platform-wide** 20-locale list (`LOCALE_CODES`) because
Payload's `localization.locales` config (`payload.config.ts:88-92`) is global and cannot vary per
tenant. Each `Tenant` additionally declares its own `supportedLanguages` subset; `clampLocale()`
enforces that subset everywhere a locale is requested (admin locale switcher, translation-job
target selection, the public API's `?locale=` param) — a request for an unsupported locale falls
back to the tenant's `defaultLanguage`, never to an arbitrary platform default the tenant didn't
opt into. Adding a **new** platform locale is a code change (edit `LOCALE_CODES`/`LOCALE_LABELS`)
plus a migration, not just an admin toggle.

## Known related gap (verified directly, not yet fixed)

`src/collections/Users.ts:39` sets `useAsTitle: "email"`, but `defaultPopulate`
(`Users.ts:29-32`) only allow-lists `{name, role}` — `email` is excluded from what populates into
another document's relationship field. Net effect: anywhere a `Users` row is shown via a *populated
relationship* (e.g. an admin "Last Edited By" column, not the Users list itself), the title field
Payload tries to render may come back empty/ID-shaped instead of the email string. This was flagged
unverified in `process/general-plans/active/cms-cost-remediation_09-09-26/cms-cost-remediation_CLOSEOUT_10-09-26.md`;
this scan confirms the field-shape mismatch directly at the two line numbers above but did not
check it against a running admin UI. The documented fix (in that closeout, not yet applied) is
`useAsTitle: "name"` (a required field) — never re-add `email` to the `defaultPopulate` allow-list,
that would reopen the PII-leak class the allow-list exists to close.
