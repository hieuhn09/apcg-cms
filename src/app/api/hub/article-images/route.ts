/**
 * GET /api/hub/article-images: READ-ONLY cross-tenant list of PUBLISHED articles that hold at
 * least `min` pictures, for the hub's Social › Reels tab (content-engine plan
 * process/features/social-engine/active/social-reels-export_PLAN_29-12-26.md).
 *
 *   Auth:   Authorization: Bearer <token of a ContentEngines doc with hubRead:true>
 *   Query:  tenants  as in GET /api/hub/articles (outside the grant ⇒ 403, absent ⇒ all)
 *           sort     quality (default) | time
 *           days     30 | 90 (absent ⇒ all time)
 *           min      1..50, default 4
 *           page     1-based; limit 1..48, default 24
 *                    A wrong value ⇒ 400 (blank = absent).
 *
 * `imageCount` / `sharpCount` / the order come from ONE statement (src/lib/hub-article-images.ts:
 * what counts as a picture, visibility, sorts), so `totalDocs` is the true total and paging has
 * no 500-row ceiling. Titles, slugs, pillars and thumbnail URLs are then read per tenant through
 * `scopedFind` (locale `en`). A row whose article Payload no longer returns (unpublished in
 * between) is dropped, never invented.
 *
 * The statement reads the `body` of every published article (no index can serve it), hence the
 * `ms=` log line: that is the number the plan's performance gate (D5, p50 ≤ 3 s) is read from.
 *
 * WRITES: none in this route, except ActivityLog rows for `engine_tenant_denied` /
 * `integration_error` (and what `authenticateHubEngine` writes). No rate limit
 * (`cms1-hub-route-has-no-rate-limit`).
 */

import { getPayload } from "payload";
import config from "@payload-config";
import { authenticateHubEngine, narrowHubTenants } from "@/lib/hub-auth";
import { scopedFind } from "@/lib/scoped";
import { rowsOrThrow } from "@/lib/public-tags";
import {
  buildHubArticleImagesQuery,
  HUB_IMAGES_ARTICLE_SELECT,
  HUB_IMAGES_MEDIA_SELECT,
  mapHubArticleImagesRows,
  parseHubArticleImagesParams,
  sanitizeHubArticleImagesItem,
  SHARP_SHORT_EDGE,
} from "@/lib/hub-article-images";
import { json } from "@/lib/http";
import { logActivity } from "@/lib/activity";

type RawDb = { drizzle: { execute: (q: unknown) => Promise<unknown> } };

export const maxDuration = 30;

const SCOPE = "hub/article-images";

export async function GET(request: Request): Promise<Response> {
  const payload = await getPayload({ config });

  const auth = await authenticateHubEngine({ payload, request });
  if (!auth.ok) return auth.response;

  const query = new URL(request.url).searchParams;
  const narrowed = narrowHubTenants(auth.tenants, query.get("tenants"));
  if (!narrowed.ok) {
    await logActivity({
      payload,
      eventType: "engine_tenant_denied",
      actorType: "engine",
      actorEngineId: auth.engine.id,
      detail: { scope: SCOPE, requested: narrowed.unknown },
    });
    return json(
      { ok: false, status: "forbidden", reason: "tenant not allowed for this engine", tenants: narrowed.unknown },
      403,
    );
  }
  const tenants = narrowed.tenants;

  const parsed = parseHubArticleImagesParams(query);
  if (!parsed.ok) return json({ ok: false, status: "bad_request", reason: parsed.reason }, 400);
  const { sort, days, minImages, page, limit } = parsed.params;

  const started = Date.now();
  try {
    const { totalDocs, rows } = mapHubArticleImagesRows(
      rowsOrThrow(
        await (payload.db as unknown as RawDb).drizzle.execute(
          buildHubArticleImagesQuery({ ...parsed.params, tenantIds: tenants.map((t) => t.id) }),
        ),
      ),
    );
    const sqlMs = Date.now() - started;

    // One articles + one media lookup per tenant on the page; ids are global primary keys.
    const slugByTenant = new Map(tenants.map((t) => [String(t.id), t.slug]));
    const articles = new Map<string, Record<string, unknown>>();
    const media = new Map<string, Record<string, unknown>>();
    await Promise.all(
      tenants.map(async (t) => {
        const own = rows.filter((r) => r.tenantId === String(t.id));
        if (own.length === 0) return;
        const [a, m] = await Promise.all([
          scopedFind({
            payload,
            collection: "articles",
            tenantId: t.id,
            // `workflowStatus`, never `_status` (scoped.ts).
            where: { and: [{ id: { in: own.map((r) => r.id) } }, { workflowStatus: { equals: "published" } }] },
            select: HUB_IMAGES_ARTICLE_SELECT,
            depth: 1, // `pillar` into a Pillars doc, reduced to {slug, title} by the sanitizer
            locale: "en",
            limit: own.length,
          }),
          scopedFind({
            payload,
            collection: "media",
            tenantId: t.id,
            where: { id: { in: own.map((r) => r.firstMediaId) } },
            select: HUB_IMAGES_MEDIA_SELECT,
            depth: 0,
            locale: "en",
            limit: own.length,
          }),
        ]);
        for (const d of a.docs as unknown as Record<string, unknown>[]) articles.set(String(d.id), d);
        for (const d of m.docs as unknown as Record<string, unknown>[]) media.set(String(d.id), d);
      }),
    );

    // `rows` keeps the SQL order; the lookups above do not.
    const items = rows.flatMap((r) => {
      const doc = articles.get(String(r.id));
      const slug = slugByTenant.get(r.tenantId);
      return doc && slug ? [sanitizeHubArticleImagesItem(r, doc, media.get(String(r.firstMediaId)), slug)] : [];
    });

    payload.logger.info(
      `[${SCOPE}] ms=${Date.now() - started} sql=${sqlMs} tenants=${tenants.length} sort=${sort} days=${days ?? "all"} min=${minImages} page=${page} total=${totalDocs} rows=${rows.length} items=${items.length}`,
    );
    return json(
      {
        ok: true,
        minImages,
        sharpShortEdge: SHARP_SHORT_EDGE,
        sort,
        days,
        page,
        limit,
        totalDocs,
        totalPages: Math.ceil(totalDocs / limit),
        tenants: tenants.map((t) => t.slug),
        items,
      },
      200,
    );
  } catch (err) {
    payload.logger.error(`[${SCOPE}] read failed after ms=${Date.now() - started}: ${(err as Error).message}`);
    await logActivity({
      payload,
      eventType: "integration_error",
      actorType: "engine",
      actorEngineId: auth.engine.id,
      detail: { scope: SCOPE, message: (err as Error).message },
    });
    return json({ ok: false, status: "internal_error" }, 500);
  }
}
