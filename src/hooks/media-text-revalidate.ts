/**
 * Media `afterChange` — refresh the reader after an `alt`, `caption` or `credit` edit (brief-asia-web
 * plan article-isr-long-ttl_09-12-26, review fix R3). Sibling of `media-focal-revalidate.ts`.
 *
 * Fires ONLY when ALL hold: `operation === "update"`, not `context.disableRevalidate`, and one of
 * `alt` / `caption` / `credit` differs from `previousDoc` (JSON compare: a string or a per-locale
 * object). Then ONE signed webhook `{tags: ["articles:all"]}` with NO slug to the media's tenant
 * reader (a no-slug media event fails closed there, so every article page of the tenant refreshes;
 * R4 accepted). No tenant allowlist. Bulk writers must pass `disableRevalidate` (engine intake's
 * body-image reuse does, E19). Best-effort: errors are caught and logged by NAME, never thrown.
 */

import type { CollectionAfterChangeHook, Payload } from "payload";
import { postRevalidate } from "@/hooks/revalidate";
import { findTenantById, type TenantDoc } from "@/lib/tenant";
import { toId } from "@/access/helpers";

export const MEDIA_TEXT_REVALIDATE_TAGS = ["articles:all"] as const;
const TEXT_FIELDS = ["alt", "caption", "credit"] as const;

/** Pure: did any reader-visible text field change? Missing and null compare equal. */
export function mediaTextChanged(doc: Record<string, unknown> | null | undefined, previousDoc: Record<string, unknown> | null | undefined): boolean {
  return TEXT_FIELDS.some((f) => JSON.stringify(doc?.[f] ?? null) !== JSON.stringify(previousDoc?.[f] ?? null));
}

export interface MediaTextRevalidateDeps {
  findTenant?: (payload: Payload, id: number | string) => Promise<TenantDoc | null>;
  post?: (payload: Payload, tenant: TenantDoc | null, body: Record<string, unknown>) => Promise<void>;
}

export function makeMediaTextRevalidate(deps?: MediaTextRevalidateDeps): CollectionAfterChangeHook {
  return async ({ doc, previousDoc, operation, req }) => {
    try {
      if (operation !== "update") return doc;
      if ((req?.context as { disableRevalidate?: unknown } | undefined)?.disableRevalidate) return doc;
      if (!mediaTextChanged(doc as Record<string, unknown>, previousDoc as Record<string, unknown>)) return doc;
      const tenantId = toId((doc as { tenant?: unknown }).tenant);
      if (tenantId == null) return doc;
      const tenant = await (deps?.findTenant ?? findTenantById)(req.payload, tenantId as number | string);
      await (deps?.post ?? postRevalidate)(req.payload, tenant, { tags: [...MEDIA_TEXT_REVALIDATE_TAGS] });
    } catch (err) {
      const name = (err as { name?: unknown } | null)?.name;
      req?.payload?.logger?.warn(`[revalidate] media text webhook skipped: name=${typeof name === "string" ? name : typeof err}`);
    }
    return doc;
  };
}

export const mediaTextRevalidate: CollectionAfterChangeHook = makeMediaTextRevalidate();
