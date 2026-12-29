/**
 * GET /api/hub/article-images/{id}?tenant=<slug>: READ-ONLY pictures of ONE published article,
 * in reading order (hero first, a repeated picture once), for the hub's Social › Reels page.
 *
 *   Auth:   Authorization: Bearer <token of a ContentEngines doc with hubRead:true>
 *   Query:  tenant  REQUIRED, exactly one slug from the engine's grant.
 *
 * Same order of checks as GET /api/hub/articles/{id}: auth (401 / 403), tenant present (400),
 * tenant in the grant (403, logged), id shape + int4 range (404), then the article in THAT
 * tenant. One difference: only a PUBLISHED article is served here; missing, another tenant's
 * and not published all get the same 404 body. The list's `min` does not apply: an article
 * with fewer pictures (even none) answers 200.
 *
 * What counts as a picture and its order: src/lib/hub-article-images.ts (the list's own rule).
 * `totalImages` = pictures in that order BEFORE unreadable ones are left out of `images`; each
 * `position` keeps its number, so the hub can name every missing picture, the last one included.
 *
 * WRITES: none on success; ActivityLog rows only for `engine_tenant_denied` / `integration_error`.
 */

import { getPayload } from "payload";
import config from "@payload-config";
import { authenticateHubEngine } from "@/lib/hub-auth";
import { resolveHubWriteTenant } from "@/lib/hub-write-auth";
import { isHubArticleId } from "@/lib/hub-article-id";
import { scopedFind } from "@/lib/scoped";
import { rowsOrThrow } from "@/lib/public-tags";
import {
  buildHubArticleImageOrderQuery,
  HUB_IMAGES_MEDIA_SELECT,
  mapHubArticleImageOrder,
  sanitizeHubArticleImage,
  SHARP_SHORT_EDGE,
} from "@/lib/hub-article-images";
import { json } from "@/lib/http";
import { logActivity } from "@/lib/activity";

type RawDb = { drizzle: { execute: (q: unknown) => Promise<unknown> } };

export const maxDuration = 30;

const SCOPE = "hub/article-images/detail";

// One body for "malformed id", "no such article", "another tenant's" and "not published".
const notFound = () => json({ ok: false, status: "not_found", reason: "published article not found for tenant" }, 404);

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const payload = await getPayload({ config });

  const auth = await authenticateHubEngine({ payload, request });
  if (!auth.ok) return auth.response;

  const claimed = new URL(request.url).searchParams.get("tenant")?.trim() ?? "";
  if (!claimed) return json({ ok: false, status: "bad_request", reason: "tenant is required" }, 400);

  const tenant = resolveHubWriteTenant(auth.tenants, claimed);
  if (!tenant) {
    await logActivity({
      payload,
      eventType: "engine_tenant_denied",
      actorType: "engine",
      actorEngineId: auth.engine.id,
      detail: { scope: SCOPE, requested: claimed },
    });
    return json(
      {
        ok: false,
        status: "forbidden",
        reason: "tenant not in allowed scope",
        allowedTenants: auth.tenants.map((t) => t.slug),
      },
      403,
    );
  }

  if (!isHubArticleId(id)) return notFound();
  const articleId = Number(id);

  const started = Date.now();
  try {
    const found = await scopedFind({
      payload,
      collection: "articles",
      tenantId: tenant.id,
      // `workflowStatus`, never `_status` (scoped.ts).
      where: { and: [{ id: { equals: articleId } }, { workflowStatus: { equals: "published" } }] },
      select: { publishedAt: true },
      depth: 0,
      locale: "en",
      limit: 1,
    });
    const article = found.docs[0] as unknown as { publishedAt?: string | null } | undefined;
    if (!article) return notFound();

    const order = mapHubArticleImageOrder(
      rowsOrThrow(
        await (payload.db as unknown as RawDb).drizzle.execute(
          buildHubArticleImageOrderQuery({ tenantId: tenant.id, articleId }),
        ),
      ),
    );
    const byId = new Map<string, Record<string, unknown>>();
    if (order.length > 0) {
      const media = await scopedFind({
        payload,
        collection: "media",
        tenantId: tenant.id,
        where: { id: { in: order } },
        select: HUB_IMAGES_MEDIA_SELECT,
        depth: 0,
        locale: "en",
        limit: order.length,
      });
      for (const d of media.docs as unknown as Record<string, unknown>[]) byId.set(String(d.id), d);
    }
    const images = order.flatMap((mediaId, i) => {
      const doc = byId.get(String(mediaId));
      const image = doc ? sanitizeHubArticleImage(doc, i + 1) : null;
      return image ? [image] : [];
    });
    if (images.length < order.length) {
      payload.logger.warn(`[${SCOPE}] article=${id} tenant=${tenant.slug}: ${order.length - images.length} of ${order.length} pictures not readable`);
    }

    payload.logger.info(`[${SCOPE}] ms=${Date.now() - started} article=${id} tenant=${tenant.slug} images=${images.length}`);
    return json(
      {
        ok: true,
        sharpShortEdge: SHARP_SHORT_EDGE,
        article: { id: articleId, tenant: { slug: tenant.slug }, publishedAt: article.publishedAt ?? null },
        totalImages: order.length,
        images,
      },
      200,
    );
  } catch (err) {
    payload.logger.error(`[${SCOPE}] read failed: ${(err as Error).message}`);
    await logActivity({
      payload,
      eventType: "integration_error",
      actorType: "engine",
      actorEngineId: auth.engine.id,
      detail: { scope: SCOPE, articleId: id, tenant: tenant.slug, message: (err as Error).message },
    });
    return json({ ok: false, status: "internal_error" }, 500);
  }
}
