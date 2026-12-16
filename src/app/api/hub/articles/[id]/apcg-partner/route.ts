/**
 * /api/hub/articles/{id}/apcg-partner — the "APCG partner" tick of ONE article (16-12-26).
 *
 * A ticked article appears on asiapresscentre.com/partners ("Featured in our
 * coverage"). The tick lives in its own collection, `apcgFeatured`, NOT on the
 * article: neither verb below writes `articles`, so the article's version,
 * drafts, translations, revalidation and every reader payload stay exactly as
 * they were (src/collections/ApcgFeatured.ts says why).
 *
 * GET  ?tenant=<slug>
 *   Auth: Bearer token of a ContentEngines doc with hubRead:true.
 *   200 { ok, id, tenant, featured, partnerName }
 *
 * POST { tenant, featured, partnerName?, actor: { email, role, id? } } — no other keys.
 *   Auth: hubRead:true AND hubWrite:true (same handshake as the status route).
 *   featured:true  ⇒ upsert the row (partnerName replaced; null/"" clears it).
 *   featured:false ⇒ delete the row (absent already ⇒ still 200).
 *   200 { ok, id, tenant, featured, partnerName }
 *   One ActivityLog row (`human_edit`, detail.via "hub", action "apcg_partner").
 *
 * Order of checks (first failure wins; mirrors CMS-3/CMS-4):
 *   1. auth (401 / 403)           3. tenant ∈ engine grant (403 + allowedTenants, logged)
 *   2. tenant / body (400)        4. article in THAT tenant (404, one body for missing,
 *                                    other tenant, malformed or out-of-range id)
 *
 * Any workflowStatus may be ticked (a draft can be ticked ahead of publication);
 * the public feed only ever shows published articles.
 * Internal route: no CORS. No rate limit (`cms1-hub-route-has-no-rate-limit`).
 */

import { getPayload, type Payload } from "payload";
import config from "@payload-config";
import { authenticateHubEngine } from "@/lib/hub-auth";
import { authenticateHubWriteEngine, resolveHubWriteTenant } from "@/lib/hub-write-auth";
import { parseApcgPartnerBody } from "@/lib/apcg-featured";
import { json } from "@/lib/http";
import { isHubArticleId } from "@/lib/hub-article-id";
import { logActivity } from "@/lib/activity";
import { toId } from "@/access/helpers";
import type { HubTenantRef } from "@/lib/hub-auth";

const SCOPE = "hub/articles/apcg-partner";

const badRequest = (reason: string) => json({ ok: false, status: "bad_request", reason }, 400);
// One body for "malformed id", "no such article" and "article in another
// tenant" — the response must not reveal which.
const notFound = () => json({ ok: false, status: "not_found", reason: "article not found for tenant" }, 404);

interface FeaturedRow {
  id: number | string;
  partnerName?: string | null;
}

async function denyTenant(payload: Payload, engineId: number | string, requested: string, allowed: HubTenantRef[]) {
  await logActivity({
    payload,
    eventType: "engine_tenant_denied",
    actorType: "engine",
    actorEngineId: engineId,
    detail: { scope: SCOPE, requested },
  });
  return json(
    { ok: false, status: "forbidden", reason: "tenant not in allowed scope", allowedTenants: allowed.map((t) => t.slug) },
    403,
  );
}

/** The article id when it exists in THAT tenant, else null (the caller answers 404). */
async function articleInTenant(payload: Payload, id: string, tenant: HubTenantRef): Promise<number | null> {
  if (!isHubArticleId(id)) return null;
  const doc = (await payload.findByID({
    collection: "articles",
    id: Number(id),
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    select: { tenant: true },
  })) as unknown as { id: number | string; tenant?: unknown } | null;
  if (!doc || String(toId(doc.tenant)) !== String(tenant.id)) return null;
  return Number(doc.id);
}

async function findRow(payload: Payload, articleId: number): Promise<FeaturedRow | null> {
  const found = await payload.find({
    collection: "apcgFeatured",
    where: { article: { equals: articleId } },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  });
  return (found.docs[0] as unknown as FeaturedRow | undefined) ?? null;
}

const nameOf = (row: FeaturedRow | null): string | null =>
  typeof row?.partnerName === "string" && row.partnerName !== "" ? row.partnerName : null;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const payload = await getPayload({ config });

  const auth = await authenticateHubEngine({ payload, request });
  if (!auth.ok) return auth.response;

  const slug = new URL(request.url).searchParams.get("tenant")?.trim() ?? "";
  if (!slug) return badRequest("tenant is required");
  const tenant = resolveHubWriteTenant(auth.tenants, slug);
  if (!tenant) return denyTenant(payload, auth.engine.id, slug, auth.tenants);

  try {
    const articleId = await articleInTenant(payload, id, tenant);
    if (articleId === null) return notFound();
    const row = await findRow(payload, articleId);
    return json(
      { ok: true, id: articleId, tenant: tenant.slug, featured: row !== null, partnerName: nameOf(row) },
      200,
    );
  } catch (err) {
    payload.logger.error(`[${SCOPE}] read failed: ${(err as Error).message}`);
    await logActivity({
      payload,
      eventType: "integration_error",
      actorType: "engine",
      actorEngineId: auth.engine.id,
      detail: { scope: SCOPE, op: "read", articleId: id, tenant: tenant.slug, error: (err as Error).name },
    });
    return json({ ok: false, status: "internal_error" }, 500);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const payload = await getPayload({ config });

  // 1. Auth: hub handshake + hubWrite === true.
  const auth = await authenticateHubWriteEngine({ payload, request });
  if (!auth.ok) return auth.response;
  const engine = auth.engine;

  // 2. Body.
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("body must be valid JSON");
  }
  const parsed = parseApcgPartnerBody(raw);
  if (!parsed.ok) return badRequest(parsed.reason);
  const body = parsed.body;

  // 3. Exactly one tenant, from the engine's grant.
  const tenant = resolveHubWriteTenant(auth.tenants, body.tenant);
  if (!tenant) return denyTenant(payload, engine.id, body.tenant, auth.tenants);

  try {
    // 4. The article, in THAT tenant only.
    const articleId = await articleInTenant(payload, id, tenant);
    if (articleId === null) return notFound();

    // 5. Upsert / delete the ONE row of this article. Never `articles`.
    const row = await findRow(payload, articleId);
    let partnerName: string | null = null;
    if (body.featured) {
      const data = { article: articleId, tenant: tenant.id, partnerName: body.partnerName, addedBy: body.actor.email };
      if (row) {
        await payload.update({ collection: "apcgFeatured", id: row.id, data: data as never, depth: 0, overrideAccess: true });
      } else {
        await payload.create({ collection: "apcgFeatured", data: data as never, depth: 0, overrideAccess: true });
      }
      partnerName = body.partnerName;
    } else if (row) {
      await payload.delete({ collection: "apcgFeatured", id: row.id, overrideAccess: true });
    }

    // 6. One audit row. Field names and the partner name only, never content.
    await logActivity({
      payload,
      eventType: "human_edit",
      tenantId: tenant.id,
      actorType: "engine",
      actorEngineId: engine.id,
      targetCollection: "articles",
      targetId: articleId,
      detail: {
        via: "hub",
        actor: body.actor,
        action: "apcg_partner",
        featured: body.featured,
        partnerName,
        was: row !== null,
      },
    });

    return json({ ok: true, id: articleId, tenant: tenant.slug, featured: body.featured, partnerName }, 200);
  } catch (err) {
    payload.logger.error(`[${SCOPE}] write failed: ${(err as Error).message}`);
    await logActivity({
      payload,
      eventType: "integration_error",
      actorType: "engine",
      actorEngineId: engine.id,
      detail: { scope: SCOPE, op: "write", articleId: id, tenant: tenant.slug, error: (err as Error).name },
    });
    return json({ ok: false, status: "internal_error" }, 500);
  }
}
