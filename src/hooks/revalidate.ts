/**
 * Tenant-aware revalidation. When editorial content changes, the owning tenant's
 * frontend must refresh its cache. Unlike brief-asia (which used a single global
 * env var), the Central CMS resolves the CHANGED DOC'S tenant and POSTs a SIGNED
 * webhook to THAT tenant's `frontendUrl` + `/api/revalidate`.
 *
 * The webhook body is HMAC-signed with CENTRAL_SIGNING_SECRET so a frontend can
 * trust it. Each frontend exposes a tiny verified route that calls
 * `revalidateTag(...)` on the per-tenant-namespaced tags.
 *
 * Out-of-request callers (seed, import scripts) set `context.disableRevalidate`
 * so bulk writes don't hammer frontends; one explicit warm runs at the end.
 */

import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  Payload,
} from "payload";
import { signPayload } from "@/lib/crypto";
import { findTenantById, type TenantDoc } from "@/lib/tenant";
import { toId } from "@/access/helpers";

/**
 * Upper bound on how long an editorial write may wait for a reader's
 * revalidate webhook. The webhook is best-effort — the reader's own
 * `revalidate` window is the fallback — so failing fast is strictly better
 * than blocking a save on an unresponsive frontend.
 */
const REVALIDATE_TIMEOUT_MS = 5_000;

function revalidationDisabled(context: unknown): boolean {
  return Boolean(
    (context as { disableRevalidate?: unknown } | undefined)?.disableRevalidate,
  );
}

/** Per-tenant cache tag, e.g. `brief-asia:articles:all`. Frontends bust these. */
export function tenantTag(tenantSlug: string, tag: string): string {
  return `${tenantSlug}:${tag}`;
}

/** Exported 10-11-26 for the guarded Media focal hook (`src/hooks/media-focal-revalidate.ts`); unchanged. */
export async function postRevalidate(
  payload: Payload,
  tenant: TenantDoc | null,
  body: Record<string, unknown>,
): Promise<void> {
  if (!tenant?.frontendUrl) {
    // Previously a silent `return`. A tenant with no `frontendUrl` never gets
    // its reader cache busted, and nothing anywhere said so — the editorial
    // write looked completely healthy. Log it so the misconfiguration is
    // visible instead of being inferred from stale reader pages weeks later.
    payload.logger.warn(
      `[revalidate] tenant ${tenant?.slug ?? "(unresolved)"} has no frontendUrl — skipping webhook`,
    );
    return;
  }
  if (!process.env.CENTRAL_SIGNING_SECRET) {
    payload.logger.warn("[revalidate] CENTRAL_SIGNING_SECRET unset — skipping webhook");
    return;
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  // The token is self-contained: the frontend verifies it and reads `tags` from
  // the claims (no need to trust the outer body). Frontend's REVALIDATE_SECRET
  // must equal Central's CENTRAL_SIGNING_SECRET.
  const token = signPayload({ ...body, tenant: tenant.slug, exp: nowSeconds + 120 });
  const url = `${tenant.frontendUrl.replace(/\/$/, "")}/api/revalidate`;
  try {
    // The response used to be discarded entirely, so a 401 (Central's
    // CENTRAL_SIGNING_SECRET and the reader's REVALIDATE_SECRET out of sync) or
    // a 503 (reader's REVALIDATE_SECRET unset) was logged as a success. Only a
    // thrown network error was ever visible. Bind it and check `res.ok`.
    //
    // The timeout bounds an unresponsive reader: `fetch` has no default
    // timeout, so an editorial save could otherwise hang on a hung frontend.
    // An abort surfaces through the `catch` below like any other failure.
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
    });
    if (!res.ok) {
      // Read a short slice of the body for diagnosis; never let that read
      // itself throw and turn an observability improvement into a failure.
      const detail = await res.text().catch(() => "");
      payload.logger.warn(
        `[revalidate] webhook to ${url} rejected: HTTP ${res.status} ${res.statusText}` +
          `${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
      );
      return;
    }
    payload.logger.info(`[revalidate] → ${url} (${JSON.stringify(body)})`);
  } catch (err) {
    // Frontend down / unreachable / timed out. The frontend's per-query
    // `revalidate` window is the fallback. Never let this break the editorial
    // write — this catch is the guarantee, keep it total.
    const message = (err as Error).message;
    const timedOut = (err as Error).name === "TimeoutError";
    payload.logger.warn(
      `[revalidate] webhook to ${url} ${timedOut ? `timed out after ${REVALIDATE_TIMEOUT_MS}ms` : "failed"}: ${message}`,
    );
  }
}

/**
 * The same signed webhook the `afterChange` hook sends, for a caller that wrote with
 * `context.disableRevalidate` inside a transaction and must notify only AFTER commit
 * (engine hero replace). Best-effort: never throws.
 */
export async function revalidateAfterCommit(
  payload: Payload,
  tenantId: number | string,
  body: Record<string, unknown>,
): Promise<void> {
  try {
    const tenant = await findTenantById(payload, tenantId);
    await postRevalidate(payload, tenant, body);
  } catch (err) {
    payload.logger.warn(`[revalidate] after-commit webhook skipped: ${(err as Error).message}`);
  }
}

/**
 * Build afterChange/afterDelete hooks for a collection. `tags` are the logical
 * cache tags (without tenant prefix) the frontend uses for this collection.
 */
export function revalidateHooks(tags: readonly string[]): {
  afterChange: CollectionAfterChangeHook;
  afterDelete: CollectionAfterDeleteHook;
} {
  const afterChange: CollectionAfterChangeHook = async ({ doc, req: { payload, context } }) => {
    if (revalidationDisabled(context)) return doc;
    const tenant = await findTenantById(payload, toId(doc.tenant) as number | string);
    await postRevalidate(payload, tenant, {
      tags,
      collection: doc.collection ?? undefined,
      slug: (doc as { slug?: string }).slug,
    });
    return doc;
  };

  const afterDelete: CollectionAfterDeleteHook = async ({ doc, req: { payload, context } }) => {
    if (revalidationDisabled(context)) return doc;
    const tenant = await findTenantById(payload, toId(doc?.tenant) as number | string);
    await postRevalidate(payload, tenant, {
      tags,
      slug: (doc as { slug?: string })?.slug,
      deleted: true,
    });
    return doc;
  };

  return { afterChange, afterDelete };
}

/** A workflow status as a claim, or undefined (absent claim) when not a string. */
function statusClaim(doc: unknown): string | undefined {
  const s = (doc as { workflowStatus?: unknown } | null | undefined)?.workflowStatus;
  return typeof s === "string" ? s : undefined;
}

/**
 * Articles variant of `revalidateHooks` (brief-asia-web plan article-isr-long-ttl_09-12-26,
 * owner decision D4a). Same body `{tags, collection, slug}` plus two OPTIONAL claims:
 * `workflowStatus` (from `doc`) and `previousWorkflowStatus` (from `previousDoc`). A reader
 * treats `previousWorkflowStatus === "published" && workflowStatus !== "published"` as a
 * takedown. Additive: readers that ignore unknown claims are unaffected. A draft save while
 * live leaves the main row frozen, so both claims are equal (no takedown); create has no
 * `previousDoc`, so the previous claim is absent. Delete keeps the generic `deleted` body.
 */
export function revalidateArticleHooks(tags: readonly string[]): {
  afterChange: CollectionAfterChangeHook;
  afterDelete: CollectionAfterDeleteHook;
} {
  const { afterDelete } = revalidateHooks(tags);
  const afterChange: CollectionAfterChangeHook = async ({
    doc,
    previousDoc,
    req: { payload, context },
  }) => {
    if (revalidationDisabled(context)) return doc;
    const tenant = await findTenantById(payload, toId(doc.tenant) as number | string);
    await postRevalidate(payload, tenant, {
      tags,
      collection: doc.collection ?? undefined,
      slug: (doc as { slug?: string }).slug,
      workflowStatus: statusClaim(doc),
      previousWorkflowStatus: statusClaim(previousDoc),
    });
    return doc;
  };
  return { afterChange, afterDelete };
}
