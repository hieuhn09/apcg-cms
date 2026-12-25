/**
 * Hub LIVE edit — pure helpers (APCGHub P5.4, "Sửa bài đã đăng"; content-engine plan
 * process/features/apcg-hub/active/apcg-hub-p5-4-edit-published_PLAN_30-09-26.md, D2–D4,
 * D11, D12). No I/O, no Payload, no `@payload-config`: imported ONE WAY by
 * `hub-author-live-core.ts`, `hub-article-edit-select.ts` and (wide live edit, the media
 * gate) `hub-author-handlers.ts` (this file imports none of them).
 *
 *   liveEditTenants   — the CMS switch `HUB_LIVE_EDIT_TENANTS` (D11), read on EVERY call
 *   liveWideTenants   — the WIDE switch `HUB_LIVE_EDIT_WIDE_TENANTS`, read on EVERY call
 *   liveBodyMediaNewTenants — `HUB_LIVE_BODY_MEDIA_NEW_TENANTS` (published-body-images P3): a WIDE
 *                       tenant listed here may put a NEW media of the tenant into a live body (D5)
 *   liveMediaMetaTenants — `HUB_LIVE_MEDIA_META_TENANTS` (published-body-images P2): the switch of
 *                       `PATCH /api/hub/articles/{id}/live/media/{mediaId}` (alt / caption / credit
 *                       of the live article's hero or of a body image)
 *   liveGateReason    — the live gate on (main, latest) (D2; `wide` opens engine / CMS-hand articles)
 *   parseLiveBody     — the nested `/live` body → the flat PATCH parser (D3 / D4; slug only)
 *   liveLockedReason  — the media / flags locks, AFTER the tenant is known (wide ⇒ none)
 *   livePostWriteCheck — the post-write assertion inside the lock (D12)
 *
 * Wide scope (content-engine plan process/features/apcg-hub/active/hub-live-edit-widen_PLAN_10-11-26.md):
 * a tenant in BOTH `HUB_LIVE_EDIT_TENANTS` and `HUB_LIVE_EDIT_WIDE_TENANTS` may live-edit published
 * `engine` and CMS-hand-made `manual` articles, and may change the hero, the lead caption and the
 * four flags of `HUB_LIVE_WIDE_FLAGS`. `slug` stays locked everywhere; `import` stays refused.
 */

import { HUB_DRAFT_FIELD_KEYS, parseUpdateBody, type HubDraftFieldKey, type HubParseResult } from "@/lib/hub-author-input";
import { lexicalTreesEqual } from "@/lib/hub-author-convert-core";

type Doc = Record<string, unknown>;

/**
 * D4 (widened 10-11-26): the 19 keys a live body may carry = HUB_DRAFT_FIELD_KEYS minus slug, in
 * the SAME order (pinned against DERIVED_LIVE_FIELD_KEYS by test:hub-live).
 * `heroImageId` / `leadImageCaption` parse here but are locked (media_locked) unless the
 * tenant is wide — see `liveLockedReason`. `heroFocal` (10-11-26) is NOT locked on any
 * tenant: it changes only the hero MEDIA doc's focal point, never the image itself, and is
 * applied to the hero as it is AFTER the save (so a wide save that also changes
 * `heroImageId` sets the focal of the NEW hero).
 */
export const HUB_LIVE_FIELD_KEYS = [
  "title",
  "dek",
  "bodyMarkdown",
  "takeaways",
  "readMin",
  "pillarSlug",
  "subSectionSlug",
  "secondary",
  "tagSlugs",
  "countrySlugs",
  "citySlugs",
  "authorId",
  "coAuthorIds",
  "flags",
  "sponsor",
  "heroImageId",
  "leadImageCaption",
  "heroFocal",
  "pinnedUntil",
] as const satisfies readonly HubDraftFieldKey[];
export type HubLiveFieldKey = (typeof HUB_LIVE_FIELD_KEYS)[number];

/** D4: draft keys that exist but are ALWAYS locked on a live article (422 not_live_editable slug_locked). */
export const HUB_LIVE_LOCKED_FIELD_KEYS = ["slug"] as const satisfies readonly HubDraftFieldKey[];
/** Media keys a live edit may change ONLY on a wide tenant (else 422 media_locked). */
export const HUB_LIVE_WIDE_FIELD_KEYS = ["heroImageId", "leadImageCaption"] as const satisfies readonly HubDraftFieldKey[];
/** D4 / O9 / O13: flags a live edit may change ONLY on a wide tenant (present at all elsewhere ⇒ 422 flags_locked). */
export const HUB_LIVE_WIDE_FLAGS = ["breaking", "aiAssisted", "sponsored", "affiliate"] as const;
/** D4: the flags a live edit may always change. */
export const HUB_LIVE_EDITABLE_FLAGS = ["deepDive", "longHaul", "pinnedToLatest", "exclusive"] as const;
/** T1: the outer keys of the nested `/live` body — exactly these, all required. */
export const HUB_LIVE_BODY_KEYS = ["tenant", "expectedVersion", "actor", "fields"] as const;

/** D12: the localized `articles` fields (`localized: true` in Articles.ts; pinned against the config by test:hub-live). */
export const LIVE_LOCALIZED_FIELDS = ["title", "slug", "dek", "body", "imageLabel", "leadImageCaption"] as const;

/** D12 (1): columns never compared between `pre` and `post` (the write itself moves them). */
export const LIVE_POST_WRITE_IGNORED = [
  "id",
  "createdAt",
  "updatedAt",
  "version",
  "translationStatus",
  "lastEditedBy",
  "views",
  "_status",
  "publishedAt",
] as const;

// ── D11: the CMS switch ──────────────────────────────────────────────────────

/**
 * `HUB_LIVE_EDIT_TENANTS` — CSV of CMS tenant slugs, default OFF. Read on every call (no
 * cache); split on ",", trim, drop empty items; matched EXACTLY (case-sensitive) by the
 * caller. `*`, other case, inner whitespace never match a slug.
 */
export function liveEditTenants(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.HUB_LIVE_EDIT_TENANTS;
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

export function isLiveEditTenant(slug: string, tenants: readonly string[]): boolean {
  return tenants.includes(slug);
}

/**
 * `HUB_LIVE_EDIT_WIDE_TENANTS` — CSV of CMS tenant slugs, default OFF, same parsing and exact
 * matching as `liveEditTenants`. Only meaningful for a tenant that is ALSO in
 * `HUB_LIVE_EDIT_TENANTS` (the callers check that switch first).
 */
export function liveWideTenants(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.HUB_LIVE_EDIT_WIDE_TENANTS;
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

export function isLiveWideTenant(slug: string, tenants: readonly string[]): boolean {
  return tenants.includes(slug);
}

/**
 * `HUB_LIVE_BODY_MEDIA_NEW_TENANTS` (content-engine program published-body-images, P3) — CSV of CMS
 * tenant slugs, default OFF, same parsing and exact matching as `liveEditTenants`, no `all`. Only
 * meaningful for a tenant that is ALSO wide (the live core checks `wide` first): such a tenant may
 * put a `cms-media:<id>` of ANY media of the tenant into a live body (D5 relaxed). Read on every call.
 */
export function liveBodyMediaNewTenants(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.HUB_LIVE_BODY_MEDIA_NEW_TENANTS;
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

export function isLiveBodyMediaNewTenant(slug: string, tenants: readonly string[]): boolean {
  return tenants.includes(slug);
}

/**
 * `HUB_LIVE_MEDIA_META_TENANTS` (content-engine program published-body-images, P2) — CSV of CMS
 * tenant slugs, default OFF, same parsing and exact matching as `liveEditTenants`, no `all`. The
 * switch of `PATCH /api/hub/articles/{id}/live/media/{mediaId}`; checked AFTER `HUB_LIVE_EDIT_TENANTS`
 * and before any article read. Read on every call.
 */
export function liveMediaMetaTenants(env: Record<string, string | undefined> = process.env): string[] {
  const raw = env.HUB_LIVE_MEDIA_META_TENANTS;
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

export function isLiveMediaMetaTenant(slug: string, tenants: readonly string[]): boolean {
  return tenants.includes(slug);
}

// ── D2: the live gate ────────────────────────────────────────────────────────

export type HubLiveGateReason = "origin" | "scheduled" | "status" | "draft_diverged" | "not_hub_authored";

/**
 * D2, on the FULL main row (no narrow select) and the LATEST version, after the id /
 * tenant checks (404) and before `expectedVersion` (409). First failure wins:
 * origin → scheduled (main OR latest; never `scheduledFor`, which the cron does not
 * clear) → status (main workflowStatus AND _status published) → draft_diverged (latest
 * `_status` published AND same `version` as main) → not_hub_authored (`isHubAuthored`
 * computed by the caller, and no `engineDraftId`). null = live-editable.
 *
 * `wide` (tenant in `HUB_LIVE_EDIT_WIDE_TENANTS`): origin ∈ {manual, engine} (import still
 * `origin`) and NO not_hub_authored step (`isHubAuthored` is ignored); every other step unchanged.
 */
export function liveGateReason(a: {
  main: Doc | null | undefined;
  latest: Doc | null | undefined;
  isHubAuthored: boolean;
  wide?: boolean;
}): HubLiveGateReason | null {
  const { main, latest } = a;
  const wide = a.wide === true;
  if (!main || !(main.origin === "manual" || (wide && main.origin === "engine"))) return "origin";
  if (main.workflowStatus === "scheduled" || latest?.workflowStatus === "scheduled") return "scheduled";
  if (main.workflowStatus !== "published" || main._status !== "published") return "status";
  if (!latest || latest._status !== "published" || latest.version !== main.version) return "draft_diverged";
  if (!wide && (!a.isHubAuthored || main.engineDraftId != null)) return "not_hub_authored";
  return null;
}

// ── D3 / D4: the nested body ─────────────────────────────────────────────────

const isPlainObject = (v: unknown): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);
const has = (o: Doc, k: string) => Object.prototype.hasOwnProperty.call(o, k);

const liveBadRequest = (reason: string, field: string): HubParseResult => ({
  ok: false,
  status: 400,
  body: { ok: false, status: "bad_request", reason, field },
});

export type HubLiveLockReason = "slug_locked" | "media_locked" | "flags_locked";

const notLiveEditable = (reason: HubLiveLockReason): HubParseResult => ({
  ok: false,
  status: 422,
  body: { ok: false, status: "not_live_editable", reason },
});

const ALLOWED_FIELD_KEYS: readonly string[] = [...HUB_LIVE_FIELD_KEYS, ...HUB_LIVE_LOCKED_FIELD_KEYS];

/**
 * `{tenant, expectedVersion, actor, fields}` → the PATCH parser on a FLAT copy. Fixed order:
 * (1) outer keys exactly the four (an extra key first, in insertion order, then a missing
 * one, in the order above) and `fields` a plain object ⇒ 400 `field:<key>`;
 * (2) every key of `fields` ∈ the 19 live keys ∪ `slug`, else 400
 * `field:fields.<key>` (`tenant`, `actor`, `expectedVersion`, `fields`, `__proto__`,
 * `constructor` included); (3) `slug` PRESENT ⇒ 422 not_live_editable slug_locked;
 * (4) a SPREAD copy `{...fields, tenant, expectedVersion, actor}` (never Object.assign: a
 * `__proto__` own key would hit the setter) → `parseUpdateBody` (its 400 / 422 as-is).
 * The media / flags locks are NOT here (the tenant is not known yet): `liveLockedReason`,
 * called by the route right after the tenant switches.
 */
export function parseLiveBody(raw: unknown): HubParseResult {
  if (!isPlainObject(raw)) return liveBadRequest("body must be a JSON object", "body");
  for (const k of Object.keys(raw)) {
    if (!(HUB_LIVE_BODY_KEYS as readonly string[]).includes(k)) return liveBadRequest(`unknown field: ${k.slice(0, 64)}`, k.slice(0, 64));
  }
  for (const k of HUB_LIVE_BODY_KEYS) {
    if (!has(raw, k)) return liveBadRequest(`${k} is required`, k);
  }
  const fields = raw.fields;
  if (!isPlainObject(fields)) return liveBadRequest("fields must be a JSON object", "fields");
  for (const k of Object.keys(fields)) {
    if (!ALLOWED_FIELD_KEYS.includes(k)) {
      const shown = k.slice(0, 64);
      return liveBadRequest(`unknown field: fields.${shown}`, `fields.${shown}`);
    }
  }
  if (has(fields, "slug")) return notLiveEditable("slug_locked");
  const flat: Doc = { ...fields, tenant: raw.tenant, expectedVersion: raw.expectedVersion, actor: raw.actor };
  return parseUpdateBody(flat);
}

/**
 * The media / flags locks of a NON-wide tenant, on the parsed fields (a key PRESENT is
 * locked, even with its stored value): media_locked (`heroImageId` / `leadImageCaption`)
 * first, then flags_locked (any of `HUB_LIVE_WIDE_FLAGS` in `flags`). Wide ⇒ always null.
 */
export function liveLockedReason(fields: Doc, wide: boolean): "media_locked" | "flags_locked" | null {
  if (wide) return null;
  if (HUB_LIVE_WIDE_FIELD_KEYS.some((k) => has(fields, k))) return "media_locked";
  const flags = fields.flags;
  if (isPlainObject(flags) && HUB_LIVE_WIDE_FLAGS.some((f) => has(flags, f))) return "flags_locked";
  return null;
}

/** Every key of a parsed live input (sanity: never one of the draft-only keys). */
export function isLiveFieldKey(k: string): k is HubLiveFieldKey {
  return (HUB_LIVE_FIELD_KEYS as readonly string[]).includes(k);
}

/** D4 helper for tests: HUB_DRAFT_FIELD_KEYS minus the locked ones, in order. */
export const DERIVED_LIVE_FIELD_KEYS: readonly string[] = HUB_DRAFT_FIELD_KEYS.filter(
  (k) => !(HUB_LIVE_LOCKED_FIELD_KEYS as readonly string[]).includes(k),
);

// ── D12: the post-write assertion ────────────────────────────────────────────

const isLexicalNode = (v: unknown): boolean => isPlainObject(v) && isPlainObject(v.root);

/** Canonical JSON (object keys sorted; jsonb does not keep insertion order). */
function canon(v: unknown): string {
  const walk = (x: unknown): unknown => {
    if (x instanceof Date) return x.toISOString();
    if (Array.isArray(x)) return x.map(walk);
    if (isPlainObject(x)) return Object.fromEntries(Object.keys(x).sort().map((k) => [k, walk(x[k])]));
    return x;
  };
  return JSON.stringify(walk(v) ?? null);
}

/** One value: both nullish ⇒ equal; both Lexical trees ⇒ `lexicalTreesEqual`; else canonical JSON (array order kept). */
export function liveValueEqual(a: unknown, b: unknown): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  if (isLexicalNode(a) && isLexicalNode(b)) return lexicalTreesEqual(a, b);
  return canon(a) === canon(b);
}

/**
 * D12 (1): the keys whose values differ between `pre` and `post` (both read with
 * `locale: "all"`, depth 0, in the transaction), over the UNION of their keys, minus
 * `LIVE_POST_WRITE_IGNORED` and minus `changedColumns` — except that a LOCALIZED changed
 * column is still compared on every locale other than `en` (the live write only touches
 * `en`). Localized values compare per locale. `[]` = no slipped write.
 */
export function liveDiffKeys(pre: Doc, post: Doc, changedColumns: readonly string[], localized: readonly string[] = LIVE_LOCALIZED_FIELDS): string[] {
  const out: string[] = [];
  const keys = new Set([...Object.keys(pre), ...Object.keys(post)]);
  for (const k of keys) {
    if ((LIVE_POST_WRITE_IGNORED as readonly string[]).includes(k)) continue;
    const isLocalized = localized.includes(k);
    const changed = changedColumns.includes(k);
    if (changed && !isLocalized) continue;
    if (isLocalized) {
      const a = isPlainObject(pre[k]) && !isLexicalNode(pre[k]) ? (pre[k] as Doc) : {};
      const b = isPlainObject(post[k]) && !isLexicalNode(post[k]) ? (post[k] as Doc) : {};
      const locales = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const l of locales) {
        if (changed && l === "en") continue;
        if (!liveValueEqual(a[l], b[l])) {
          out.push(`${k}.${l}`);
          break;
        }
      }
      continue;
    }
    if (!liveValueEqual(pre[k], post[k])) out.push(k);
  }
  return out;
}

/**
 * Keys NEVER overlaid by `liveBaseOverlay`: the ones the write itself recomputes (`id`, the
 * timestamps, `version`, `lastEditedBy`), the status sidecar, and `_status` (the live gate already
 * pins it to published on main and latest).
 */
export const LIVE_BASE_OVERLAY_SKIP = ["id", "createdAt", "updatedAt", "version", "translationStatus", "lastEditedBy", "_status"] as const;

/**
 * Snapshot-drift guard (16-11-26, the GCV article 9474 incident). A NON-draft `payload.update`
 * does not base the write on the main row: Payload merges the incoming `data` over the LATEST
 * VERSION snapshot (`getLatestCollectionVersion`) and writes the whole merge to the main row.
 * When the main row and that snapshot differ on a field the edit does not touch (a byline fixed
 * by a script / SQL without a new version, say), the live write silently reverts that field on
 * the main row to the stale snapshot value. D12 then (rightly) sees `author` move and rolls back
 * with 409, so the article could never be live-edited.
 *
 * This returns the extra `data` keys that pin every such field to the MAIN row's value (`pre`,
 * read with `locale: "all"`, depth 0), so the base no longer matters:
 *   - a key already in `data` (the edit's own columns) is never touched;
 *   - a plain field that differs ⇒ `data[k] = pre[k] ?? null`;
 *   - a LOCALIZED field that differs on `en` ⇒ `data[k] = pre[k].en ?? null` (the write is
 *     `locale: "en"`); a difference on another locale cannot be pinned this way and stays for the
 *     post-write check to catch (⇒ rollback + 409).
 * The overlay is NOT part of `changedColumns`: the post-write check still compares every one of
 * these columns, so an overlay that did not take effect is still caught.
 */
export function liveBaseOverlay(a: {
  pre: Doc;
  base: Doc | null | undefined;
  data: Doc;
  localized?: readonly string[];
}): { overlay: Doc; keys: string[] } {
  const { pre, base, data } = a;
  const localized = a.localized ?? LIVE_LOCALIZED_FIELDS;
  const overlay: Doc = {};
  if (!base) return { overlay, keys: [] };
  const keys = new Set([...Object.keys(pre), ...Object.keys(base)]);
  for (const k of keys) {
    if ((LIVE_BASE_OVERLAY_SKIP as readonly string[]).includes(k) || has(data, k)) continue;
    if (localized.includes(k)) {
      const p = isPlainObject(pre[k]) && !isLexicalNode(pre[k]) ? (pre[k] as Doc) : {};
      const b = isPlainObject(base[k]) && !isLexicalNode(base[k]) ? (base[k] as Doc) : {};
      if (!liveValueEqual(p.en, b.en)) overlay[k] = p.en ?? null;
      continue;
    }
    if (!liveValueEqual(pre[k], base[k])) overlay[k] = pre[k] ?? null;
  }
  return { overlay, keys: Object.keys(overlay) };
}

const instant = (v: unknown): number | null => {
  if (v == null) return null;
  const t = new Date(v as string).getTime();
  return Number.isNaN(t) ? null : t;
};

export type LivePostWriteResult = { ok: true } | { ok: false; leg: "fields" | "status" | "version"; detail: string[] };

/**
 * D12, inside the lock right after the write: (1) `liveDiffKeys(pre, post, changedColumns)`
 * empty; (2) `post` still published on both statuses, same `publishedAt`, latest `_status`
 * published; (3) version: no translations ⇒ `post.version === currentVersion + 1`;
 * translations active ⇒ `post.version >= currentVersion + 1` AND `=== latest.version`.
 * Any leg failing ⇒ the caller rolls back and answers 409 `draft_diverged`.
 */
export function livePostWriteCheck(a: {
  pre: Doc;
  post: Doc | null | undefined;
  latest: Doc | null | undefined;
  changedColumns: readonly string[];
  currentVersion: number;
  translationsActive: boolean;
  localized?: readonly string[];
}): LivePostWriteResult {
  const { pre, post, latest } = a;
  if (!post || !latest) return { ok: false, leg: "status", detail: ["missing"] };
  const diff = liveDiffKeys(pre, post, a.changedColumns, a.localized ?? LIVE_LOCALIZED_FIELDS);
  if (diff.length) return { ok: false, leg: "fields", detail: diff };
  const status: string[] = [];
  if (post.workflowStatus !== "published") status.push("workflowStatus");
  if (post._status !== "published") status.push("_status");
  if (instant(post.publishedAt) !== instant(pre.publishedAt)) status.push("publishedAt");
  if (latest._status !== "published") status.push("latest._status");
  if (status.length) return { ok: false, leg: "status", detail: status };
  const pv = typeof post.version === "number" ? post.version : -1;
  const want = a.currentVersion + 1;
  if (a.translationsActive ? !(pv >= want && pv === latest.version) : pv !== want) {
    return { ok: false, leg: "version", detail: [`post=${pv}`, `current=${a.currentVersion}`, `latest=${String(latest.version)}`] };
  }
  return { ok: true };
}
