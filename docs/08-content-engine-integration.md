# Content-Engine Integration

For engine developers. The Central CMS accepts the **same draft contract** the
existing engine already sends to brief-asia/DTW, extended with optional
`publicationId` (tenant routing) and `engineDraftId` (idempotency). The
content-engine repo itself does **not** change beyond config/token/registry entries.

## Register an engine (System Admin)

1. Admin → **Content Engines → Create**: name, type, status `active`.
2. Paste a freshly generated token (≥16 chars) into **rawToken** — it is hashed on
   save and shown nowhere again. (Or `tsx scripts/mint-token.ts engine --engine "<name>"`.)
3. Set **allowedTenants** (which sites it may write) and **allowedActions**
   (`create_article`, `update_article`, `create_translation`, `update_translation`,
   `upload_media`, …). Optionally **rateLimitPerMin**.

Each engine has its own credential — never a shared admin token. Suspend or revoke
by flipping **status**.

## Send a draft

```
POST {CMS_URL}/api/engine/intake
Authorization: Bearer <engine token>
Content-Type: application/json
```

```json
{
  "publicationId": "brief-asia",
  "engineDraftId": "engine:briefasia:2026-06-28:abc123",
  "title": "Headline for editor review",
  "dek": "Short standfirst.",
  "pillarSlug": "asia",
  "body_markdown": "# Markdown body...",
  "tags": ["Policy", "Markets"],
  "takeaways": ["Point one", "Point two"],
  "byline": "Mei Lin Tan",
  "contentType": "article",
  "heroImageUrl": "https://example.com/image.jpg",
  "imageCredit": "Photo by Jane Doe on Pexels",
  "imageCaption": "Illustrative image",
  "sections": ["finance"],
  "countries": ["sg", "vn"],
  "sourceProvenance": { "url": "https://source", "name": "Source Publisher", "accessedAt": "2026-06-28T02:00:00Z" },
  "publishedAt": "2026-06-28T03:00:00Z",
  "expectedVersion": 3
}
```

- `publicationId` is required only if the engine is allowed on more than one
  tenant; otherwise it defaults to the engine's single allowed tenant.
- `engineDraftId` is the idempotency key (per tenant). If omitted, `sourceProvenance.url`
  is used.
- `imageCredit` and `imageCaption` are optional and apply to the hero image only
  (ignored without `heroImageUrl`). Both are written when the hero Media doc is
  created; a refresh never changes the hero Media, so an editor's later edit is
  never overwritten. `imageCredit` is plain text (trimmed; no link). `imageCaption`
  is trimmed, internal whitespace/newlines collapsed to single spaces, capped at
  200 characters, and written to the Media `caption` in the default locale (like
  `alt`); an absent, empty or non-string value writes no caption at all. Central
  stores the text it is sent and applies no label policy of its own.
- Drafts are created in **`pending_review`** — the engine does NOT publish. An
  editor reviews and publishes.
- `bodyImages` (optional, per-tenant switch, default OFF; wad-multi-image P1): up to 7
  items `{ "url", "credit", "alt" }` placed as `upload` nodes inside the Lexical body.
  See **Body images** below. Absent, empty, all-malformed, or a tenant not switched on
  ⇒ the write, the response and the activity row are exactly as without the field.
  When the step runs, the 201/200 response gains `bodyImages` (see below).

### Body images (`bodyImages`)

**Placement rule (07-12-26, owner).** Every image received (max 7) is used, minus fetch/validation/budget drops; nothing is "trimmed" any more. With M plain root paragraphs, up to 0 (M <= 2), 1 (3-4), 2 (5-6) or M-1 (M >= 7, i.e. long bodies get every image, at most one per gap between paragraphs) images go inline, evenly spread and never next to an existing upload; all other successful images are appended, in array order, as a consecutive gallery after the last root child. Node ids stay keyed by input index, so a refresh with the same inputs writes an identical body. Response shape unchanged.

**Inline markers (10-12-26, PR inline body images phase 1, branch `claude/pr-inline-body-images`, NOT merged).** The engine can say exactly where each image goes. A body without markers keeps the rule above, unchanged.

- Marker: a standalone paragraph `![](body-image:N)` in `body_markdown`. N is the 1-based
  index into the RAW `bodyImages` array as sent (before malformed or duplicate items are
  dropped). The whole line must match `^!\[\]\(body-image:([A-Za-z0-9_-]{1,64})\)$`; lines
  are split on `\n` only; the line above and the line below must be empty (or the start/end
  of the body); it must sit outside ``` / ~~~ fences. A repeated key keeps the first.
- Marker mode runs only when ALL hold: at least one valid marker, non-empty `bodyImages`,
  the tenant in `ENGINE_BODY_IMAGES_TENANTS`, and a non-empty `ENGINE_BODY_IMAGES_URL_HOSTS`.
  Each named image is fetched with the same strict fetch and budget and lands exactly at
  its marker. An image with no marker is not placed (code `trimmed`). A marker naming a
  dropped or out-of-range item is removed (code `invalid_item`). A failed fetch, or the
  deadline, removes its marker line.
- Always, in every tenant and mode, before conversion: marker lines, any other
  `body-image:` text, and any engine line shaped like a hub media token
  (`![<any alt>](cms-media:<id>)`) are removed. `readMin` is counted on that cleaned text.
  `POST /api/engine/translation` cleans its `body_markdown` the same way.
- Safety net: the stored body may only reference upload ids that this request fetched or
  reused. If the inline conversion throws, or that check fails, Central converts the
  cleaned text plainly and places the images it already fetched by the old rule (no
  refetch), logs `[body-images] tenant <slug>: inline placement failed (<reason>); used the
  auto placement instead` (no URL), and answers `mode: "fallback"`.
- Response and `detail.bodyImages` gain `mode`: `inline` (markers), `auto` (old rule) or
  `fallback`. `dropped` stays `received - placed`; `invalid_item` markers name items that
  are not in `received`, so they show only in `reasons`.


```json
"bodyImages": [
  { "url": "https://<engine-storage-host>/…/1.jpg", "credit": "Photo by Jane Doe / Source", "alt": "Neutral description", "caption": "Optional caption shown under the picture" }
]
```

- Runs only when the tenant slug is in `ENGINE_BODY_IMAGES_TENANTS` AND
  `ENGINE_BODY_IMAGES_URL_HOSTS` is non-empty (empty host list = fail-closed: nothing is
  looked up or fetched). Both are read on every call; change + Redeploy.
- Item rules: `url` http(s) ≤ 2048 chars, `credit` ≤ 300, `alt` ≤ 200 (both trimmed,
  non-empty), optional `caption` ≤ 500. A malformed item is dropped on its own; duplicate URLs keep the first;
  more than 7 ⇒ the first 7. Never a 400.
- `url` MUST be a stable public URL (no signed/expiring query): the dedupe key is
  sha256 of the trimmed URL string, so a different URL means a new Media.
- Fetch: `https` only (no userinfo, no explicit port other than 443, no internal names,
  no private IPs), host in
  `ENGINE_BODY_IMAGES_URL_HOSTS` — EXACT hostnames, lowercase, NO wildcard
  (`*.supabase.co` matches nothing). Every DNS answer must be public, redirects are
  refused, 5 MB cap (streamed), only `image/jpeg`, `image/png`, `image/webp` (magic bytes
  checked; GIF/SVG refused), 16 MP pixel cap for every type (the hero keeps its own caps). Bytes are stored as received: Central
  does not re-encode, rotate or strip EXIF (the engine normalises before storing).
- Optional `caption` per item (14-12-26): a string, whitespace collapsed and trimmed,
  at most 500 characters. Empty or not a string ⇒ ignored. Over 500 ⇒ the caption is
  dropped and the image is still placed (never a 400). The websites print it under the
  picture as `{caption} Credit: …`.
- Media: tenant-scoped, `prefix` = tenant slug, `alt` + `credit` (+ `caption` when sent)
  from the item, filename `bodyimg-<sha256 32 hex>.<jpeg|png|webp>`. An existing Media with that
  name is reused without a fetch; only an EMPTY `alt`/`credit`/`caption` is filled from the item,
  a non-empty value (e.g. edited in /admin) is never overwritten. A caption changed later
  by the engine therefore does not update an already reused Media: edit it in /admin.
- Editing a Media's `caption`, `credit`, `alt` or focal point in /admin refreshes the
  tenant's article pages (`articles:all` webhook, every tenant).
- Body Media are created under the engine's `create_article` permission, exactly like
  the intake hero (no separate media permission). The host allow-list is ONE list
  shared by every enabled tenant.
- Placement: with M plain paragraphs, k = min(N, floor(M/2)) images, each right after a
  paragraph, never before the first paragraph, never two in a row, in array order.
  Images beyond k are not fetched.
- Budget: at most 3 in flight, ≤ 6 s per image, no image STARTS after 12 s, and a hard
  20 s deadline (`BODY_IMAGES_HARD_DEADLINE_MS`) over the whole step (lookups, fetches,
  Media create, reuse update): past it the article is written with NO body images and
  every image is dropped as `budget`. The route's `maxDuration` is 60.
- Upload node ids are keyed on the input index of the image, so a partial failure does
  not change the ids of the other images.
- Refresh (same `engineDraftId`): the body is rebuilt from markdown and the images are
  placed again (reused, not duplicated); a locked `body` is not touched, not converted
  and no image is fetched (the lock is decided before any image work). Refreshing while
  the switch is OFF rebuilds the body WITHOUT images.
- Any per-image failure drops that image; the article is still created/refreshed.
  The `engine_write_accepted` activity row then carries `detail.bodyImages` (counts and
  per-index drop codes, no URLs, no credits), and the response carries
  `"bodyImages": { "placed": n, "dropped": n, "reasons": { "<code>": n }, "mode": "inline|auto|fallback" }`
  (counts and codes only). When the step did not run, neither appears.
- An enabled tenant with images but an empty host list logs one warn
  (`[body-images] … ENGINE_BODY_IMAGES_URL_HOSTS is empty`, no URL).
- `ENGINE_BODY_IMAGES_ALLOW_LOCAL=true` relaxes http/loopback/explicit ports for the local probe only
  and is ignored when `VERCEL_ENV` is set or `NODE_ENV=production`.

## Responses

| Status | Body | Meaning |
|---|---|---|
| 201 | `{ ok:true, articleId, status:"pending_review", engineDraftId }` | new draft created |
| 200 | `{ ok:true, articleId, status:"refreshed", skippedLockedFields }` | engine-owned draft refreshed |
| 409 | `{ ok:false, status:"conflict", reason:"human_edited_content_not_overwritten", articleId }` | a human edited it — not overwritten |
| 409 | `{ ok:false, status:"conflict", reason:"version_mismatch", currentVersion }` | `expectedVersion` stale |
| 400 | `{ ok:false, status:"bad_request", reason:"missing byline (required author)" }` | create path only: `byline` absent, empty or blank. The one exception is a press release under the press-release exception below (`pressRelease: true` + the tenant's Press Room), which is created with no author. Other 400s: `invalid JSON body`, `missing: <fields>`, `could not derive slug` |
| 401 | `{ ok:false, status:"unauthorized" }` | bad/suspended token |
| 403 | `{ ok:false, status:"forbidden", reason }` | tenant/action not allowed |
| 422 | `{ ok:false, status:"unprocessable", reason }` | feature disabled / unknown pillar |
| 422 | `{ ok:false, status:"unprocessable", reason:"pillar not writable by engine: <slug>" }` | the pillar is engine-blocked for this tenant (`ENGINE_BLOCKED_PILLARS`: GCV `exclusive` and `pressroom`, BriefAsia `pressroom`, WAD `pressroom` (since 20-10-26), Opentechwire (`dtw`) `pressroom` (since 04-11-26), GlobalTravelPost (`gtp`) `press-room` (its `events-awards` was blocked too until the owner reopened it for the engine on 02-12-26), VowAsia (`vowasia`) `press-room`, `real-weddings` and `directory`, Asia Economic Review (`aer`) `long-view`, `interviews` and `in-focus`, AsiaGolfReview (`agr`) `course-reviews`, `rankings` and `press-room`, AsiaMaterialsBrief (`amb`) `press-room`, Pressroom / Press Room articles come only from editors); the check is on the PRIMARY `pillarSlug` only (an agr `golf-travel` primary with `sections:["rankings"]` is not blocked by it); case/whitespace-insensitive match (the reason prints the normalised slug); applies to create AND refresh |
| 422 | `{ ok:false, status:"unprocessable", reason:"pillar rule: \"<slug>\" is a single-home pillar: …" }` | single-home pillar rule (`SINGLE_HOME_PILLARS`, BriefAsia `pressroom`, GCV `pressroom`, WAD `pressroom` (since 20-10-26), Opentechwire (`dtw`) `pressroom` (since 04-11-26), GlobalTravelPost `gtp` `press-room`, VowAsia `vowasia` `press-room`, AsiaGolfReview `agr` `press-room` and AsiaMaterialsBrief `amb` `press-room`; gtp `events-awards` is not single-home): a Pressroom item may carry no other `sections[]` entry (an entry equal to the primary is ignored; for a single-home primary an unknown slug is refused too), no `subSectionSlug` / `subSectionSlugs[]` / `secondarySubSections`; and no article may list `pressroom` in `sections[]` (case/whitespace-insensitive). Checked before the idempotency lookup, so it applies to create AND refresh; logged as `integration_error`. Terminal: fix the payload, do not retry. `secondaryPillarSlugs` is never checked (ignored by intake) |
| 5xx | `{ ok:false, status:"error" }` | transient — safe to retry |

**Press-release exception (PR lane, owner decision 14-12-26).** Press releases that the
content engine's PR lane writes (packages from the Email Engine) default to the tenant's Press
Room. The engine may write that otherwise engine-blocked pillar ONLY when the body carries
`pressRelease: true` (boolean `true`, nothing else) AND `pillarSlug` is EXACTLY the tenant's
single-home pillar (`SINGLE_HOME_PILLARS`: `pressroom` for brief-asia, gcv, wad, dtw, abb;
`press-room` for gtp, vowasia, agr, amb, asn). The single-home rules still apply after the
gate (no `sections[]` entry other than the primary, no sub-section, no `secondarySubSections`:
422 `pillar rule: ...`). Every other engine-blocked pillar (GCV `exclusive`, AGR
`course-reviews` / `rankings`, ASN `columns` / `explainers` / `the-brief` outside the daily brief,
VowAsia `real-weddings` / `directory`, AER) stays 422 even with the flag; a tenant without a
single-home pillar has no exception. `pressRelease` is ignored for every other pillar. Refresh
never changes the pillar of an existing article, so an editor who moved a press release to
another section keeps it there (and a human-edited article answers 409 anyway). Code:
`isEnginePressReleaseException` in `src/lib/constants.ts`; test `npm run test:engine-press`.
Rollout: deploy Central BEFORE the content engine starts sending `pressRelease` (an older
Central answers 422 `pillar not writable by engine: pressroom`).

**Press releases have no author (owner decision 15-12-26).** A press release filed under the
exception above may come with an empty `byline` (absent, `""`, blank or not a string). It is
then created with NO author: Central looks up and creates no author record, and the public
API returns `"author": null`. The Articles author rule already makes the author optional for a
single-home (Press Room) primary pillar, so the article saves and publishes as usual; moving
it later to an ordinary section requires an author again. A press release that DOES carry a
non-empty `byline` keeps the old behaviour (author matched by exact name, else created). Every
other engine create with an empty byline still answers 400 `missing byline (required author)`,
including an ordinary pillar sent with `pressRelease: true`. Refresh never reads the byline
and never changes the author. Code: `engineIntakeAuthorStep` in
`src/lib/engine-intake-author.ts` (it reuses `isEnginePressReleaseException`, no second copy
of the rule); test `npm run test:engine-press`. Rollout: deploy Central BEFORE the content
engine stops sending a byline for press releases (an older Central answers 400 and the
article ends in `publish_failed`). Each website must render a Press Room article with
`author: null` (Central sends `null`, never a placeholder name); check the web apps before
the engine change goes live.

### GlobalTravelPost (`gtp`) notes

- Tenant slug / `publicationId` `gtp`. Engine-writable pillars: `news`, `destinations`,
  `business-of-travel`, `experiences-luxury`, `events-awards`; `press-room` is
  editor-only (422 above). Taxonomy source of truth: `scripts/lib/gtp-taxonomy.ts`.
  **Owner decision 02-12-26:** `events-awards` (editor-only since launch) is reopened for
  the engine ("news with substance": outcomes and figures from trade shows and award
  results). The engine sends it with NO `subSectionSlug`; the sub-sections
  `industry-calendar` and `gtp-events` stay editor-only by convention (Central does not
  block sub-sections; the engine taxonomy omits them). Because the hub block derives from
  the same map, the hub composer may write `events-awards` too. `press-room` stays blocked.
- **`engineDraftId` convention:** send `content-engine:gtp:<article.id>` (stable per
  engine row, independent of the source URL; the gcv/wad clients already do this). Without
  it Central dedups on `sourceProvenance.url` only, and an article with no source URL has
  no dedupe at all (a retry creates a duplicate).
- **Secondary sections come from `sections[]`, not `secondaryPillarSlugs`** (the latter is
  accepted and ignored). Recommended for gtp: one primary pillar plus an optional
  sub-section, no secondary sections.
- `byline` must equal a gtp `authors.name` exactly (`Daniel Cheong`, `Priya Nair`,
  `Marcus Tan`, `Natalie Ong`, `Yuki Hamada`, `GTP Newsroom`); an unmatched byline
  silently creates a "ghost" author (role Staff Writer, no slug, no rank).
- The tenant is created with `autoPublishEngineDrafts=false`, so gtp intake lands
  `pending_review`.

### VowAsia (`vowasia`) notes

- Tenant slug / `publicationId` `vowasia` (one string for the content-engine registry id,
  the Central tenant slug, the hub `cmsSlug` and the intake `publicationId`).
  Engine-writable pillars: `venues`, `destination-weddings`, `style`, `planning`,
  `wedding-business`; `press-room` is single-home AND editor-only (both 422 rows above);
  `real-weddings` and `directory` are editor-only but NOT single-home (owner decision
  13-10-26). Taxonomy source of truth: `scripts/lib/vowasia-taxonomy.ts`.
- Single pillar: send one primary `pillarSlug` and no `sections[]` entries (owner decision
  13-10-26); an optional sub-section is allowed except under `press-room`.
- `engineDraftId`: `content-engine:vowasia:<article.id>`, same convention as gtp.
- `byline` must equal a vowasia `authors.name` exactly (`Serene Chia`, `Aarti Menon`,
  `Danish Iskandar`, `Hanna Pang`, `Yumi Nakagawa`, `Ishaan Bhatt`; names from the design
  team page, PENDING owner confirmation); an unmatched byline creates a "ghost" author.
- Status 13-10-26: code only. The tenant, the taxonomy rows and any engine record do NOT
  exist yet; intake for `vowasia` answers 4xx until the owner creates them.

### Asia Economic Review (`aer`) notes

- Tenant slug / `publicationId` `aer`. Engine-writable pillars: `asia-watch`, `briefings`,
  `corporate-asia`; `long-view`, `interviews`, `in-focus` are editor-only (422 `pillar not
  writable by engine`, row above). No single-home pillar. Taxonomy source of truth:
  `scripts/lib/aer-taxonomy.ts`.
- `engineDraftId`: `content-engine:aer:<article.id>`, same convention as gtp/vowasia.
- `byline` must equal an aer `authors.name` exactly (`Lena Ho`, `Arjun Menon`,
  `Mei Fong Chua`, `Rahul Sethi`); no shared "editorial team" byline.
- Status 19-10-26: code only; intake for `aer` answers 4xx until the owner creates the
  tenant, taxonomy and engine record.

### AsiaGolfReview (`agr`) notes

- Tenant slug / `publicationId` `agr`. Engine-writable pillars: `golf-travel`, `the-game`,
  `gear-style`, `golf-business` (all have sub-sections: send `subSectionSlug(s)`);
  `course-reviews`, `rankings` and `press-room` are editor-only (422 `pillar not writable by
  engine`). `press-room` is single-home; unhyphenated `pressroom` means nothing for agr.
  Taxonomy source of truth: `scripts/lib/agr-taxonomy.ts`.
- `engineDraftId`: `content-engine:agr:<article.id>`, same convention as gtp/vowasia/aer.
- `byline` must equal an agr `authors.name` exactly (`Rachel Lim`, `Arjun Mehta`,
  `Kenji Sato`, `Ha Tran`, `Daniel Wong`); no shared "AGR Editors" byline.
- Status 23-10-26: code only; intake for `agr` answers 4xx until the owner creates the
  tenant, taxonomy and engine record.

### AsiaBeautyBrief (`abb`) notes

- Tenant slug / `publicationId` `abb`. Engine-writable pillars: `briefing`, `markets`,
  `supply`, `trends`, `professional`; `pressroom` is single-home AND editor-only (422).
  `press-room` is not a pillar on abb and is not blocked. Taxonomy source of truth:
  `scripts/lib/abb-taxonomy.ts` (from the canonical `abb-taxonomy_22-10-26.json`).
- `byline` must equal an abb `authors.name` exactly: `Joanne Lau`, `Kim Seo-yeon`,
  `Kavita Rao`, `Emi Fujita`, `Nathan Leong`.
- **Booths (The Beauty Exhibition) are editor-only.** The engine has no write path: intake
  only creates/refreshes articles, there is no booths engine action, and an engine token
  does not authenticate Payload REST (`/api/booths` answers 403; probe
  `npm run probe:abb-booths`). The booth-to-article link is stored on the booth.
  The same holds for amb (AsiaMaterialsBrief's The Exhibition reuses `booths`).
- Status 22-10-26: code only; tenant, taxonomy and engine record do not exist yet.

### AsiaMaterialsBrief (`amb`) notes

- Tenant slug / `publicationId` `amb`. Engine-writable pillars: `briefing` (default),
  `materials`, `interiors-ffe`, `lighting-tech`, `projects` (all have sub-sections: send
  `subSectionSlug(s)`); `press-room` is single-home AND editor-only (422 `pillar not writable
  by engine`); unhyphenated `pressroom` means nothing for amb. Central does NOT block
  sub-sections: keeping the engine off `projects/specified` and `projects/design-voices` is
  the content engine's job (list: `AMB_ENGINE_EXCLUDED_SUBSECTIONS`). Taxonomy source of
  truth: `scripts/lib/amb-taxonomy.ts`.
- `engineDraftId`: `content-engine:amb:<article.id>`, same convention as gtp/vowasia/aer/agr.
- `byline` must equal an amb `authors.name` exactly (`Rachel Tan`, `Marcus Lim`,
  `Siriporn Chaiyasit`, `Dimas Prasetyo`, `Lin Wei`, `Aisyah Rahman`); no shared
  "AMB Newsroom" byline.
- **Booths (The Exhibition) are editor-only**, exactly as for abb: the engine has no write
  path to `booths`.
- Status 27-10-26: code only; intake for `amb` answers 4xx until the owner creates the
  tenant, taxonomy and engine record.

### Asianomist (`asn`) notes

- Tenant slug / `publicationId` `asn`. Engine-writable pillars: `economies` (default),
  `markets`, `industries` (with sub-sections: send `subSectionSlug(s)`), `banking-fintech`,
  `wealth` (no sub-sections). Editor-only (422 `pillar not writable by engine`):
  `the-brief`, `columns`, `explainers`, `press-room`; `press-room` is also single-home;
  unhyphenated `pressroom` means nothing for asn. Taxonomy source of truth:
  `scripts/lib/asn-taxonomy.ts`.
- **Daily brief exception (D13, 02-12-26):** the engine may write `the-brief` ONLY for
  its daily newsletter, when ALL hold: `contentType` is exactly `"daily-brief"`, an
  explicit `slug` matching `^the-brief-\d{4}-\d{2}-\d{2}$`, and no sub-section
  (`subSectionSlug`, `subSectionSlugs[]`, `secondarySubSections[]` absent or empty).
  `engineDraftId`: `content-engine:asn:brief:<slug>`. Any other `the-brief` write
  (no/other contentType, other slug, `week-ahead` / `weekend-read`), and every write to
  `columns` / `explainers` / `press-room`, still answers 422. Code:
  `isEngineDailyBriefException` in `src/lib/constants.ts`.
- `engineDraftId`: `content-engine:asn:<article.id>`, same convention as gtp/vowasia/aer/agr/amb.
- `byline` must equal an asn `authors.name` exactly (`Mark Chen`, `Anna Lee`, `Linh Tran`,
  `Ken Mori`, `Grace Ong`, `Ryan Cruz`); no shared "Asianomist Desk" / newsroom byline.
- Status 05-11-26: code only; intake for `asn` answers 4xx until the owner creates the
  tenant, taxonomy and engine record.

### `contentType` — what the document is

Optional. `"article"` (default) or `"daily-brief"`. Set on create only; a refresh
of an existing draft never re-classifies it.

Omit it for ordinary output. Send `"daily-brief"` for a machine-composed digest
of a publication's own reporting — the content-engine's AM/PM brief — so reader
sites can keep it out of news feeds while still serving it at its own URL.

Unrecognised values fall back to `"article"` rather than returning 400: this
endpoint carries several publications' daily output and must not start rejecting
posts over a metadata field it does not recognise.

Ordinary articles carry no marker of their own — absence means article. Consumers
filter with a positive match (`content_type=article`), never by negation.

**Retry rule:** retry on 5xx (transient). Do NOT retry 4xx/409 (terminal).

## Duplicate handling

The CMS dedups per tenant on `engineDraftId`, then `engineSourceUrl`. Re-sending
the same draft refreshes the existing engine-owned record (no duplicate). Once a
human edits it, re-sends return 409 and are not applied.

## Conflict handling

On a refresh, any field listed in the article's **lockedFields** is skipped and
recorded in **Engine Conflict Log** (with `engineValue` vs `currentValue`) and the
refresh still succeeds (200, `skippedLockedFields`). Both values are stored as one
object shape: `{kind:"text",text}`, `{kind:"number",number}` (version mismatch),
`{kind:"richtext",topLevelNodes}` (a body is summarised, never copied), `{kind:"empty"}`
or `{kind:"other",type}`. Writing the log is best-effort: a logging failure never
changes the intake response. A human-edited article is refused entirely (409). All
outcomes are recorded in the **Activity Log**.

## Translation jobs

A translation engine (action `create_translation`) claims work and returns results:

```
GET  {CMS_URL}/api/engine/translation?publicationId=brief-asia      → { jobs:[...] }
POST {CMS_URL}/api/engine/translation
     { "articleId": 123, "locale": "vi", "jobId": "...",
       "fields": { "title": "...", "dek": "...", "body_markdown": "..." } }
```

Approved/locked translations are never overwritten (409). See
[10-translation.md](10-translation.md).

## Hero replace

`POST {CMS_URL}/api/engine/articles/hero` swaps ONLY `heroImage` on one article of one
tenant (rights takedown or editorial fix of an engine pool image). It is used by the
content-engine `npm run media:replace` CLI (media-gtp-vowasia phase 5). Code:
`src/app/api/engine/articles/hero/route.ts` (binding) and
`src/lib/engine-hero-replace-core.ts` (logic; the header lists the check order).

**Off by default.** Two gates on top of the engine bearer:

- the engine must hold BOTH `update_article` and `upload_media` (missing one: 403
  `forbidden`, `reason: action not allowed: <action>`, plus an `engine_action_denied`
  activity row); no new engine action exists;
- the tenant slug must be listed in `ENGINE_HERO_REPLACE_TENANTS` (CSV, exact match,
  read on every call; unset/empty = OFF). Not listed: 403 `feature_disabled` before any
  article is read;
- `ENGINE_HERO_REPLACE_URL_HOSTS` must be non-empty (fail closed): a listed tenant with an
  empty host list answers 403 `feature_disabled`, `reason: hero replace url hosts not
  configured`, before any article read or fetch (only the local probe with
  `ENGINE_HERO_REPLACE_ALLOW_LOCAL` is exempt). Both `feature_disabled` answers log an
  `engine_action_denied` row with `detail: {action: "replace_hero", reason}`.

Request (`Content-Type: application/json`, body at most 16 KB measured on the text):

| Field | Required | Notes |
|---|---|---|
| `publicationId` | yes when the engine has several tenants | tenant slug |
| `engineDraftId` | yes | the intake key (`content-engine:<pub>:<articles.id>`); lookup is tenant-scoped, another tenant's id is a 404 |
| `expectedHeroMediaId` | yes (may be `null`) | the Central Media id the caller believes is current; `null` = "expects no hero" |
| `heroImageUrl` | yes unless `dryRun` | https only; see "URL rules" |
| `imageCredit` | no | trimmed plain text; empty = Media credit unset |
| `imageCaption` | no | same rules as intake (trim, collapse, 200-char cap) |
| `replacementKey` | yes unless `dryRun` | 1-120 chars; the CLI sends `replace:<articles.id>:<old asset>:<new asset>` |
| `reason` | yes unless `dryRun` | 1-200 chars, stored in the activity detail |
| `dryRun` | no | `true` = inspect only |

Responses (error envelope as intake: `{ok:false, status, reason}`):

| HTTP | `status` | When |
|---|---|---|
| 200 | `replaced` | `{ok, articleId, oldMediaId, newMediaId, heroUrl, version}` |
| 200 | `noop` | the `replacementKey` token is already in the current hero filename (`{articleId, currentHeroMediaId, heroUrl}`) |
| 200 | `dry_run` | `{articleId, currentHeroMediaId, currentHeroCredit, currentHeroFilename, version, workflowStatus, draftDiverged}`; never fetches, writes or logs |
| 400 | `bad_request` | invalid JSON or fields (`reason` names them) |
| 401 | `unauthorized` | unknown / inactive bearer |
| 403 | `forbidden` / `feature_disabled` | missing action, tenant not allowed, tenant not in the env switch, or host list empty |
| 404 | `not_found` | no such `engineDraftId` in THIS tenant |
| 409 | `hero_changed` | current hero differs from `expectedHeroMediaId` (`currentHeroMediaId` in the body) |
| 409 | `draft_diverged` | the article has a pending draft / newer version (`reason: article has unpublished changes`), or the post-write check refused and rolled the write back (`reason: post_write_mismatch:<fields|status|version>`; same status, so clients keep mapping by `status`) |
| 413 | `too_large` | body over 16 KB |
| 422 | `unprocessable` | `articles` feature off; `reason` starts with `invalid_hero_url`, `hero_not_an_image`, `hero_too_large` or `article_invalid`; or a single-home rule message |
| 500 | `error` | `reason: internal error` only (detail goes to an `integration_error` activity row) |
| 502 | `hero_upload_failed` | fetch or Media create failed; the article is untouched |
| 503 | `busy` | article lock busy; retry once after a few seconds |

What the write does: a NEW Media doc (the old one is kept for audit; filename
`<slug>-r<first 8 hex of sha256(replacementKey)>.<ext>`, `alt` = the article's
default-locale title), then a non-draft update of `heroImage` only, inside the hub
article lock plus a `FOR NO KEY UPDATE` row lock, with the draft gate re-run inside the
lock and a post-write check (only `heroImage`/`updatedAt` may move; `version`,
`_status`, `workflowStatus`, `publishedAt` must stay equal; a violation rolls back with
409). The update carries `context.heroSwap`, so `version` is NOT bumped and
translations are not re-queued. `editedByHuman` is not checked (an editor's own swap
is protected by `expectedHeroMediaId`); any `workflowStatus` is accepted. The legacy
imported shape (`_status: draft` + `workflowStatus: published`) keeps both values. The
post-write check also requires the row to point at the new Media id. The write runs
with `context.disableRevalidate`; the signed revalidate webhook (`tags: ["articles:all"]`,
the article slug) is sent ONCE after the transaction committed, only for `replaced`
(best-effort, never fails the call; no webhook on noop / 409 / rollback). Exactly one `engine_write_accepted`
row is logged with `detail: {action: "replace_hero", reason, replacementKey,
oldMediaId, newMediaId}`.

URL rules (`validateHeroFetchUrl` + the upload helper): https only, no userinfo, no
literal private/loopback/link-local/metadata address or internal name, every DNS
answer must be public, no redirects (`redirect: manual`, 3xx = 422), 15 s timeout,
the DNS lookup bounded by the same timeout, response type `image/jpeg|png|webp` (or
`application/octet-stream` / no type, decided by the sniff) AND matching magic bytes
(the stored type is the sniffed one), body streamed and cut at 15 MB, decoded header
within the per-type pixel cap of the hub direct upload (JPEG/PNG 50 MP, WebP 16.8 MP;
over = 422 `hero_too_large`, undecodable = 422 `hero_not_an_image`). Every
`invalid_hero_url` refusal logs an `integration_error` row with the guard reason only
(never the URL). `ENGINE_HERO_REPLACE_URL_HOSTS` (CSV of exact hosts) pins the source
host and is REQUIRED: empty = the route is off for every tenant (403 above). `ENGINE_HERO_REPLACE_ALLOW_LOCAL=true` relaxes http + loopback for the local
probe only and is ignored when `VERCEL_ENV` is set or `NODE_ENV=production`. Residual:
DNS rebinding between the lookup and the connect.

Checks: `npm run test:engine-hero` (unit, no DB) and `npm run probe:hero-replace`
(disposable local Postgres + `next dev`, cases HP1-HP11). Enable / rollback:
[11-operations.md](11-operations.md) "Engine hero replace".

## Check activity

Admin → **Activity Log** filters by tenant + event type (engine_write_accepted /
_skipped, engine_auth_failed, engine_tenant_denied, engine_action_denied,
conflict_logged, translation_*). **Content Engines** shows each engine's
`lastSeenAt` + status.

## Revoke

Set the engine **status** to `suspended` or `revoked` — the next request is
rejected with 401 and logged.
