/**
 * Shared platform constants: tenant feature flags, roles, engine actions,
 * article statuses, translation states. Centralized so collections, access
 * functions, and route handlers all read the same source of truth.
 */

// ── Per-tenant feature flags ────────────────────────────────────────────────
// Each key gates a content type / module. Stored on Tenants.features as a group
// of booleans. Used by: admin visibility, public API exposure, engine intake.
export const FEATURE_KEYS = [
  "articles",
  "newsletters",
  "podcasts",
  "marketData", // MarketSnapshots / FxRates / TrendingBlocks
  "sponsorSlots",
  "wireDrops",
  "corrections",
  "translations",
  "dashboards", // FundingRows / AiLeaderboardRows (DTW dashboards)
  "citiesMap", // Cities (WTB "The Map" / /place directory)
  "video", // VideoMedia + the Articles video fields (short-form article video)
  "exhibition", // Booths (AsiaBeautyBrief "The Beauty Exhibition" directory)
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

// ── Pillars the content engine may NOT write into ───────────────────────────
// Tenant-slug-keyed so the same pillar slug on a DIFFERENT tenant is unaffected.
// Hardcoded on purpose: a code constant cannot be accidentally un-ticked by an
// admin, and this needs no schema field / migration.
//
// NOTE: GCV's `exclusive` here is a PILLAR slug (the hand-curated Exclusive
// pillar) — it is NOT and must never be confused with BriefAsia's unrelated
// `Articles.exclusive` disclosure boolean.
//
// BriefAsia `pressroom` (owner decision 05-10-26): the content engine may not
// create or refresh Pressroom articles; they come only from editors (admin /
// Console) and the owner's scripts. GCV `pressroom` (owner decision 05-10-26,
// GCV Pressroom parity) is blocked the same way: editor-only. WAD `pressroom`
// (owner decision 20-10-26, WAD Pressroom parity) is blocked the same way too:
// editor-only. Opentechwire (tenant `dtw`) `pressroom` (owner decision
// 04-11-26, OTW Pressroom) is blocked the same way: editor-only.
//
// GTP (GlobalTravelPost, tenant `gtp`, gtp-launch P1): `press-room` (hyphenated
// slug; single-home too, see below) and `events-awards` are editor-only. The
// engine block checks the PRIMARY pillar only; `events-awards` is NOT
// single-home, so it keeps sub-sections, secondary sections and a REQUIRED
// author. The four other gtp pillars stay engine-writable.
// Owner decision 02-12-26: `events-awards` is reopened for the engine ("news
// with substance": outcomes and figures from trade shows and award results;
// the engine sends it with NO sub-section). Only `press-room` stays
// engine-blocked, so all five other gtp pillars are engine-writable. Because
// the hub block derives from this map, the hub composer may write
// `events-awards` too (owner answer Q1, 02-12-26).
//
// VowAsia (tenant `vowasia`, vowasia launch P1, owner decision 13-10-26):
// `press-room` (hyphenated slug, like gtp; single-home too, see below) is
// editor-only. Owner decision 13-10-26: `real-weddings` and `directory` are
// also engine-blocked (editor-only) but NOT single-home (like gtp
// `events-awards`). VowAsia has no `events-awards` pillar; its five other
// pillars stay engine-writable.
//
// Asia Economic Review (tenant `aer`, aer launch W2, owner
// decision 19-10-26): `long-view`, `interviews` and `in-focus` are editor-only.
// AER has NO single-home pillar (it publishes no press releases), so it has no
// SINGLE_HOME_PILLARS entry; the blocked pillars keep sub-sections, secondary
// sections and a REQUIRED author. `asia-watch`, `briefings` and
// `corporate-asia` stay engine-writable.
//
// AsiaGolfReview (tenant `agr`, agr launch W2, owner decision 23-10-26):
// `course-reviews` and `rankings` are editor-only (reviews are played on-site,
// rankings come from a named panel); `press-room` (hyphenated slug, like
// gtp/vowasia; single-home too, see below) is editor-only. `course-reviews`
// and `rankings` are NOT single-home: they keep sub-sections, secondary
// sections and a REQUIRED author. `golf-travel`, `the-game`, `gear-style` and
// `golf-business` stay engine-writable. The unhyphenated `pressroom` means
// nothing for agr.
//
// AsiaBeautyBrief (tenant `abb`, abb launch, owner decision 22-10-26):
// `pressroom` (unhyphenated, like BriefAsia/GCV/WAD; single-home too, see below)
// is editor-only. abb has no `events-awards` pillar; `press-room` on abb is NOT
// blocked (exact slug match). Its five other pillars stay engine-writable.
//
// AsiaMaterialsBrief (tenant `amb`, amb launch W2, owner decision 27-10-26):
// only `press-room` (hyphenated slug, like gtp/vowasia/agr; single-home too, see
// below) is editor-only. `briefing`, `materials`, `interiors-ffe`,
// `lighting-tech` and `projects` stay engine-writable. The plan also keeps the
// engine off the `projects` sub-sections `specified` and `design-voices`
// (named suppliers / real interviews); there is no sub-section block here, that
// rule lives in the content-engine amb publication. The unhyphenated
// `pressroom` means nothing for amb.
//
// Asianomist (tenant `asn`, asn launch W2, owner default 05-11-26 from the
// legacy site's `taxonomy_ai_excluded`, split per the design): `the-brief`
// (editor-curated), `columns` (signed opinion), `explainers` and `press-room`
// (hyphenated slug, like gtp/vowasia/agr/amb; single-home too, see below) are
// editor-only. `the-brief`, `columns` and `explainers` are NOT single-home:
// they keep sub-sections, secondary sections and a REQUIRED author.
// `economies`, `markets`, `banking-fintech`, `industries` and `wealth` stay
// engine-writable. The unhyphenated `pressroom` means nothing for asn.
export const ENGINE_BLOCKED_PILLARS: Record<string, string[]> = {
  abb: ["pressroom"],
  gcv: ["exclusive", "pressroom"],
  "brief-asia": ["pressroom"],
  gtp: ["press-room"],
  vowasia: ["press-room", "real-weddings", "directory"],
  wad: ["pressroom"],
  dtw: ["pressroom"],
  aer: ["long-view", "interviews", "in-focus"],
  agr: ["course-reviews", "rankings", "press-room"],
  amb: ["press-room"],
  asn: ["the-brief", "columns", "explainers", "press-room"],
};

/**
 * Engine-blocked pillars that are NOT single-home but that editors may still
 * choose from the hub (APCGHub composer), as the PRIMARY pillar and as a
 * SECONDARY section. The engine stays blocked (intake keeps
 * `isEngineBlockedPillar`).
 *
 * GCV `exclusive` (owner decision 10-11-26): the hand-curated Exclusive pillar
 * is written by editors, and the hub is now where editors write. Not
 * single-home: sub-section rule, secondary sections and a REQUIRED author apply.
 * Owner decision 10-11-26 (same day): also allowed as a secondary section.
 */
export const HUB_WRITABLE_BLOCKED_PILLARS: Record<string, string[]> = {
  gcv: ["exclusive"],
};

/**
 * True when the HUB may not write into `pillarSlug` for `tenantSlug` (hub
 * Pressroom authoring, 05-11-26, owner decision): every engine-blocked pillar
 * EXCEPT the tenant's single-home pillars (Pressroom / Press Room), which
 * editors post from the hub, and EXCEPT `HUB_WRITABLE_BLOCKED_PILLARS`
 * (GCV `exclusive`, 10-11-26). Engine intake keeps `isEngineBlockedPillar`.
 * Same trim + lower-case comparison on every list.
 */
export function isHubBlockedPillar(tenantSlug: string | undefined | null, pillarSlug: string): boolean {
  if (!isEngineBlockedPillar(tenantSlug, pillarSlug)) return false;
  const want = normalizeEngineBlockedSlug(pillarSlug);
  const t = tenantSlug as string;
  const allowed = [...(SINGLE_HOME_PILLARS[t] ?? []), ...(HUB_WRITABLE_BLOCKED_PILLARS[t] ?? [])];
  return !allowed.some((s) => normalizeEngineBlockedSlug(s) === want);
}

/**
 * True when the HUB may not use `pillarSlug` as a SECONDARY section for
 * `tenantSlug`: every engine-blocked pillar EXCEPT `HUB_WRITABLE_BLOCKED_PILLARS`
 * (GCV `exclusive`, 10-11-26). Single-home pillars stay refused here: a
 * single-home pillar is never another article's secondary section.
 */
export function isHubBlockedSecondaryPillar(tenantSlug: string | undefined | null, pillarSlug: string): boolean {
  if (!isEngineBlockedPillar(tenantSlug, pillarSlug)) return false;
  const want = normalizeEngineBlockedSlug(pillarSlug);
  return !(HUB_WRITABLE_BLOCKED_PILLARS[tenantSlug as string] ?? []).some((s) => normalizeEngineBlockedSlug(s) === want);
}

/** Normalised slug used by the engine-blocked gate (trim + lower-case). */
export function normalizeEngineBlockedSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

/**
 * True when the engine may not write into `pillarSlug` for `tenantSlug`.
 * Case/whitespace-insensitive on both sides (a safe superset: ` PRESSROOM `
 * is blocked too, so a case-variant primary cannot slip past on refresh).
 */
export function isEngineBlockedPillar(tenantSlug: string | undefined | null, pillarSlug: string): boolean {
  if (!tenantSlug) return false;
  const want = normalizeEngineBlockedSlug(pillarSlug);
  if (!want) return false;
  return (ENGINE_BLOCKED_PILLARS[tenantSlug] ?? []).some((s) => normalizeEngineBlockedSlug(s) === want);
}

// ── Engine daily-brief exception (asn The Brief, owner decision D13, 02-12-26) ──
// The content engine publishes ONE daily newsletter per day for Asianomist into
// the editor-only pillar `the-brief`. The block above stays as it is; this is a
// NARROW carve-out read by the engine intake only (the hub keeps
// `isHubBlockedPillar`, unchanged). Every condition must hold:
//   - tenant + pillar listed below (today only asn / the-brief),
//   - `contentType` is exactly "daily-brief",
//   - an explicit `slug` matching ENGINE_DAILY_BRIEF_SLUG_RE (the-brief-YYYY-MM-DD),
//   - no sub-section at all (`subSectionSlug`, `subSectionSlugs[]`,
//     `secondarySubSections[]`), so `week-ahead` / `weekend-read` stay editor-only.
// Anything else (ordinary asn articles, `columns` / `explainers` / `press-room`,
// other tenants) is still refused with 422 "pillar not writable by engine".
export const ENGINE_DAILY_BRIEF_PILLARS: Record<string, string[]> = {
  asn: ["the-brief"],
};

/** Slug the engine must send for a daily brief in an engine-blocked pillar. */
export const ENGINE_DAILY_BRIEF_SLUG_RE = /^the-brief-\d{4}-\d{2}-\d{2}$/;

function hasAnySubSection(body: { subSectionSlug?: unknown; subSectionSlugs?: unknown; secondarySubSections?: unknown }): boolean {
  const present = (x: unknown) => (typeof x === "string" ? x.trim() !== "" : x != null);
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
  return present(body.subSectionSlug) || list(body.subSectionSlugs).some(present) || list(body.secondarySubSections).some((x) => x != null);
}

/**
 * True when an engine intake request may write into an otherwise
 * engine-blocked pillar because it is the tenant's daily brief (D13). Pure; the
 * intake calls it only after `isEngineBlockedPillar` returned true.
 */
export function isEngineDailyBriefException(
  tenantSlug: string | undefined | null,
  body: { pillarSlug?: unknown; contentType?: unknown; slug?: unknown; subSectionSlug?: unknown; subSectionSlugs?: unknown; secondarySubSections?: unknown },
): boolean {
  if (!tenantSlug || typeof body.pillarSlug !== "string") return false;
  const want = normalizeEngineBlockedSlug(body.pillarSlug);
  if (!(ENGINE_DAILY_BRIEF_PILLARS[tenantSlug] ?? []).some((s) => normalizeEngineBlockedSlug(s) === want)) return false;
  if (body.contentType !== "daily-brief") return false;
  if (typeof body.slug !== "string" || !ENGINE_DAILY_BRIEF_SLUG_RE.test(body.slug)) return false;
  return !hasAnySubSection(body);
}

// ── Single-home pillars ─────────────────────────────────────────────────────
// A single-home pillar's articles belong to nothing else: no secondary
// sections, no sub-section, never added as another article's secondary section,
// no sub-sections of its own, and (BriefAsia) never flagged `exclusive`.
// Tenant-slug-keyed like ENGINE_BLOCKED_PILLARS: BriefAsia, (since 05-10-26)
// GCV, (since 20-10-26, owner decision) WAD and (since 04-11-26, owner
// decision) Opentechwire (`dtw`) `pressroom` are single-home, each with an
// optional author. The same slug on any other tenant is unaffected.
// Code constant on purpose: no schema field, no
// migration. Enforced by src/lib/single-home-pillars.ts + its hooks; the slug is
// protected from rename / tenant move / in-use delete by the Pillars guards.
// GTP `press-room` (hyphenated, exact slug; gtp-launch P1) is single-home with
// an optional author, like the Pressroom pillars; GTP `events-awards` is NOT
// (it was only engine-blocked, above; since 02-12-26 it is not blocked at all).
// VowAsia `press-room` (vowasia launch P1, owner decision 13-10-26: "pressroom
// is a pillar and has no secondary pillar") is single-home with an optional
// author, exactly like GTP `press-room`.
// AsiaGolfReview `press-room` (agr launch W2, owner decision 23-10-26) is
// single-home with an optional author, exactly like GTP `press-room`; agr
// `pressroom` (unhyphenated) is NOT single-home.
// AsiaBeautyBrief `pressroom` (abb launch, owner decision 22-10-26) is
// single-home with an optional author, like the other Pressroom pillars.
// AsiaMaterialsBrief `press-room` (amb launch W2, owner decision 27-10-26) is
// single-home with an optional author, exactly like GTP/AGR `press-room`; amb
// `pressroom` (unhyphenated) is NOT single-home.
// Asianomist `press-room` (asn launch W2, owner default 05-11-26) is
// single-home with an optional author, exactly like GTP/AGR/AMB `press-room`;
// asn `pressroom` (unhyphenated) is NOT single-home.
export const SINGLE_HOME_PILLARS: Record<string, string[]> = {
  abb: ["pressroom"],
  "brief-asia": ["pressroom"],
  gcv: ["pressroom"],
  gtp: ["press-room"],
  vowasia: ["press-room"],
  wad: ["pressroom"],
  dtw: ["pressroom"],
  agr: ["press-room"],
  amb: ["press-room"],
  asn: ["press-room"],
};

// ── Engine press-release exception (PR lane, owner decision 14-12-26) ───────
// Press releases written by the content engine's PR lane (packages sent by the
// Email Engine) default to the tenant's Press Room. The engine block above
// stays as it is; this is a NARROW carve-out read by the engine intake only
// (the hub keeps `isHubBlockedPillar`, unchanged). Every condition must hold:
//   - the body carries `pressRelease: true` (boolean true, nothing else),
//   - `pillarSlug` is EXACTLY one of the tenant's SINGLE_HOME_PILLARS (its
//     Press Room),
//     so the single-home rules still apply after this gate (no sub-section, no
//     secondary section, never `exclusive`: intake step 3c refuses them).
// Other blocked pillars (GCV `exclusive`, AGR `course-reviews` / `rankings`,
// ASN `columns`, ...) stay refused even with the flag. A tenant without a
// single-home pillar (e.g. `aer`) has no exception at all.
/**
 * True when an engine intake request may write into the tenant's Press Room
 * because it is a press release from the engine's PR lane. Pure; the intake
 * calls it only after `isEngineBlockedPillar` returned true.
 */
export function isEnginePressReleaseException(
  tenantSlug: string | undefined | null,
  body: { pillarSlug?: unknown; pressRelease?: unknown },
): boolean {
  if (!tenantSlug || body.pressRelease !== true || typeof body.pillarSlug !== "string") return false;
  // EXACT slug match, like `isSingleHomePillar`: a case/whitespace variant
  // (` PRESSROOM `) is still blocked by the normalised engine gate but would
  // not be seen as single-home by intake step 3c, so it must not pass here.
  const pillarSlug = body.pillarSlug;
  return (SINGLE_HOME_PILLARS[tenantSlug] ?? []).includes(pillarSlug);
}

// ── Top-level user role (global identity) ───────────────────────────────────
// Tenant-scoped roles live on TenantMemberships, not here.
export const USER_ROLES = ["systemAdmin", "standard"] as const;
export type UserRole = (typeof USER_ROLES)[number];

// ── Per-tenant membership role ──────────────────────────────────────────────
export const MEMBERSHIP_ROLES = ["websiteAdmin", "editor", "contributor"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

// ── Article workflow statuses ───────────────────────────────────────────────
// This is the editorial workflow status. It is SEPARATE from Payload's native
// draft/published `_status` (which we still enable for version history). The
// `workflowStatus` field below carries the full editorial lifecycle.
export const ARTICLE_STATUSES = [
  "draft",
  "pending_review",
  "approved",
  "scheduled",
  "published",
  "hidden",
  "archived",
] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

/** Statuses a contributor WITHOUT publish rights may set. */
export const CONTRIBUTOR_ALLOWED_STATUSES: ArticleStatus[] = ["draft", "pending_review"];

/** Statuses that mean "live to the public". */
export const PUBLIC_VISIBLE_STATUSES: ArticleStatus[] = ["published"];

// ── Content origin ──────────────────────────────────────────────────────────
export const CONTENT_ORIGINS = ["engine", "manual", "import"] as const;
export type ContentOrigin = (typeof CONTENT_ORIGINS)[number];

// ── Content type ────────────────────────────────────────────────────────────
// WHAT a document is, as opposed to `origin` (WHO produced it). Only the daily
// brief is marked; everything else — engine-written and hand-written alike — is
// an ordinary article. The column carries a NOT NULL DEFAULT so consumers can
// filter with a plain positive match instead of null-safe gymnastics.
export const CONTENT_TYPES = [
  { label: "Article", value: "article" },
  { label: "Daily brief", value: "daily-brief" },
] as const;
export type ContentTypeValue = (typeof CONTENT_TYPES)[number]["value"];
export const CONTENT_TYPE_VALUES: readonly ContentTypeValue[] = CONTENT_TYPES.map((c) => c.value);

/** Narrow an untrusted string to a ContentTypeValue. Anything else → null. */
export function toContentTypeValue(raw: unknown): ContentTypeValue | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim();
  return (CONTENT_TYPE_VALUES as readonly string[]).includes(v) ? (v as ContentTypeValue) : null;
}

// ── Content-engine actions ──────────────────────────────────────────────────
// Granted per engine on ContentEngines.allowedActions. The intake/translation
// handlers map an incoming operation to one of these and check membership.
export const ENGINE_ACTIONS = [
  "create_article",
  "update_article",
  "create_translation",
  "update_translation",
  "upload_media",
  "create_podcast",
  "update_market_data",
  "import",
] as const;
export type EngineAction = (typeof ENGINE_ACTIONS)[number];

export const ENGINE_TYPES = [
  "crawler",
  "writer",
  "translator",
  "finance",
  "podcast",
  "importer",
  "other",
] as const;
export type EngineType = (typeof ENGINE_TYPES)[number];

// ── Translation states (per article × locale) ───────────────────────────────
export const TRANSLATION_STATES = [
  "none",
  "pending",
  "translating",
  "machine_translated",
  "needs_review",
  "approved",
  "locked",
  "outdated",
  "failed",
] as const;
export type TranslationState = (typeof TRANSLATION_STATES)[number];

/** States whose stored translation must NEVER be auto-overwritten by an engine. */
export const PROTECTED_TRANSLATION_STATES: TranslationState[] = ["approved", "locked"];

export const TRANSLATION_JOB_STATUSES = [
  "queued",
  "claimed",
  "in_progress",
  "completed",
  "failed",
  "cancelled",
] as const;
export type TranslationJobStatus = (typeof TRANSLATION_JOB_STATUSES)[number];

// ── Activity-log event types ────────────────────────────────────────────────
export const ACTIVITY_EVENTS = [
  "article_created",
  "article_published",
  "article_unpublished",
  "article_archived",
  "status_changed",
  "human_edit",
  "engine_write_accepted",
  "engine_write_skipped",
  "conflict_logged",
  "translation_queued",
  "translation_completed",
  "translation_failed",
  "engine_auth_failed",
  "engine_tenant_denied",
  "engine_action_denied",
  "media_uploaded",
  "membership_changed",
  "integration_error",
  "pin_expired",
] as const;
export type ActivityEvent = (typeof ACTIVITY_EVENTS)[number];

// ── Collections gated by a feature flag ─────────────────────────────────────
// Maps a feature key to the collection slugs it controls. Reference map: the
// admin gate lives in src/access/features.ts and each gated collection applies
// its key in its own file (featureGatedAccess/withFeature); the public API and
// engine intake check featureEnabled in their route handlers. Keep this map in
// sync when adding or re-keying a gated collection.
export const FEATURE_COLLECTIONS: Record<FeatureKey, string[]> = {
  articles: ["articles", "subsections"],
  newsletters: ["newsletters"],
  podcasts: ["podcasts", "podcastSeries"],
  marketData: ["marketSnapshots", "fxRates", "trendingBlocks"],
  sponsorSlots: ["sponsorSlots"],
  wireDrops: ["wireDrops"],
  corrections: ["corrections"],
  translations: ["translationJobs"],
  dashboards: ["fundingRows", "aiLeaderboardRows"],
  citiesMap: ["cities"],
  video: ["videoMedia"],
  exhibition: ["booths"],
};
