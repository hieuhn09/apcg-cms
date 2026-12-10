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

/** Whole-call budget for one webhook incl. the retry (review fix R2, E17). */
const REVALIDATE_TOTAL_BUDGET_MS = 8_000;
const REVALIDATE_RETRY_BACKOFF_MS = 400;
/** A retry with less time than this left is not worth a request. */
const REVALIDATE_MIN_RETRY_MS = 1_000;

/** Clock/sleep seam for unit tests (`AbortSignal.timeout` is not driven by mock timers). */
export interface PostRevalidateDeps {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

type Attempt =
  | { kind: "ok" }
  | { kind: "rejected"; status: number; statusText: string; detail: string }
  | { kind: "error"; message: string; timedOut: boolean };

async function attemptWebhook(url: string, token: string, timeoutMs: number): Promise<Attempt> {
  try {
    // The timeout bounds an unresponsive reader: `fetch` has no default timeout.
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return { kind: "ok" };
    // Read a short slice of the body for diagnosis; never let that read throw.
    const detail = await res.text().catch(() => "");
    return { kind: "rejected", status: res.status, statusText: res.statusText, detail };
  } catch (err) {
    return {
      kind: "error",
      message: (err as Error)?.message ?? String(err),
      timedOut: (err as Error)?.name === "TimeoutError",
    };
  }
}

/** Retry only what a second try can fix: thrown network error, timeout, or HTTP >= 500 (incl. 503). Never 4xx. */
function retryable(a: Attempt): boolean {
  return a.kind === "error" || (a.kind === "rejected" && a.status >= 500);
}

function describeAttempt(a: Attempt, timeoutMs: number): string {
  if (a.kind === "rejected") {
    return `HTTP ${a.status} ${a.statusText}${a.detail ? ` — ${a.detail.slice(0, 200)}` : ""}`;
  }
  if (a.kind === "error") return a.timedOut ? `timed out after ${timeoutMs}ms: ${a.message}` : a.message;
  return "ok";
}

/**
 * Exported 10-11-26 for the guarded Media focal hook (`src/hooks/media-focal-revalidate.ts`).
 *
 * Review fix R2 (10-12-26): bounded retry. At most 2 attempts; attempt 2 runs only after a thrown
 * network error, a `TimeoutError`, or HTTP >= 500 (incl. 503), after a 400 ms backoff, and only if
 * at least 1 s of the 8 s whole-call budget is left (attempt 2 timeout =
 * `min(5000, 8000 - elapsed - 400)`). A 4xx is a config problem (secret mismatch, bad body) and is
 * never retried. This runs inside the editorial save and inside engine intake, so a down reader
 * adds up to 8 s there (was 5 s). Still best-effort: never throws.
 *
 * Log lines: first-try outcomes keep the original single-attempt lines (`→ url`, `rejected`,
 * `failed` / `timed out`); a recovery logs `ok on retry (attempt 2)`; a failed retry logs
 * `FAILED after 2 attempts: <reason>` (grep for it in Central runtime logs).
 */
export async function postRevalidate(
  payload: Payload,
  tenant: TenantDoc | null,
  body: Record<string, unknown>,
  deps: PostRevalidateDeps = {},
): Promise<void> {
  if (!tenant?.frontendUrl) {
    // A tenant with no `frontendUrl` never gets its reader cache busted; log it so the
    // misconfiguration is visible instead of inferred from stale reader pages weeks later.
    payload.logger.warn(
      `[revalidate] tenant ${tenant?.slug ?? "(unresolved)"} has no frontendUrl — skipping webhook`,
    );
    return;
  }
  if (!process.env.CENTRAL_SIGNING_SECRET) {
    payload.logger.warn("[revalidate] CENTRAL_SIGNING_SECRET unset — skipping webhook");
    return;
  }
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const url = `${tenant.frontendUrl.replace(/\/$/, "")}/api/revalidate`;
  try {
    const started = now();
    const nowSeconds = Math.floor(started / 1000);
    // Self-contained token: the frontend verifies it and reads `tags` from the claims. Frontend's
    // REVALIDATE_SECRET must equal Central's CENTRAL_SIGNING_SECRET. exp 120 s covers the retry.
    const token = signPayload({ ...body, tenant: tenant.slug, exp: nowSeconds + 120 });

    const first = await attemptWebhook(url, token, REVALIDATE_TIMEOUT_MS);
    if (first.kind === "ok") {
      payload.logger.info(`[revalidate] → ${url} (${JSON.stringify(body)})`);
      return;
    }
    const remaining = REVALIDATE_TOTAL_BUDGET_MS - (now() - started) - REVALIDATE_RETRY_BACKOFF_MS;
    if (!retryable(first) || remaining < REVALIDATE_MIN_RETRY_MS) {
      // Original single-attempt lines (a 401 = secrets out of sync; a 503 = reader secret unset).
      payload.logger.warn(
        first.kind === "rejected"
          ? `[revalidate] webhook to ${url} rejected: ${describeAttempt(first, REVALIDATE_TIMEOUT_MS)}`
          : `[revalidate] webhook to ${url} ${first.timedOut ? describeAttempt(first, REVALIDATE_TIMEOUT_MS) : `failed: ${first.message}`}`,
      );
      return;
    }
    await sleep(REVALIDATE_RETRY_BACKOFF_MS);
    const timeout2 = Math.min(REVALIDATE_TIMEOUT_MS, remaining);
    const second = await attemptWebhook(url, token, timeout2);
    if (second.kind === "ok") {
      payload.logger.info(`[revalidate] webhook to ${url} ok on retry (attempt 2) (${JSON.stringify(body)})`);
      return;
    }
    payload.logger.warn(
      `[revalidate] webhook to ${url} FAILED after 2 attempts: ${describeAttempt(second, timeout2)}` +
        ` (attempt 1: ${describeAttempt(first, REVALIDATE_TIMEOUT_MS)})`,
    );
  } catch (err) {
    // Never let the webhook break the editorial write — this catch is the guarantee, keep it total.
    payload.logger.warn(`[revalidate] webhook to ${url} failed: ${(err as Error)?.message ?? String(err)}`);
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
 * Review fix R1: the slug before a SAME-SAVE rename, else undefined (absent claim, body shape
 * unchanged). Payload's `previousDoc` is the LATEST VERSION (draft or published) read for the
 * saved locale with no fallback, so the pair is the saved locale's (a non-default-locale rename
 * does not rename the English URL; D6). Known gap (E16): a rename saved as draft while live sends
 * the claim at draft time; the later publish compares against that draft (equal slugs) and sends
 * none, so the old URL can stay cached until TTL. Runbook: docs/11-operations.md.
 */
function previousSlugClaim(doc: unknown, previousDoc: unknown): string | undefined {
  const prev = (previousDoc as { slug?: unknown } | null | undefined)?.slug;
  const cur = (doc as { slug?: unknown } | null | undefined)?.slug;
  return typeof prev === "string" && prev !== "" && prev !== cur ? prev : undefined;
}

/**
 * Articles variant of `revalidateHooks` (brief-asia-web plan article-isr-long-ttl_09-12-26,
 * owner decision D4a). Same body `{tags, collection, slug}` plus two OPTIONAL claims:
 * `workflowStatus` (from `doc`) and `previousWorkflowStatus` (from `previousDoc`). A reader
 * treats `previousWorkflowStatus === "published" && workflowStatus !== "published"` as a
 * takedown. Additive: readers that ignore unknown claims are unaffected. A draft save while
 * live leaves the main row frozen, so both claims are equal (no takedown); create has no
 * `previousDoc`, so the previous claim is absent. Delete keeps the generic `deleted` body.
 *
 * R6 (accepted): `previousDoc` is the latest stored VERSION, not the last published row. A hide done
 * after a non-published draft version exists may send equal statuses (no takedown, so no
 * `related:all` bust); the article's own page is still busted by its slug tag.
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
      previousSlug: previousSlugClaim(doc, previousDoc),
    });
    return doc;
  };
  return { afterChange, afterDelete };
}

/** Deep-ish equality ignoring Payload's timestamps (R3 / E21). */
function stripTimestamps(d: unknown): string {
  if (!d || typeof d !== "object") return JSON.stringify(d ?? null);
  const { updatedAt: _u, createdAt: _c, ...rest } = d as Record<string, unknown>;
  return JSON.stringify(rest);
}

/**
 * Review fix R3: Authors and Tags (tenant-scoped). Same body as `revalidateHooks` but `afterChange`
 * fires ONLY on `operation === "update"` when the doc differs from `previousDoc` outside
 * `updatedAt` / `createdAt`. Engine intake find-or-CREATES tags and authors per article, so a create
 * must not flush every article page. `afterDelete` fires. `disableRevalidate` honoured. Not used for
 * Countries: global (no `tenant`), the tenant lookup would only warn (E18); Countries stay on TTL.
 */
export function revalidateTaxonomyHooks(tags: readonly string[]): {
  afterChange: CollectionAfterChangeHook;
  afterDelete: CollectionAfterDeleteHook;
} {
  const base = revalidateHooks(tags);
  const afterChange: CollectionAfterChangeHook = async (args) => {
    if (args.operation !== "update") return args.doc;
    if (revalidationDisabled(args.req?.context)) return args.doc;
    if (stripTimestamps(args.doc) === stripTimestamps(args.previousDoc)) return args.doc;
    return base.afterChange(args);
  };
  return { afterChange, afterDelete: base.afterDelete };
}
