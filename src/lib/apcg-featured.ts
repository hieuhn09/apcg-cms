/**
 * Pure helpers for the "APCG partner" tick (collection `apcgFeatured`, 16-12-26):
 *   - the hub write body (`POST /api/hub/articles/{id}/apcg-partner`),
 *   - the feed token check and item shape (`GET /api/apcg/featured`).
 *
 * No database, no Payload import: unit-tested in apcg-featured.test.ts.
 */

import { bearerToken, constantTimeEqual } from "@/lib/crypto";

/** Longest partner name the hub may store (one line under a card headline). */
export const APCG_PARTNER_NAME_MAX = 120;
/** Feed page size: default and cap. The partners page shows 8, then 8 more per click. */
export const APCG_FEED_DEFAULT_LIMIT = 48;
export const APCG_FEED_MAX_LIMIT = 100;

const BODY_KEYS = new Set(["tenant", "featured", "partnerName", "actor"]);
const ACTOR_KEYS = new Set(["email", "role", "id"]);

export interface ApcgPartnerBody {
  tenant: string;
  featured: boolean;
  /** null = no name (the card shows headline + title only). */
  partnerName: string | null;
  actor: { email: string; role: string; id?: number | string };
}

export type ApcgParseResult = { ok: true; body: ApcgPartnerBody } | { ok: false; reason: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/**
 * One line of plain text: control and bidi-override characters dropped, runs of
 * whitespace collapsed, trimmed. "" ⇒ null. Too long ⇒ `too_long`.
 */
export function normalizePartnerName(v: unknown): { ok: true; value: string | null } | { ok: false; reason: string } {
  if (v === null || v === undefined) return { ok: true, value: null };
  if (typeof v !== "string") return { ok: false, reason: "partnerName must be a string or null" };
  const clean = v
    // C0/C1 controls, and bidi embedding / override / isolate marks.
    .replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (clean === "") return { ok: true, value: null };
  if (clean.length > APCG_PARTNER_NAME_MAX) {
    return { ok: false, reason: `partnerName must be at most ${APCG_PARTNER_NAME_MAX} characters` };
  }
  return { ok: true, value: clean };
}

/** `{ tenant, featured, partnerName?, actor }` — no other keys, same strictness as the status route. */
export function parseApcgPartnerBody(raw: unknown): ApcgParseResult {
  if (!isPlainObject(raw)) return { ok: false, reason: "body must be a JSON object" };
  const unknownKeys = Object.keys(raw).filter((k) => !BODY_KEYS.has(k));
  if (unknownKeys.length) return { ok: false, reason: `unknown field(s): ${unknownKeys.join(", ")}` };

  // tenant is required BEFORE any narrowing: an empty scope must never mean "all".
  if (!nonEmpty(raw.tenant)) return { ok: false, reason: "tenant is required" };
  if (typeof raw.featured !== "boolean") return { ok: false, reason: "featured must be true or false" };

  const name = normalizePartnerName(raw.partnerName);
  if (!name.ok) return { ok: false, reason: name.reason };

  const actor = raw.actor;
  if (!isPlainObject(actor)) return { ok: false, reason: "actor is required" };
  const unknownActorKeys = Object.keys(actor).filter((k) => !ACTOR_KEYS.has(k));
  if (unknownActorKeys.length) return { ok: false, reason: `unknown actor field(s): ${unknownActorKeys.join(", ")}` };
  if (!nonEmpty(actor.email) || !nonEmpty(actor.role)) {
    return { ok: false, reason: "actor.email and actor.role are required" };
  }
  if (actor.id !== undefined && typeof actor.id !== "string" && typeof actor.id !== "number") {
    return { ok: false, reason: "actor.id must be a string or number" };
  }

  return {
    ok: true,
    body: {
      tenant: raw.tenant.trim(),
      featured: raw.featured,
      // Unticking clears the name too: a row that no longer exists has no name.
      partnerName: raw.featured ? name.value : null,
      actor: {
        email: actor.email.trim(),
        role: actor.role.trim(),
        ...(actor.id !== undefined ? { id: actor.id as number | string } : {}),
      },
    },
  };
}

/**
 * Feed auth. `expected` is `process.env.APCG_FEATURED_TOKEN`, read by the caller
 * per request. Unset/blank ⇒ "unconfigured" (the route answers 503, fail CLOSED).
 */
export function checkFeedToken(
  authorization: string | null,
  expected: string | undefined,
): "ok" | "unauthorized" | "unconfigured" {
  const want = expected?.trim();
  if (!want) return "unconfigured";
  const got = bearerToken(authorization);
  if (!got) return "unauthorized";
  return constantTimeEqual(got, want) ? "ok" : "unauthorized";
}

export function feedLimit(param: string | null): number {
  const n = Number(param ?? "");
  if (!Number.isFinite(n) || n < 1) return APCG_FEED_DEFAULT_LIMIT;
  return Math.min(APCG_FEED_MAX_LIMIT, Math.floor(n));
}

/** Media URLs are absolute on R2, relative (`/api/media/file/…`) without it. */
export function absoluteUrl(url: unknown, origin: string): string | null {
  if (typeof url !== "string" || url.trim() === "") return null;
  try {
    const u = new URL(url.trim(), origin);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

type Doc = Record<string, unknown>;
const obj = (v: unknown): Doc | null => (isPlainObject(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export interface ApcgFeedImage {
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
}

export interface ApcgFeedItem {
  id: number | string;
  title: string;
  slug: string;
  publishedAt: string | null;
  pillarSlug: string | null;
  tenant: { slug: string; name: string | null; domain: string | null };
  partnerName: string | null;
  image: ApcgFeedImage | null;
}

/** Card-size rendition when there is one (800w), else the original. */
export function feedImage(media: unknown, origin: string): ApcgFeedImage | null {
  const m = obj(media);
  if (!m) return null;
  const card = obj(obj(m.sizes)?.card);
  const cardUrl = absoluteUrl(card?.url, origin);
  const url = cardUrl ?? absoluteUrl(m.url, origin);
  if (!url) return null;
  return {
    url,
    alt: str(m.alt),
    width: num(cardUrl ? card?.width : m.width),
    height: num(cardUrl ? card?.height : m.height),
  };
}

/**
 * One feed item from a populated article (depth 1: `pillar`, `heroImage`, `tenant`).
 * Anything a card cannot render without (title, slug, tenant slug) missing ⇒ null.
 */
export function toFeedItem(article: unknown, partnerName: string | null, origin: string): ApcgFeedItem | null {
  const a = obj(article);
  if (!a) return null;
  const title = str(a.title);
  const slug = str(a.slug);
  const tenant = obj(a.tenant);
  const tenantSlug = str(tenant?.slug);
  if (a.id == null || !title || !slug || !tenantSlug) return null;
  return {
    id: a.id as number | string,
    title,
    slug,
    publishedAt: str(a.publishedAt),
    pillarSlug: str(obj(a.pillar)?.slug),
    tenant: { slug: tenantSlug, name: str(tenant?.name), domain: str(tenant?.domain) },
    partnerName,
    image: feedImage(a.heroImage, origin),
  };
}
