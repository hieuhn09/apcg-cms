/**
 * Media `afterChange` — refresh the tenant's reader when a Media edit changes what an article
 * page shows. Readers render a populated Media doc: the hero crop (`focalX` / `focalY`) and the
 * body-image figcaption (`caption` + `credit`, `alt` on the <img>), e.g. wad-web
 * `src/components/article/article-body.tsx`. Before 14-12-26 this hook only fired on a focal
 * change of a `HUB_FOCAL_TENANTS` tenant (content-engine plan hub-hero-focal-point_PLAN_10-11-26.md,
 * P1.5), so a credit corrected in /admin stayed stale on the site. One rule now, every tenant
 * (content-engine plan process/features/pr-intake/active/pr-body-image-captions_PLAN_14-12-26.md).
 *
 * Fires ONLY when ALL hold:
 *   - `operation === "update"` (a new Media is not on any page yet);
 *   - not `context.disableRevalidate` (bulk scripts; engine intake, whose own article write
 *     right after already posts `articles:all`);
 *   - one of `focalX`, `focalY`, `caption`, `credit`, `alt` really changed vs `previousDoc`.
 * Then ONE signed webhook `{tags: ["articles:all"]}` to the media's tenant frontend (same signer
 * and 5 s timeout as every other revalidate; it fires before Payload commits the update, like the
 * Articles hook; the reader's own 60 s window covers the gap). The focal-tenant gate is gone: a
 * reader that ignores focal just re-renders the same page. Best-effort: every error is caught and
 * logged by NAME, the media save is never blocked.
 */

import type { CollectionAfterChangeHook, Payload } from "payload";
import { postRevalidate } from "@/hooks/revalidate";
import { findTenantById, type TenantDoc } from "@/lib/tenant";
import { toId } from "@/access/helpers";

/** The logical tags a Media change refreshes (the frontend prefixes the tenant). */
export const MEDIA_REVALIDATE_TAGS = ["articles:all"] as const;

/** Media fields a reader renders; a change to any of them refreshes the tenant's pages. */
export const MEDIA_REVALIDATE_FIELDS = ["focalX", "focalY", "caption", "credit", "alt"] as const;

/** Normalised for comparison: null/undefined/"" are the same "empty"; numbers compare as numbers. */
function norm(v: unknown): string {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v === "string") return `s:${v}`;
  if (typeof v === "number") return Number.isFinite(v) ? `n:${v}` : "";
  return `j:${JSON.stringify(v)}`; // a localised object (locale "all") compares by value
}

/** True when a field a reader renders differs between `doc` and `previousDoc`. Pure. */
export function mediaRenderedFieldsChanged(
  doc: Record<string, unknown> | null | undefined,
  previous: Record<string, unknown> | null | undefined,
): boolean {
  if (!doc || !previous) return false;
  return MEDIA_REVALIDATE_FIELDS.some((f) => norm(doc[f]) !== norm(previous[f]));
}

/** Injectable seams (unit checks only; the collection uses `mediaRevalidate`). */
export interface MediaRevalidateDeps {
  findTenant?: (payload: Payload, id: number | string) => Promise<TenantDoc | null>;
  post?: (payload: Payload, tenant: TenantDoc | null, body: Record<string, unknown>) => Promise<void>;
}

export function makeMediaRevalidate(deps?: MediaRevalidateDeps): CollectionAfterChangeHook {
  return async ({ doc, previousDoc, operation, req }) => {
    try {
      if (operation !== "update") return doc;
      if ((req?.context as { disableRevalidate?: unknown } | undefined)?.disableRevalidate) return doc;
      if (!mediaRenderedFieldsChanged(doc as Record<string, unknown>, previousDoc as Record<string, unknown>)) return doc;
      const tenantId = toId((doc as { tenant?: unknown }).tenant);
      if (tenantId == null) return doc;
      const tenant = await (deps?.findTenant ?? findTenantById)(req.payload, tenantId as number | string);
      if (!tenant) return doc;
      await (deps?.post ?? postRevalidate)(req.payload, tenant, { tags: [...MEDIA_REVALIDATE_TAGS] });
    } catch (err) {
      const name = (err as { name?: unknown } | null)?.name;
      req?.payload?.logger?.warn(`[revalidate] media webhook skipped: name=${typeof name === "string" ? name : typeof err}`);
    }
    return doc;
  };
}

export const mediaRevalidate: CollectionAfterChangeHook = makeMediaRevalidate();
