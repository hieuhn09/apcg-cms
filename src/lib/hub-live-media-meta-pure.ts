/**
 * hub-live-media-meta-pure — the PURE part of `PATCH /api/hub/articles/{id}/live/media/{mediaId}`
 * (hub live edit of the alt / caption / credit of an article's hero or of a body image;
 * content-engine program published-body-images P2, CMS plan
 * process/general-plans/active/hub-live-body-images-edit_PLAN_16-12-26.md). No I/O.
 *
 * Owned here: the body parser (400 structure, 422 `invalid`), value normalization, the diff,
 * the `expected` comparison and the frozen response bodies of the route. The handler lives in
 * `hub-live-media-meta-core.ts`.
 *
 * Request (exactly these keys; any other key ⇒ 400):
 *   `tenant` string, `actor` `{email, role, id?}` (the live route's actor rules, via
 *   `parsePublishBody`), `expected` `{alt, caption, credit}` (string | null each, the values the
 *   client last read), `fields` `{alt, caption, credit}` (string | null each), `confirmShared`
 *   optional boolean (default false).
 * Values: `alt` required, 1..300 after trim, no `]`, no CR/LF (`checkMediaAlt`); `caption` ≤ 500
 * (`checkMediaCaption`); `credit` ≤ 300 (`checkMediaCredit`); for caption / credit `null` or blank
 * means clear. 422 codes: `required` (alt null / blank), `too_long` (only the length fails),
 * `format` (CR/LF, `]` in alt, C0, lone surrogate, bidi).
 *
 * Comparison rule (diff AND `expected`): each value trimmed, `null` / non-string = "".
 */

import { json } from "@/lib/http";
import { checkStr, invalidBody, parsePublishBody, type HubActor } from "@/lib/hub-author-input";
import type { HubFieldCode, HubFieldErrors } from "@/lib/hub-author-limits";
import { checkMediaAlt, checkMediaCaption, checkMediaCredit, HUB_MEDIA_CAPTION_MAX, HUB_MEDIA_LIMITS } from "@/lib/hub-media-validate";

type Doc = Record<string, unknown>;

/** The top-level keys of the request body, in this order. */
export const HUB_LIVE_MEDIA_META_BODY_KEYS = ["tenant", "actor", "expected", "fields", "confirmShared"] as const;
/** Every key but `confirmShared` is required. */
export const HUB_LIVE_MEDIA_META_REQUIRED_KEYS = ["tenant", "actor", "expected", "fields"] as const;
/** The three media keys of `expected` and `fields`, in the order of `changed`. */
export const HUB_MEDIA_META_KEYS = ["alt", "caption", "credit"] as const;
export type HubMediaMetaKey = (typeof HUB_MEDIA_META_KEYS)[number];

/** A media's three values as the route reads / returns them (`null` = empty). */
export interface HubMediaMeta {
  alt: string | null;
  caption: string | null;
  credit: string | null;
}

/** The validated `fields`: `alt` trimmed and non-empty; caption / credit trimmed or `null` (clear). */
export interface HubMediaMetaFields {
  alt: string;
  caption: string | null;
  credit: string | null;
}

export interface HubLiveMediaInput {
  tenant: string;
  actor: HubActor;
  expected: HubMediaMeta;
  fields: HubMediaMetaFields;
  confirmShared: boolean;
}

export type HubLiveMediaParseResult =
  | { ok: true; value: HubLiveMediaInput }
  | { ok: false; status: 400 | 422; body: Record<string, unknown> };

const isPlainObject = (v: unknown): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);
const has = (o: Doc, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const cut = (k: string) => k.slice(0, 64);

/** The frozen 400 body (same shape as the live route's structure errors: `reason` + `field`). */
const badRequest = (reason: string, field: string): HubLiveMediaParseResult => ({
  ok: false,
  status: 400,
  body: { ok: false, status: "bad_request", reason, field },
});

/** `expected` / `fields`: an object with exactly alt, caption, credit, each a string or null. */
function checkMetaObject(raw: Doc, name: "expected" | "fields"): HubLiveMediaParseResult | null {
  const o = raw[name];
  if (!isPlainObject(o)) return badRequest(`${name} must be a JSON object`, name);
  for (const k of Object.keys(o)) {
    if (!(HUB_MEDIA_META_KEYS as readonly string[]).includes(k)) return badRequest(`unknown field: ${name}.${cut(k)}`, `${name}.${cut(k)}`);
  }
  for (const k of HUB_MEDIA_META_KEYS) {
    if (!has(o, k)) return badRequest(`${name}.${k} is required`, `${name}.${k}`);
    const v = o[k];
    if (v !== null && typeof v !== "string") return badRequest(`${name}.${k} must be a string or null`, `${name}.${k}`);
  }
  return null;
}

const hasLineBreak = (s: string) => s.includes("\n") || s.includes("\r");

/**
 * The 422 code of a value the `checkMedia*` helper refused: CR/LF (and `]` for alt) ⇒ `format`;
 * else `checkStr` decides: only the length ⇒ `too_long`, C0 / surrogate / bidi ⇒ `format`.
 */
function refusedCode(raw: string, max: number, altRules: boolean): HubFieldCode {
  if (hasLineBreak(raw) || (altRules && raw.includes("]"))) return "format";
  const r = checkStr(raw, { bidi: true, trim: true, max });
  if (!r.ok && r.code === "too_long") return "too_long";
  return "format";
}

/** Parse the request body (already JSON-parsed). First failure wins for 400; 422 collects every field. */
export function parseLiveMediaMetaBody(raw: unknown): HubLiveMediaParseResult {
  if (!isPlainObject(raw)) return badRequest("body must be a JSON object", "body");
  for (const k of Object.keys(raw)) {
    if (!(HUB_LIVE_MEDIA_META_BODY_KEYS as readonly string[]).includes(k)) return badRequest(`unknown field: ${cut(k)}`, cut(k));
  }
  for (const k of HUB_LIVE_MEDIA_META_REQUIRED_KEYS) {
    if (!has(raw, k)) return badRequest(`${k} is required`, k);
  }
  if (typeof raw.tenant !== "string" || raw.tenant.trim() === "") return badRequest("tenant must be a non-empty string", "tenant");
  const e = checkMetaObject(raw, "expected") ?? checkMetaObject(raw, "fields");
  if (e) return e;
  if (has(raw, "confirmShared") && typeof raw.confirmShared !== "boolean") return badRequest("confirmShared must be a boolean", "confirmShared");

  // actor: the live route's rules (unknown actor key ⇒ 400; field errors ⇒ 422 `actor.*`).
  const a = parsePublishBody({ tenant: raw.tenant, expectedVersion: 1, actor: raw.actor });
  if (!a.ok && a.status === 400) return a;
  const errors: HubFieldErrors = {};
  if (!a.ok) Object.assign(errors, (a.body.fields ?? {}) as HubFieldErrors);

  const f = raw.fields as Doc;
  const fields: HubMediaMetaFields = { alt: "", caption: null, credit: null };
  if (f.alt === null) errors.alt = "required";
  else {
    const r = checkMediaAlt(f.alt as string);
    if (r.ok) fields.alt = r.value;
    else errors.alt = r.code === "alt_required" ? "required" : refusedCode(f.alt as string, HUB_MEDIA_LIMITS.altMax, true);
  }
  if (typeof f.caption === "string") {
    const r = checkMediaCaption(f.caption);
    if (r.ok) fields.caption = r.value ?? null;
    else errors.caption = refusedCode(f.caption, HUB_MEDIA_CAPTION_MAX, false);
  }
  if (typeof f.credit === "string") {
    const r = checkMediaCredit(f.credit);
    if (r.ok) fields.credit = r.value ?? null;
    else errors.credit = refusedCode(f.credit, HUB_MEDIA_LIMITS.creditMax, false);
  }

  if (Object.keys(errors).length || !a.ok) return { ok: false, status: 422, body: invalidBody(errors) };
  const x = raw.expected as Doc;
  return {
    ok: true,
    value: {
      tenant: raw.tenant.trim(),
      actor: a.value.actor,
      expected: { alt: x.alt as string | null, caption: x.caption as string | null, credit: x.credit as string | null },
      fields,
      confirmShared: raw.confirmShared === true,
    },
  };
}

// ── Values ───────────────────────────────────────────────────────────────────

/** The comparison form: a string trimmed; `null`, `undefined` or any non-string ⇒ "". */
export function normalizeMetaValue(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** A stored media doc (locale `en`, depth 0) → its three values; a non-string ⇒ `null`. */
export function currentMediaMeta(doc: Doc | null | undefined): HubMediaMeta {
  const s = (v: unknown) => (typeof v === "string" ? v : null);
  return { alt: s(doc?.alt), caption: s(doc?.caption), credit: s(doc?.credit) };
}

/** The stored values vs `expected`: equal on every key after normalization (null = blank). */
export function mediaMetaMatches(current: HubMediaMeta, expected: HubMediaMeta): boolean {
  return HUB_MEDIA_META_KEYS.every((k) => normalizeMetaValue(current[k]) === normalizeMetaValue(expected[k]));
}

/** The keys whose normalized value differs, in the order alt, caption, credit (trim-only ⇒ no change). */
export function diffMediaMeta(current: HubMediaMeta, fields: HubMediaMetaFields): HubMediaMetaKey[] {
  return HUB_MEDIA_META_KEYS.filter((k) => normalizeMetaValue(current[k]) !== normalizeMetaValue(fields[k]));
}

/** The write data: ONLY the changed keys (`null` clears caption / credit). */
export function mediaMetaWriteData(fields: HubMediaMetaFields, changed: readonly HubMediaMetaKey[]): Partial<HubMediaMetaFields> {
  const out: Partial<HubMediaMetaFields> = {};
  for (const k of changed) (out as Doc)[k] = fields[k];
  return out;
}

/** The values the route returns after a write: alt as sent, caption / credit or `null`. */
export function fieldsAsMeta(fields: HubMediaMetaFields): HubMediaMeta {
  return { alt: fields.alt, caption: fields.caption, credit: fields.credit };
}

// ── Response bodies (frozen) ─────────────────────────────────────────────────

/** 403: the same body as the live route (D14). */
export const liveMediaAuthorKeyRefused = () => json({ ok: false, status: "forbidden", reason: "author key cannot live-edit" }, 403);
/** 403: the tenant is not in `HUB_LIVE_EDIT_TENANTS` (same body as the live route). */
export const liveMediaLiveDisabled = () => json({ ok: false, status: "feature_disabled", reason: "live edit disabled for tenant" }, 403);
/** 403: the tenant is not in `HUB_LIVE_MEDIA_META_TENANTS`. */
export const liveMediaMetaDisabled = () => json({ ok: false, status: "feature_disabled", reason: "live media edit disabled for tenant" }, 403);
/** 404: the media is missing or belongs to another tenant. */
export const liveMediaNotFound = () => json({ ok: false, status: "not_found", reason: "media not found for tenant" }, 404);
/** 422: the media id is neither the live article's hero nor an upload node of its body (frozen string). */
export const mediaNotInBody = () => json({ ok: false, status: "media_not_in_body" }, 422);
/** 409: the stored values differ from `expected` (or a post-write mismatch, rolled back). */
export const mediaConflict = (current: HubMediaMeta) => json({ ok: false, status: "media_conflict", current }, 409);
/** 409: other articles of the tenant use this media and `confirmShared` is not true. */
export const sharedMedia = (usage: number) => json({ ok: false, status: "shared_media", usage }, 409);

/** 200. `usage` only when something was written (`changed` non-empty). */
export function liveMediaOk(a: {
  id: number;
  tenant: string;
  mediaId: number;
  changed: readonly HubMediaMetaKey[];
  usage?: number;
  media: HubMediaMeta;
}): Response {
  const body: Doc = { ok: true, id: a.id, tenant: a.tenant, mediaId: a.mediaId, changed: [...a.changed] };
  if (a.changed.length > 0) body.usage = a.usage ?? 0;
  body.media = a.media;
  return json(body, 200);
}
