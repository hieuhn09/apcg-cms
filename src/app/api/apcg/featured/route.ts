/**
 * GET /api/apcg/featured — the articles ticked "APCG partner", across every title,
 * for asiapresscentre.com/partners ("Featured in our coverage"). 16-12-26.
 *
 *   Auth:  Authorization: Bearer <APCG_FEATURED_TOKEN> (env, compared in constant
 *          time). Unset ⇒ 503, fail CLOSED. The APCG site calls this from its own
 *          server function, never from a browser, so there is no CORS.
 *   Query: limit (1–100, default 48).
 *   200:   { ok, docs: ApcgFeedItem[], totalDocs } — newest publishedAt first.
 *
 * Only PUBLISHED articles (`workflowStatus`, the public visibility contract — see
 * src/lib/scoped.ts) of ACTIVE tenants are returned; a ticked draft, hidden or
 * archived article, or a row whose article was deleted, is skipped. Fields are
 * the ones a card renders: title, slug, publishedAt, pillar slug, tenant
 * slug/name/domain, partner name and the hero image (card rendition). Never
 * body, never editorial bookkeeping.
 *
 * Read-only: no writes, not even ActivityLog on success.
 */

import { getPayload } from "payload";
import config from "@payload-config";
import { json } from "@/lib/http";
import { checkFeedToken, feedLimit, toFeedItem, type ApcgFeedItem } from "@/lib/apcg-featured";
import { toId } from "@/access/helpers";

/** Ticked rows read per request. Far above any realistic number of partner articles. */
const ROW_CAP = 1000;

export async function GET(request: Request): Promise<Response> {
  const auth = checkFeedToken(request.headers.get("authorization"), process.env.APCG_FEATURED_TOKEN);
  if (auth === "unconfigured") {
    console.error("[apcg/featured] APCG_FEATURED_TOKEN is not set — refusing to serve.");
    return json({ ok: false, status: "unavailable" }, 503);
  }
  if (auth === "unauthorized") return json({ ok: false, status: "unauthorized" }, 401);

  const url = new URL(request.url);
  const limit = feedLimit(url.searchParams.get("limit"));
  const payload = await getPayload({ config });

  try {
    const rows = await payload.find({
      collection: "apcgFeatured",
      depth: 0,
      limit: ROW_CAP,
      pagination: false,
      overrideAccess: true,
      select: { article: true, partnerName: true },
    });
    const nameByArticle = new Map<string, string | null>();
    for (const r of rows.docs as unknown as { article?: unknown; partnerName?: string | null }[]) {
      const articleId = toId(r.article);
      if (articleId == null) continue; // article deleted
      nameByArticle.set(String(articleId), typeof r.partnerName === "string" && r.partnerName !== "" ? r.partnerName : null);
    }
    if (nameByArticle.size === 0) return json({ ok: true, docs: [], totalDocs: 0 }, 200);

    // Active titles only: a suspended or archived title's articles are not live anywhere.
    const tenants = await payload.find({
      collection: "tenants",
      where: { status: { equals: "active" } },
      depth: 0,
      limit: 200,
      pagination: false,
      overrideAccess: true,
      select: { slug: true },
    });
    const activeTenantIds = tenants.docs.map((t) => (t as unknown as { id: number | string }).id);
    if (activeTenantIds.length === 0) return json({ ok: true, docs: [], totalDocs: 0 }, 200);

    const articles = await payload.find({
      collection: "articles",
      where: {
        and: [
          { id: { in: [...nameByArticle.keys()].map(Number) } },
          { workflowStatus: { equals: "published" } },
          { tenant: { in: activeTenantIds } },
        ],
      },
      sort: ["-publishedAt", "-id"],
      limit,
      depth: 1,
      locale: "en",
      overrideAccess: true,
      select: {
        title: true,
        slug: true,
        publishedAt: true,
        pillar: true,
        heroImage: true,
        tenant: true,
      },
      populate: {
        tenants: { slug: true, name: true, domain: true },
        pillars: { slug: true },
        // `url` (and each size's `url`) is computed on read from `filename`: without it
        // the populated media doc comes back with no usable url at all.
        media: { url: true, filename: true, alt: true, width: true, height: true, sizes: true },
      },
    });

    const docs: ApcgFeedItem[] = [];
    for (const a of articles.docs as unknown as { id: number | string }[]) {
      const item = toFeedItem(a, nameByArticle.get(String(a.id)) ?? null, url.origin);
      if (item) docs.push(item);
    }
    return json({ ok: true, docs, totalDocs: articles.totalDocs }, 200);
  } catch (err) {
    payload.logger.error(`[apcg/featured] read failed: ${(err as Error).message}`);
    return json({ ok: false, status: "internal_error" }, 500);
  }
}
