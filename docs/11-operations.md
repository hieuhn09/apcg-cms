# Operations

## Publish & rollback (content)

- **Publish:** an editor sets `workflowStatus = published` (and Payload `_status`
  to published). The revalidate webhook fires to the tenant frontend; translation
  jobs enqueue.
- **Unpublish:** set status to `hidden` or `archived`. The webhook fires; the
  public API stops returning it.
- **Content rollback:** Payload drafts/versions are enabled — open the article's
  **Versions** tab and restore a prior version.

## Schema migrations

- Create after a schema change: `npm run payload:migrate:create`.
- Apply: `npm run payload:migrate` (uses `DATABASE_DIRECT_URL` for DDL).
- Production build runs `node scripts/migrate-prod.mjs && next build`.
- **Add the composite per-tenant unique indexes** after the first migration
  (`UNIQUE (tenant_id, slug)` on articles/pillars/tags/sectors/newsletters/podcasts)
  — see [04-modules-and-data-model.md](04-modules-and-data-model.md).

## Backup

- **Database:** rely on Supabase automated backups + periodic `pg_dump` of the
  central DB. This is now a single backup target instead of N.
- **Media:** R2 versioning / lifecycle on the central bucket.

## Error handling & monitoring

Admin → **Activity Log** (filter by tenant + event type) is the operational view:
`engine_auth_failed`, `engine_tenant_denied`, `engine_action_denied`,
`integration_error`, `engine_write_skipped`, `conflict_logged`, `translation_failed`,
`article_published/unpublished`, `status_changed`. **Engine Conflict Log** shows
per-field blocked overwrites. **Content Engines** shows each engine's `lastSeenAt`
and status.

## Runbooks

- **A content engine stops working:** check Content Engines `lastSeenAt`; check
  Activity Log for `engine_auth_failed` (rotated/expired token) or
  `engine_tenant_denied`/`engine_action_denied` (permissions). Re-mint the token or
  fix `allowedTenants`/`allowedActions`. Intake is idempotent, so a backlog can be
  replayed safely.
- **Translation failures:** Activity Log `translation_failed`; the `translationJobs`
  row keeps `lastError` + `attempts`. Re-queue by re-publishing the source or
  resetting the job status to `queued`.
- **A website is not receiving new content:** verify the article is `published`;
  check the revalidate webhook reached `{frontendUrl}/api/revalidate` (Central logs
  `[revalidate] →`); verify `REVALIDATE_SECRET` matches `CENTRAL_SIGNING_SECRET`;
  the per-query `revalidate` window is the fallback (content appears within the
  window even if a webhook is missed).
- **A user accessed the wrong tenant:** they cannot — reads/writes are tenant-scoped
  by access control, and machine/public traffic is scoped by token. If a user
  reports missing content, check their `tenants` membership rows.
- **Engine tried to overwrite human content:** expected and safe — the write is
  refused (409) and logged in Engine Conflict Log + Activity Log. No data lost.

- **Enabling BriefAsia Pressroom (single-home pillar):** the rule ships in code
  (`SINGLE_HOME_PILLARS`); the pillar row is created by the owner, LAST, after the CMS and
  BriefAsia web deploys are Ready. Run `npm run audit:add-pressroom` (dry run, review),
  then `npm run audit:add-pressroom -- --apply --confirm-host=<prod DB host>` from an
  interactive terminal (the script refuses non-local DBs without both, never overwrites
  an existing row, and must not be run with a tunnelled prod DB open). Pressroom is
  editor-only: the content engine is blocked from it (422 `pillar not writable by
  engine: pressroom`, create and refresh). Rollback note: removing the `brief-asia`
  entry from `ENGINE_BLOCKED_PILLARS` re-enables engine writes. Never rename or delete the `pressroom` pillar slug once articles exist
  (the Pillars guards refuse it). Rollback per step: revert the PR(s); delete the row
  only while zero Pressroom articles/sub-sections exist; to remove content, stop the
  engine and archive the articles first. Before re-enabling after any rollback, audit
  articles and versions that reference the Pressroom pillar (the hook cannot see
  violations created while it was absent).

- **Enabling GCV Pressroom (single-home pillar, GCV Pressroom parity):** the GCV
  `pressroom` pillar row already exists in production, so there is NO
  `audit:add-pressroom` step. The rule ships in code (`gcv` entries in
  `SINGLE_HOME_PILLARS` and `ENGINE_BLOCKED_PILLARS`): GCV Pressroom articles may carry
  no secondary sections, no sub-section, no `exclusive` flag; no article may add GCV
  Pressroom as a secondary section; the pillar can have no sub-sections; author is
  optional; the content engine gets 422 `pillar not writable by engine: pressroom` on
  create and refresh. Steps: (1) the violator query below
  is OPTIONAL when the tenant has no Pressroom articles (true for GCV at merge); otherwise,
  BEFORE deploying the CMS, the owner runs it READ-ONLY (never by agents against prod)
  and fixes or accepts the hits — existing violators are grandfathered until their
  taxonomy is next saved, when the hook rejects the save; version-table (`v_*`) hits are
  history only; (2) deploy the CMS and gcv-web (any order). Rollback: remove the two
  `gcv` `pressroom` entries from the constants and redeploy (re-run the query before
  re-enabling).

  ```sql
  WITH t AS (SELECT id FROM tenants WHERE slug='gcv'),
  p AS (SELECT id FROM pillars WHERE slug='pressroom' AND tenant_id=(SELECT id FROM t))
  SELECT 'secondary_on_pressroom_article' k, count(*) FROM articles_secondary_sections s JOIN articles a ON a.id=s._parent_id WHERE a.pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'subsection_on_pressroom_article', count(*) FROM articles WHERE pillar_id IN (SELECT id FROM p) AND sub_section_id IS NOT NULL
  UNION ALL SELECT 'exclusive_pressroom_article', count(*) FROM articles WHERE pillar_id IN (SELECT id FROM p) AND exclusive
  UNION ALL SELECT 'pressroom_as_secondary_elsewhere (V3)', count(*) FROM articles_secondary_sections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'subsections_under_pressroom', count(*) FROM subsections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_secondary_on_pressroom', count(*) FROM _articles_v_version_secondary_sections s JOIN _articles_v v ON v.id=s._parent_id WHERE v.version_pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_pressroom_as_secondary', count(*) FROM _articles_v_version_secondary_sections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_subsection', count(*) FROM _articles_v WHERE version_pillar_id IN (SELECT id FROM p) AND version_sub_section_id IS NOT NULL
  UNION ALL SELECT 'v_exclusive', count(*) FROM _articles_v WHERE version_pillar_id IN (SELECT id FROM p) AND version_exclusive;
  ```

- **Enabling WAD Pressroom (single-home pillar, WAD Pressroom parity, owner decision
  20-10-26):** the WAD `pressroom` pillar row already exists in production, so there is
  NO `audit:add-pressroom` step. The rule ships in code (`wad` entries in
  `SINGLE_HOME_PILLARS` and `ENGINE_BLOCKED_PILLARS`), with exactly the GCV rules above:
  no secondary sections, no sub-section, no `exclusive` flag on WAD Pressroom articles; no
  article may add WAD Pressroom as a secondary section; the pillar can have no
  sub-sections; author optional for WAD Pressroom only (every other WAD pillar still needs
  one); the content engine gets 422 `pillar not writable by engine: pressroom` on create
  and refresh (hub authoring gets `blocked_pillar`). Steps: (1) BEFORE deploying the CMS
  the owner runs the violator query below READ-ONLY (never by agents against prod) — it
  is NOT optional for WAD, which likely has Pressroom articles — and fixes or accepts each
  non-zero row; existing violators are grandfathered until their taxonomy is next saved,
  when the hook rejects the save; `v_*` rows are history only; (2) deploy the CMS and
  wad-web (any order; the wad-web "Distributed by" byline is harmless before the CMS
  change). Rollback: remove the two `wad` `pressroom` entries from the constants and
  redeploy (re-run the query before re-enabling).

  ```sql
  WITH t AS (SELECT id FROM tenants WHERE slug='wad'),
  p AS (SELECT id FROM pillars WHERE slug='pressroom' AND tenant_id=(SELECT id FROM t))
  SELECT 'secondary_on_pressroom_article' k, count(*) FROM articles_secondary_sections s JOIN articles a ON a.id=s._parent_id WHERE a.pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'subsection_on_pressroom_article', count(*) FROM articles WHERE pillar_id IN (SELECT id FROM p) AND sub_section_id IS NOT NULL
  UNION ALL SELECT 'exclusive_pressroom_article', count(*) FROM articles WHERE pillar_id IN (SELECT id FROM p) AND exclusive
  UNION ALL SELECT 'pressroom_as_secondary_elsewhere (V3)', count(*) FROM articles_secondary_sections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'subsections_under_pressroom', count(*) FROM subsections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_secondary_on_pressroom', count(*) FROM _articles_v_version_secondary_sections s JOIN _articles_v v ON v.id=s._parent_id WHERE v.version_pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_pressroom_as_secondary', count(*) FROM _articles_v_version_secondary_sections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_subsection', count(*) FROM _articles_v WHERE version_pillar_id IN (SELECT id FROM p) AND version_sub_section_id IS NOT NULL
  UNION ALL SELECT 'v_exclusive', count(*) FROM _articles_v WHERE version_pillar_id IN (SELECT id FROM p) AND version_exclusive;
  ```

- **Enabling DTW Pressroom (Opentechwire, tenant `dtw`; single-home pillar, owner decision
  04-11-26):** the rule ships in code (`dtw` `pressroom` entries in `SINGLE_HOME_PILLARS`
  and `ENGINE_BLOCKED_PILLARS`) with exactly the WAD rules above: no secondary sections,
  no sub-section, no `exclusive` flag on DTW Pressroom articles; no article may add DTW
  Pressroom as a secondary section; the pillar can have no sub-sections; author optional
  for DTW Pressroom only (every other dtw pillar still needs one); the content engine gets
  422 `pillar not writable by engine: pressroom` on create and refresh (hub authoring gets
  `blocked_pillar`). Unlike WAD, the dtw `pressroom` pillar row does NOT exist yet (the
  seed does not create one either). Steps: (1) BEFORE deploying the CMS the owner runs the
  violator query below READ-ONLY (never by agents against prod); with no row yet every
  count is 0, which is the expected state; (2) deploy the CMS, then dtw-web (the dtw-web
  nav link stays hidden until the row exists); (3) the owner creates the pillar by hand in
  /admin AFTER both deploys: tenant `dtw`, slug exactly `pressroom`. Rollback: remove the
  two `dtw` `pressroom` entries from the constants and redeploy (hide on the reader side by
  deleting/unpublishing the row; the nav link auto-hides).

  ```sql
  WITH t AS (SELECT id FROM tenants WHERE slug='dtw'),
  p AS (SELECT id FROM pillars WHERE slug='pressroom' AND tenant_id=(SELECT id FROM t))
  SELECT 'secondary_on_pressroom_article' k, count(*) FROM articles_secondary_sections s JOIN articles a ON a.id=s._parent_id WHERE a.pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'subsection_on_pressroom_article', count(*) FROM articles WHERE pillar_id IN (SELECT id FROM p) AND sub_section_id IS NOT NULL
  UNION ALL SELECT 'exclusive_pressroom_article', count(*) FROM articles WHERE pillar_id IN (SELECT id FROM p) AND exclusive
  UNION ALL SELECT 'pressroom_as_secondary_elsewhere (V3)', count(*) FROM articles_secondary_sections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'subsections_under_pressroom', count(*) FROM subsections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_secondary_on_pressroom', count(*) FROM _articles_v_version_secondary_sections s JOIN _articles_v v ON v.id=s._parent_id WHERE v.version_pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_pressroom_as_secondary', count(*) FROM _articles_v_version_secondary_sections WHERE pillar_id IN (SELECT id FROM p)
  UNION ALL SELECT 'v_subsection', count(*) FROM _articles_v WHERE version_pillar_id IN (SELECT id FROM p) AND version_sub_section_id IS NOT NULL
  UNION ALL SELECT 'v_exclusive', count(*) FROM _articles_v WHERE version_pillar_id IN (SELECT id FROM p) AND version_exclusive;
  ```

- **GTP rollout (owner-run; GlobalTravelPost, tenant `gtp`):** the rules ship in code
  (`gtp` in `SINGLE_HOME_PILLARS` (`press-room`) and `ENGINE_BLOCKED_PILLARS`
  (`press-room`, `events-awards`)) and are inert until the tenant exists. No migration.
  **Update 02-12-26 (owner decision):** `ENGINE_BLOCKED_PILLARS.gtp` is now `["press-room"]`;
  `events-awards` is engine-writable (sent with no sub-section) and hub-writable. Code
  constant only, no migration, no data change; rollback = revert the PR and redeploy (first
  move any engine-created gtp `events-awards` article out of `approved` in content-engine,
  else its next publish gets 422).
  Steps: (1) merge + deploy; (2) create the tenant in /admin (`docs/07-website-management.md`,
  `autoPublishEngineDrafts` off, frontend URL empty); (3) print the DB **hostname** (no
  port) AND the database name with
  `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`;
  the pathname MUST be `/neondb` (see the precaution below); pass the hostname exactly to
  `--confirm-host`; (4) dry run:
  `npm run audit:add-gtp-taxonomy -- --confirm-host=<hostname>` and review the plan
  (6 pillars, 20 sub-sections, 2 newsletters, 6 authors, 6 tags = 40 rows, all `create`);
  (5) apply from an interactive terminal:
  `npm run audit:add-gtp-taxonomy -- --apply --confirm-host=<hostname> [--authors-file=./gtp-authors.json]`;
  (6) re-run the dry run: every row must read `exists`. The script is dry-run by default,
  never overwrites (differences are printed only), refuses unsafe states (and then writes
  nothing), and keeps a result log under `migration-data/`. Never run it with a tunnelled
  production DB open. **No violator SQL is needed**: `press-room` is a new pillar with
  zero articles. **Rollback:** before any article exists, delete in /admin in this order:
  authors, tags, newsletters, sub-sections, pillars (the result log lists every id),
  optionally the tenant; afterwards never delete pillars; suspend the tenant instead. Code
  rollback = revert the PR. **Seed warning:** `npm run db:seed` is local-only; the gtp
  fixture (`SEED_INCLUDE_GTP=true`) refuses a non-local database.
  **Status 13-10-26:** steps (1)-(5) done by the owner against Neon production (40 rows
  created); step (6) re-run not yet done.
  **Precaution (incident 13-10-26):** the Neon server holds TWO databases: `neondb` (the
  real Central CMS database) and `gcv_payload_disabled` (old, EMPTY, 0 tables). The first
  attempt used a DATABASE_URL ending in `/gcv_payload_disabled`; the script aborted at the
  tenant lookup ("Failed query: select count(*) from tenants ... params: gtp") and wrote
  nothing. `--confirm-host` checks only the HOST, so it cannot catch a wrong database
  name: always print `.pathname` and confirm `/neondb` before any `--apply`. Proposal (not
  done): make `scripts/lib/local-db-guard.ts` show the database name in its confirmation.
  **Follow-up (13-10-26, vowasia launch P1):** the new `scripts/lib/central-db-name-guard.ts`
  hard-checks the name for the vowasia script (below); `local-db-guard.ts` and the gtp
  script are unchanged.

- **VowAsia rollout (owner-run; tenant `vowasia`):** the rules ship in code (`vowasia` in
  `SINGLE_HOME_PILLARS` as `["press-room"]` and `ENGINE_BLOCKED_PILLARS` as
  `["press-room", "real-weddings", "directory"]`) and are inert
  until the tenant exists. No migration. **Status 13-10-26: code only, nothing applied.**
  Steps: (1) merge + deploy; (2) create the tenant by hand in /admin
  (`docs/07-website-management.md`, `autoPublishEngineDrafts` off, frontend URL empty);
  (3) print host and database name:
  `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`;
  the pathname MUST be `/neondb`; (4) dry run:
  `npm run audit:add-vowasia-taxonomy -- --confirm-host=<hostname>` and review the plan
  (8 pillars, 27 sub-sections, 2 newsletters, 6 authors, 6 tags = 49 rows, all `create`);
  (5) apply from an interactive terminal:
  `npm run audit:add-vowasia-taxonomy -- --apply --confirm-host=<hostname> [--authors-file=./vowasia-authors.json]`;
  (6) re-run the dry run: every row must read `exists`. Safety, before Payload loads: the
  script FIRST prints `database name (new URL(DATABASE_URL).pathname): "<name>"`, then runs
  the host guard (`--confirm-host`, TTY for `--apply`), then the name guard
  (`scripts/lib/central-db-name-guard.ts`): a non-local database must be exactly `/neondb`
  by both the URL path and the Postgres driver's parse, otherwise it refuses (dry run
  included) and writes nothing; local disposable databases stay allowed. A missing tenant
  fails harmlessly at the lookup ("tenant "vowasia" not found ... Nothing done.").
  Same never-overwrite / refuse / result-log behaviour and the same rollback order as the
  gtp script. The six author names are confirmed by the owner (13-10-26); roles and short
  bios are in the fixture (no city), editable later; fix names BEFORE `--apply` (renaming later touches every
  mirror, see the playbook).
- **Asia Economic Review rollout (owner-run; tenant `aer`):** the rule ships in code
  (`ENGINE_BLOCKED_PILLARS.aer = ["long-view", "interviews", "in-focus"]`; NO
  `SINGLE_HOME_PILLARS` entry) and is inert until the tenant exists. No migration.
  **Status 19-10-26: code only, nothing applied.** Steps: (1) merge + deploy; (2) create the
  tenant by hand in /admin from `AER_TENANT_FIELDS` (`docs/07-website-management.md`;
  slug `aer`, `autoPublishEngineDrafts` off, frontend URL empty); (3) print host and
  database name: `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`;
  the pathname MUST be `/neondb`; (4) dry run:
  `npm run audit:add-aer-taxonomy -- --confirm-host=<hostname>` (6 pillars, 12 sub-sections,
  1 newsletter, 4 authors, 6 tags = 29 rows, all `create`); (5) apply from an interactive
  terminal: `npm run audit:add-aer-taxonomy -- --apply --confirm-host=<hostname>`;
  (6) re-run the dry run: all 29 rows must read `exists`; (7) read token:
  `npx tsx scripts/mint-token.ts read --tenant aer --label frontend-preview`; (8) engine
  record `content-engine-aer` in Console `/console/engines/new`: writer, allowed tenant only
  `aer`, actions only `create_article` + `update_article`, hub flags off; (9) add the aer-web
  origin to `PUBLIC_API_ALLOWED_ORIGINS`. Same guards, never-overwrite and refuse
  behaviour as the vowasia script. Author bios and the tag set are PENDING OWNER wording.
- **AsiaGolfReview rollout (owner-run; tenant `agr`):** the rule ships in code
  (`ENGINE_BLOCKED_PILLARS.agr = ["course-reviews", "rankings", "press-room"]`;
  `SINGLE_HOME_PILLARS.agr = ["press-room"]`) and is inert until the tenant exists. No
  migration. **Status 23-10-26: code only, nothing applied.** Steps: (1) merge (after the AER
  PR, this branch is stacked on it) + deploy; (2) create the tenant by hand in /admin from
  `AGR_TENANT_FIELDS` (`docs/07-website-management.md`; slug `agr`,
  `autoPublishEngineDrafts` off, frontend URL empty); (3) print host and database name:
  `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`;
  the pathname MUST be `/neondb`; (4) dry run:
  `npm run audit:add-agr-taxonomy -- --confirm-host=<hostname>` (7 pillars, 29 sub-sections,
  2 newsletters, 5 authors, 7 tags = 50 rows, all `create`); (5) apply from an interactive
  terminal: `npm run audit:add-agr-taxonomy -- --apply --confirm-host=<hostname>`;
  (6) re-run the dry run: all 50 rows must read `exists`; (7) read token:
  `npx tsx scripts/mint-token.ts read --tenant agr --label frontend-preview`; (8) engine
  record `content-engine-agr` in Console `/console/engines/new`: writer, allowed tenant only
  `agr`, actions only `create_article` + `update_article`, hub flags off; (9) add the agr-web
  origin to `PUBLIC_API_ALLOWED_ORIGINS`. Legacy import: `scripts/migrate/network/NETWORK-LEGACY.md`
  "AsiaGolfReview" (mapping still provisional). Author bios, contacts and the tag set are
  PENDING OWNER wording. Steps 4 to 6 were rehearsed on a disposable local Postgres
  (23-10-26: 50 create, then 50 created, then 50 exists).

- **AsiaBeautyBrief rollout (owner-run; tenant `abb`):** code adds `abb: ["pressroom"]` to
  `SINGLE_HOME_PILLARS` and `ENGINE_BLOCKED_PILLARS`, the `exhibition` feature and the
  `booths` collection. **This one HAS a migration** (`20261022_000000_add_booths_exhibition`:
  creates `booths`, `booths_capabilities`, `booths_rels`, two enums and indexes; adds
  `tenants.features_exhibition boolean DEFAULT false` and
  `payload_locked_documents_rels.booths_id`; nothing dropped/altered otherwise). It runs at
  the production build once merged (`payload migrate` reads the folder); Preview shares the
  DB and does not migrate, so a Preview of the branch errors on tenant reads until then.
  **Status 22-10-26: code only, nothing applied.** Steps: (1) owner approves the migration
  SQL verbatim, merge + deploy; (2) create tenant `abb` by hand in /admin
  (`docs/07-website-management.md`: `autoPublishEngineDrafts` OFF, features Articles +
  Newsletters + Corrections + Exhibition); (3) print host + database name (must be
  `/neondb`); (4) dry run `npm run audit:add-abb-taxonomy -- --confirm-host=<hostname>`
  (expect 93 `create`); (5) `--apply` from a TTY; (6) re-run dry run, expect 93 `exists`;
  (7) mint a read token, create the engine record in the Console, add the abb-web origin
  to `PUBLIC_API_ALLOWED_ORIGINS`. Same guards, never-overwrite and refuse behaviour as
  the vowasia script. Rollback of the schema: revert the PR AND run the migration `down`
  (drops the three booths tables, enums and the two columns) only after the owner agrees.
  Since 27-10-26 the collection also serves amb (see "AsiaMaterialsBrief rollout"):
  running the 20261022 `down` would drop amb booths too.

- **AsiaMaterialsBrief rollout (owner-run; tenant `amb`):** the rule ships in code
  (`ENGINE_BLOCKED_PILLARS.amb = ["press-room"]`; `SINGLE_HOME_PILLARS.amb = ["press-room"]`)
  and is inert until the tenant exists. The Exhibition reuses the abb `booths` collection;
  **this one HAS a migration** (`20261027_000000_add_amb_booth_halls`: four
  `ALTER TYPE "enum_booths_hall" ADD VALUE IF NOT EXISTS` (`brands`, `design-studios`,
  `distributors-showrooms`, `country-pavilions`), nothing else; `down` is a documented
  no-op because Postgres cannot drop enum values). Like every migration it runs at the
  production build once merged (`vercel-build` -> `scripts/migrate-prod.mjs`, production
  only); Preview shares the DB and does not migrate, so until then saving an amb booth with
  a new hall fails at the DB (abb is unaffected). **Status 27-10-26: code only, nothing
  applied.** Steps: (1) owner approves the migration SQL verbatim, merge + deploy;
  (2) create the tenant by hand in /admin from `AMB_TENANT_FIELDS`
  (`docs/07-website-management.md`; slug `amb`, `autoPublishEngineDrafts` off, features
  Articles + Newsletters + Corrections + Exhibition, frontend URL empty); (3) print host and
  database name: `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`;
  the pathname MUST be `/neondb`; (4) dry run:
  `npm run audit:add-amb-taxonomy -- --confirm-host=<hostname>` (6 pillars, 18 sub-sections,
  3 newsletters, 6 authors, 6 tags = 39 rows, all `create`); (5) apply from an interactive
  terminal: `npm run audit:add-amb-taxonomy -- --apply --confirm-host=<hostname>`;
  (6) re-run the dry run: all 39 rows must read `exists`; (7) read token:
  `npx tsx scripts/mint-token.ts read --tenant amb --label frontend-preview`; (8) engine
  record `content-engine-amb` in Console `/console/engines/new`: writer, allowed tenant only
  `amb`, actions only `create_article` + `update_article`, hub flags off; (9) add the amb-web
  origin to `PUBLIC_API_ALLOWED_ORIGINS`. Legacy import: `scripts/migrate/network/NETWORK-LEGACY.md`
  "AsiaMaterialsBrief" (old site `asiamaterialsbrief` found 27-10-26; mapping FINAL, owner 27-10-26: published only, 252 rows). Author bios, contacts
  and the tag set are PENDING OWNER wording.

- **Asianomist rollout (owner-run; tenant `asn`):** the rule ships in code
  (`ENGINE_BLOCKED_PILLARS.asn = ["the-brief", "columns", "explainers", "press-room"]`;
  `SINGLE_HOME_PILLARS.asn = ["press-room"]`) and is inert until the tenant exists. **No
  migration** (no booths, no schema change). **Status 05-11-26: code only, nothing applied.**
  Steps: (1) merge + deploy; (2) create the tenant by hand in /admin from `ASN_TENANT_FIELDS`
  (`docs/07-website-management.md`; slug `asn`, `autoPublishEngineDrafts` off, features
  Articles + Newsletters + Corrections, frontend URL empty); (3) print host and database
  name: `node -e 'const u=new URL(process.env.DATABASE_URL);console.log(u.hostname,u.pathname)'`;
  the pathname MUST be `/neondb`; (4) dry run:
  `npm run audit:add-asn-taxonomy -- --confirm-host=<hostname>` (9 pillars, 17 sub-sections,
  2 newsletters, 6 authors, 6 tags = 40 rows, all `create`); (5) apply from an interactive
  terminal: `npm run audit:add-asn-taxonomy -- --apply --confirm-host=<hostname>`;
  (6) re-run the dry run: all 40 rows must read `exists`; (7) read token:
  `npx tsx scripts/mint-token.ts read --tenant asn --label frontend-preview`; (8) engine
  record `content-engine-asn` in Console `/console/engines/new`: writer, allowed tenant only
  `asn`, actions only `create_article` + `update_article`, hub flags off; (9) add the
  asianomist-web origin to `PUBLIC_API_ALLOWED_ORIGINS`. Legacy import:
  `scripts/migrate/network/NETWORK-LEGACY.md` "Asianomist" (old site `asianomist` found
  05-11-26; mapping FINAL, owner 05-11-26: published only, 1,435 rows at discovery, the old
  site still publishes). Author bios, newsletters, contacts and the tag set are PENDING OWNER
  wording.

## Engine hero replace

`POST /api/engine/articles/hero` (contract: [08-content-engine-integration.md](08-content-engine-integration.md)
"Hero replace") ships OFF. Owner steps, in this order:

1. Set `ENGINE_HERO_REPLACE_URL_HOSTS` to the engine's Supabase storage host on this
   project's Vercel env (Production). This is a security control and the route fails
   closed without it: a tenant listed in step 2 while this is empty answers 403
   `feature_disabled` (`hero replace url hosts not configured`, plus an
   `engine_action_denied` row). Set it BEFORE step 2.
2. Set `ENGINE_HERO_REPLACE_TENANTS=vowasia` (CSV of tenant slugs, exact match) and
   Redeploy.
3. In /admin → Content Engines, give the `content-engine-vowasia` record BOTH
   `update_article` and `upload_media`, allowed on tenant `vowasia` only.
4. First production use: a dry run from the engine side (`media:replace` without
   `--apply`, no Central write), then one approved rehearsal.

Never set `ENGINE_HERO_REPLACE_ALLOW_LOCAL` on Vercel (it is ignored there anyway).

**Rollback:** unset or empty `ENGINE_HERO_REPLACE_TENANTS` (or `ENGINE_HERO_REPLACE_URL_HOSTS`) and Redeploy: every call
answers 403 `feature_disabled`, nothing else changes (rehearsed on a local server
10-11-26). Code rollback = revert the PR (no migration). A bad swap is undone in /admin
by pointing the article's Hero Image back at the old Media (it is kept; the ids are in
the `engine_write_accepted` activity row `detail`). Old image bytes stay reachable
(the old Media row is public) until someone deletes them by hand.

**Runbook — a replace call fails:** `hero_changed` (an editor swapped the hero) or
`draft_diverged` (pending draft or newer version) are expected skips: resolve in
/admin, then rerun. `busy` (503) is transient. `hero_upload_failed` (502): check the
source URL is reachable from Vercel and on the host allowlist. `internal error` (500):
read the `integration_error` activity row for the detail.

## Engine intake body images

**Placement rule (07-12-26, owner).** Every image received (max 7) is used, minus fetch/validation/budget drops; nothing is "trimmed" any more. With M plain root paragraphs, up to 0 (M <= 2), 1 (3-4), 2 (5-6) or M-1 (M >= 7, i.e. long bodies get every image, at most one per gap between paragraphs) images go inline, evenly spread and never next to an existing upload; all other successful images are appended, in array order, as a consecutive gallery after the last root child. Node ids stay keyed by input index, so a refresh with the same inputs writes an identical body. Response shape unchanged.


`bodyImages` on `POST /api/engine/intake` (contract: [08-content-engine-integration.md](08-content-engine-integration.md)
"Body images") ships OFF. Owner steps, in this order:

1. Set `ENGINE_BODY_IMAGES_URL_HOSTS` to the engine's Supabase storage host (exact
   hostname, e.g. `<project>.supabase.co`; no wildcard) on this project's Vercel env.
   Without it nothing runs (fail-closed).
2. Set `ENGINE_BODY_IMAGES_TENANTS=wad` (CSV of tenant slugs, exact match) on Preview
   first to test, Production only when the engine side is ready; Redeploy after each change.
3. The engine record needs only `create_article` (plus `update_article` for refreshes).

Never set `ENGINE_BODY_IMAGES_ALLOW_LOCAL` on Vercel (it is ignored there anyway).

**Rollback:** remove the slug from `ENGINE_BODY_IMAGES_TENANTS` and Redeploy: new articles
get no body images; articles that already have them keep them, but a later engine
refresh of such an article rebuilds the body WITHOUT images. Code rollback = revert the
PR (no migration). Media already created stay (harmless).

**Check:** the `engine_write_accepted` activity row of an article has
`detail.bodyImages` (`created`, `reused`, `renamed`, `dropped[{index, code}]`). Codes:
`invalid_url` (scheme/host/userinfo, see `reason`, e.g. `host not allowed`),
`invalid_hero_url` (private address / redirect), `fetch_failed`, `hero_not_an_image`,
`hero_too_large`, `upload_failed`, `budget`, `trimmed` (more images than slots), `error`.

## Reader cache webhooks (long article TTL, review fixes 10-12-26)

Reader article pages are cached for hours (brief-asia-web plan `article-isr-long-ttl_09-12-26`),
so the signed `/api/revalidate` webhook is the only fast refresh path.

What sends a webhook (all honour `context.disableRevalidate`; bulk scripts must set it):

| Change | Claims / tags | Note |
|---|---|---|
| Article save | `articles:all`, `slug`, `workflowStatus`, `previousWorkflowStatus`, optional `previousSlug` | `previousSlug` only on a same-save rename |
| Article delete | `articles:all`, `slug`, `deleted` | |
| Media alt / caption / credit edit (update only) | `articles:all`, no slug | refreshes every article page of the tenant |
| Media focal edit (`HUB_FOCAL_TENANTS` only) | `articles:all`, no slug | |
| Author / Tag update with a real change, or delete | `authors:all` / `tags:all` | never on create (engine intake find-or-creates) |
| Pillar / SubSection save | existing tags | busts all article pages + related rails of the tenant |
| Countries | none | global collection; edits show after the TTL |

Delivery: up to 2 attempts. Attempt 2 only after a network error, timeout or HTTP >= 500 (incl. 503),
400 ms backoff, whole call capped at 8 s; a 4xx is never retried. The webhook runs inside the save
(and inside engine intake), so a down reader adds up to 8 s to a save.

**Force an article takedown now:** re-save or republish the article in Payload (every save re-sends
the webhook; an unpublish carries `workflowStatus` + `previousWorkflowStatus`). Re-saving an article
that is ALREADY hidden busts its own page only (equal statuses), not other articles' related rails;
for the rails save any Pillar of that tenant (busts all article pages + related).

**Old URL still served after a slug rename:** detection works only when the rename and the publish
happen in ONE save (`previousDoc` is the latest version, not the published row; a rename saved as
draft and published later sends no `previousSlug`). Fix: save any Pillar of the tenant, or bump the
reader's by-slug key `article:by-slug-v5` in a hotfix PR. A non-default-locale rename does not
rename the English URL.

**What to check in logs:**
- Central runtime logs: `[revalidate] →` (first-try ok), `ok on retry (attempt 2)`,
  `rejected: HTTP 4xx` (secret mismatch / reader unconfigured, not retried), `timed out` / `failed`,
  `FAILED after 2 attempts` (reader down; re-save once it is back).
- Reader runtime logs: `[revalidate] 200 ok` (claims `slug`, `plan`, `busted`) and
  `[revalidate] second bust done`. Missing reader line = re-save once more.
- A reader redeploy does NOT clear the cache (keys survive deploys).

## Token rotation

`tsx scripts/mint-token.ts read --tenant <slug>` / `engine --engine "<name>"`.
Revoke a read token by setting its `readTokens` row status to `revoked`; suspend an
engine by setting its status. Tokens are stored hashed; rotate freely.

## Scaling notes

- One DB, one bucket — back up and monitor once.
- `activityLog` grows fast; index `(tenant, eventType, createdAt)` and add a
  retention/rollup job before volume is large (deferred).
- Add read replicas / connection pooling (PgBouncer) as read traffic grows; the
  public API is read-heavy and cache-fronted.
