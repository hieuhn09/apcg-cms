/**
 * Hub LIVE edit of the alt / caption / credit of an article's hero or of a body image —
 * `PATCH /api/hub/articles/{id}/live/media/{mediaId}` (content-engine program
 * published-body-images P2; CMS plan
 * process/general-plans/active/hub-live-body-images-edit_PLAN_16-12-26.md). The pure part
 * (parser, diff, frozen bodies) is `hub-live-media-meta-pure.ts`; the usage count is
 * `hub-media-usage.ts`.
 *
 * Writes ONE `media` row (never the article): the media is shared by every article that shows
 * it, so a change reaches all of them (readers refresh through the Media `afterChange` hook,
 * `articles:all`). Hence the optimistic check (`expected`) and the second confirmation when
 * other articles use it (`confirmShared`).
 *
 * Check order (first failure wins):
 *   auth = token + `hubRead` + `hubWrite` (`authenticateHubWriteEngine`; 401 / 403)
 *   → an engine that ALSO carries `hubAuthor` ⇒ 403 forbidden "author key cannot live-edit"
 *   → body ≤ 1,000,000 bytes (413) / JSON (400) → `parseLiveMediaMetaBody` (400 structure,
 *     422 `invalid` with `fields.alt|caption|credit|actor.*`)
 *   → tenant ∈ grant + `features.articles` (403, `resolveTenant`)
 *   → tenant ∈ `HUB_LIVE_EDIT_TENANTS` (403 feature_disabled "live edit disabled for tenant")
 *   → tenant ∈ `HUB_LIVE_MEDIA_META_TENANTS` (403 feature_disabled "live media edit disabled
 *     for tenant"); both switches are read BEFORE any article read
 *   → `id` and `mediaId` positive ints ≤ int4 (404 not_found, the article body)
 *   → gate 1 = the live route's `readGate` with `wide` (404; 422 not_live_editable origin |
 *     scheduled | status | not_hub_authored; 409 draft_diverged)
 *   → the media id is the LIVE article's `heroImage` OR an upload node of the LIVE body, any
 *     depth (`uploadIdsInTree(main.body)`); neither ⇒ 422 `{ok:false, status:"media_not_in_body"}`
 *     (frozen string: the deployed hub parses it; the name predates the hero, 25-12-26)
 *   → `withHubArticleLock({tenantId, articleId})` (advisory lock, ONE transaction; busy ⇒ 503)
 *     and inside it: `lockMediaRow` = `SELECT 1 FROM media WHERE id = $1 FOR NO KEY UPDATE` on
 *     the transaction's session → gate 2 + the hero / body check again → the media of THIS tenant,
 *     `locale: "en"`, depth 0, on the transaction (404 not_found "media not found for tenant")
 *     → stored values vs `expected` (trim, null = blank; 409 media_conflict + `current`)
 *     → changed keys; none ⇒ 200 `changed: []`, no write, no usage count
 *     → usage (other articles of the tenant, `hub-media-usage.ts`, on the transaction)
 *     → usage > 0 and `confirmShared !== true` ⇒ 409 shared_media + `usage`, no write
 *     → the write: `scopedUpdate` of the media, ONLY the changed keys, `locale: "en"`, on the
 *       transaction's `req`, depth 0, NO `disableRevalidate` (the Media hook posts `articles:all`)
 *     → re-read on the transaction; a value that is not what was sent ⇒ rollback + 409
 *       media_conflict with `current` = the values read before the write (what the row holds
 *       after the rollback) → 200 `{ok, id, tenant, mediaId, changed, usage, media}`.
 *   After the lock returned 200 WITH a write: ONE ActivityLog row `human_edit` (an enum value
 *   that exists; a new value would need a migration), target `media`, detail
 *   `{via:"hub-live-media-meta", action:"media_meta", articleId, fields, before, after, usage,
 *   confirmedShared, hero?, actor:{role, id?}}` (no e-mail; `hero: true` only when the media is
 *   the article's hero at gate 2, else the key is absent). `logActivity` never throws.
 *
 * Gate 2 reads the article via `findMain` outside the transaction (as `readGate` does); the
 * article row is not locked here because it is not written: the advisory lock serializes hub
 * writes of this article, and the media row lock serializes writes of the media.
 *
 * Other locales of alt / caption keep their text (a media edit does not mark translations
 * outdated). Logs: an error NAME / CODE only. The route wrapper never passes `deps`.
 */

import { getPayload, type Payload, type PayloadRequest } from "payload";
import config from "@payload-config";
import { sql } from "@payloadcms/db-postgres";
import { toId } from "@/access/helpers";
import { logActivity } from "@/lib/activity";
import { isHubArticleId } from "@/lib/hub-article-id";
import { busyResponse, withHubArticleLock, type HubLockCtx, type HubLockResult } from "@/lib/hub-article-lock";
import { uploadIdsInTree } from "@/lib/hub-author-media-token";
import {
  defaultFindMain,
  invalid,
  logInternal,
  mapWriteError,
  notFound,
  parsedResponse,
  readBody,
  resolveTenant,
} from "@/lib/hub-author-handlers";
import { readGate } from "@/lib/hub-author-live-core";
import { isLiveMediaMetaTenant, isLiveWideTenant, liveEditTenants, liveMediaMetaTenants, liveWideTenants } from "@/lib/hub-author-live-pure";
import { buildMediaUsageQuery, mediaUsageOf } from "@/lib/hub-media-usage";
import { rowsOrThrow } from "@/lib/public-tags";
import { scopedUpdate } from "@/lib/scoped";
import type { TenantDoc } from "@/lib/tenant";
import { authenticateHubWriteEngine } from "@/lib/hub-write-auth";
import {
  currentMediaMeta,
  diffMediaMeta,
  fieldsAsMeta,
  liveMediaAuthorKeyRefused,
  liveMediaLiveDisabled,
  liveMediaMetaDisabled,
  liveMediaNotFound,
  liveMediaOk,
  mediaConflict,
  mediaMetaMatches,
  mediaMetaWriteData,
  mediaNotInBody,
  parseLiveMediaMetaBody,
  sharedMedia,
  type HubLiveMediaInput,
  type HubMediaMeta,
  type HubMediaMetaKey,
} from "@/lib/hub-live-media-meta-pure";

type Doc = Record<string, unknown>;
type Id = number | string;

interface Executor {
  execute: (q: unknown) => Promise<unknown>;
}

/** The transaction's own session (the way `hub-article-lock.ts` runs raw SQL). No session ⇒ throw. */
function txExecutor(payload: Payload, req: PayloadRequest | undefined, what: string): Executor {
  const adapter = payload.db as unknown as { sessions?: Record<string, { db?: Executor } | undefined> };
  const txId = req?.transactionID;
  const exec = txId != null ? adapter.sessions?.[String(txId)]?.db : undefined;
  if (!exec) throw new Error(`hub live media: no transaction session for the ${what}`);
  return exec;
}

/**
 * `SELECT 1 FROM media WHERE id = $1 FOR NO KEY UPDATE` on the transaction's session (same
 * method as the live route's `defaultLockRow`): blocks every other UPDATE of this media row
 * until the transaction ends. No session ⇒ throw (⇒ 500, no write).
 */
export async function lockMediaRow(payload: Payload, mediaId: number, req: PayloadRequest | undefined): Promise<void> {
  await txExecutor(payload, req, "media row lock").execute(sql`SELECT 1 FROM media WHERE id = ${mediaId} FOR NO KEY UPDATE`);
}

/** The media, `locale: "en"`, depth 0, on the transaction. `null` when missing. */
export async function defaultFindMedia(payload: Payload, mediaId: number, req: PayloadRequest | undefined): Promise<Doc | null> {
  return (await payload.findByID({
    collection: "media",
    id: mediaId,
    locale: "en",
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    ...(req ? { req } : {}),
  })) as unknown as Doc | null;
}

/** Other articles of the tenant using the media (`hub-media-usage.ts`), on the transaction's session. */
export async function defaultReadUsage(
  payload: Payload,
  a: { tenantId: Id; mediaId: number; excludeArticleId: number },
  req: PayloadRequest | undefined,
): Promise<number> {
  const res = await txExecutor(payload, req, "usage count").execute(buildMediaUsageQuery(a));
  return mediaUsageOf(rowsOrThrow(res));
}

/** Injectable seams (unit checks only; production never passes them). */
export interface HubLiveMediaMetaDeps {
  authenticate?: typeof authenticateHubWriteEngine;
  getPayload?: () => Promise<Payload>;
  lock?: typeof withHubArticleLock;
  /** The gate's FULL main read (default `defaultFindMain`). */
  findMain?: (payload: Payload, id: Id) => Promise<Doc | null>;
  /** Default `lockMediaRow`. */
  lockMedia?: (payload: Payload, mediaId: number, req: PayloadRequest | undefined) => Promise<void>;
  /** Default `defaultFindMedia`. */
  findMedia?: (payload: Payload, mediaId: number, req: PayloadRequest | undefined) => Promise<Doc | null>;
  /** Default `defaultReadUsage`. */
  readUsage?: (payload: Payload, a: { tenantId: Id; mediaId: number; excludeArticleId: number }, req: PayloadRequest | undefined) => Promise<number>;
  /** `HUB_LIVE_EDIT_TENANTS` (default: read from the env on this call). */
  liveTenants?: readonly string[];
  /** `HUB_LIVE_EDIT_WIDE_TENANTS` (default: read from the env on this call). */
  wideTenants?: readonly string[];
  /** `HUB_LIVE_MEDIA_META_TENANTS` (default: read from the env on this call). */
  metaTenants?: readonly string[];
}

const defaultGetPayload = () => getPayload({ config });

/** The media is the article's hero. `heroImage` may be a bare id, a populated doc or `null`. */
const isHero = (main: Doc, mediaId: number): boolean => String(toId(main.heroImage)) === String(mediaId);

/** The media is shown by the LIVE article: its hero, or an upload node of its body (any depth). */
const inArticle = (main: Doc, mediaId: number): boolean => isHero(main, mediaId) || uploadIdsInTree(main.body).includes(String(mediaId));

/** What the lock block did, for the activity row written after the commit. */
interface Written {
  /** The media is the article's hero (gate 2's main row). */
  hero: boolean;
  changed: HubMediaMetaKey[];
  before: HubMediaMeta;
  after: HubMediaMeta;
  usage: number;
}

export function handleHubLiveMediaMeta(request: Request, ctx: { params: Promise<{ id: string; mediaId: string }> }): Promise<Response> {
  return handleHubLiveMediaMetaWith(request, ctx);
}

export async function handleHubLiveMediaMetaWith(
  request: Request,
  ctx: { params: Promise<{ id: string; mediaId: string }> },
  deps?: HubLiveMediaMetaDeps,
): Promise<Response> {
  const { id, mediaId: rawMediaId } = await ctx.params;
  const payload = await (deps?.getPayload ?? defaultGetPayload)();
  const auth = await (deps?.authenticate ?? authenticateHubWriteEngine)({ payload, request });
  if (!auth.ok) return auth.response;
  const engine = auth.engine as { id: Id; hubAuthor?: boolean | null };
  // Defence in depth, as the live route: the author key never edits live content.
  if (engine.hubAuthor === true) return liveMediaAuthorKeyRefused();
  const findMain = deps?.findMain ?? defaultFindMain;

  try {
    const body = await readBody(request);
    if (!body.ok) return body.response;
    const parsed = parseLiveMediaMetaBody(body.raw);
    if (!parsed.ok) return parsedResponse(parsed);
    const v = parsed.value;

    const t = await resolveTenant(payload, auth, v.tenant);
    if (!t.ok) return t.response;
    const tenant = t.tenant;
    // Both switches before the first article read.
    if (!(deps?.liveTenants ?? liveEditTenants()).includes(tenant.slug)) return liveMediaLiveDisabled();
    if (!isLiveMediaMetaTenant(tenant.slug, deps?.metaTenants ?? liveMediaMetaTenants())) return liveMediaMetaDisabled();
    const wide = isLiveWideTenant(tenant.slug, deps?.wideTenants ?? liveWideTenants());

    if (!isHubArticleId(id) || !isHubArticleId(rawMediaId)) return notFound();
    const articleId = Number(id);
    const mediaId = Number(rawMediaId);

    // Gate 1 (the live route's gate) + the media must be the LIVE article's hero or in its body.
    const g1 = await readGate(payload, articleId, tenant, findMain, wide);
    if (!g1.ok) return g1.response;
    if (!inArticle(g1.main, mediaId)) return mediaNotInBody();

    let written: Written | null = null;
    const res = await (deps?.lock ?? withHubArticleLock)({ tenantId: tenant.id, articleId }, async (lk) => {
      const r = await inLock(lk, { v, tenant, articleId, mediaId, wide });
      if (r.ok && r.written) written = r.written;
      return { ok: r.ok, value: r.value } as HubLockResult;
    });

    const w = written as Written | null;
    if (w && res.status === 200) {
      await logActivity({
        payload,
        eventType: "human_edit",
        tenantId: tenant.id,
        actorType: "engine",
        actorEngineId: engine.id,
        targetCollection: "media",
        targetId: mediaId,
        detail: {
          via: "hub-live-media-meta",
          action: "media_meta",
          articleId,
          fields: w.changed,
          before: w.before,
          after: w.after,
          usage: w.usage,
          confirmedShared: v.confirmShared,
          ...(w.hero ? { hero: true } : {}),
          actor: v.actor.id === undefined ? { role: v.actor.role } : { role: v.actor.role, id: v.actor.id },
        },
      });
    }
    return res;
  } catch (err) {
    return logInternal(payload, engine.id, err);
  }

  async function inLock(
    lk: HubLockCtx,
    s: { v: HubLiveMediaInput; tenant: TenantDoc; articleId: number; mediaId: number; wide: boolean },
  ): Promise<{ ok: boolean; value: Response; written?: Written }> {
    const { v, tenant, articleId, mediaId, wide } = s;
    const fail = (value: Response) => ({ ok: false, value });
    // The media row lock BEFORE any read of gate 2.
    await (deps?.lockMedia ?? lockMediaRow)(payload, mediaId, lk.req);
    const g2 = await readGate(payload, articleId, tenant, findMain, wide, lk.req);
    if (!g2.ok) return fail(g2.response);
    if (!inArticle(g2.main, mediaId)) return fail(mediaNotInBody());

    const findMedia = deps?.findMedia ?? defaultFindMedia;
    const doc = await findMedia(payload, mediaId, lk.req);
    if (!doc || String(toId(doc.tenant)) !== String(tenant.id)) return fail(liveMediaNotFound());
    const before = currentMediaMeta(doc);
    if (!mediaMetaMatches(before, v.expected)) return fail(mediaConflict(before));

    const changed = diffMediaMeta(before, v.fields);
    if (changed.length === 0) {
      return { ok: true, value: liveMediaOk({ id: articleId, tenant: tenant.slug, mediaId, changed, media: before }) };
    }

    const usage = await (deps?.readUsage ?? defaultReadUsage)(payload, { tenantId: tenant.id, mediaId, excludeArticleId: articleId }, lk.req);
    if (usage > 0 && v.confirmShared !== true) return fail(sharedMedia(usage));

    try {
      // Only the changed keys; NO `disableRevalidate`: the Media hook refreshes every reader.
      await scopedUpdate({
        payload,
        collection: "media",
        tenantId: tenant.id,
        id: mediaId,
        data: mediaMetaWriteData(v.fields, changed),
        locale: "en",
        req: lk.req,
        depth: 0,
      });
    } catch (err) {
      const m = mapWriteError(err);
      if (m.kind === "busy") return fail(busyResponse());
      if (m.kind === "invalid") return fail(invalid(m.fields));
      return fail(await logInternal(payload, engine.id, err));
    }

    // Re-read on the SAME transaction: the row must hold exactly what was sent.
    const post = await findMedia(payload, mediaId, lk.req);
    const after = currentMediaMeta(post);
    if (!post || String(toId(post.tenant)) !== String(tenant.id) || !mediaMetaMatches(after, fieldsAsMeta(v.fields))) {
      payload.logger.warn(`[hub/articles/live/media] post-write check failed: article=${articleId} media=${mediaId} tenant=${tenant.slug}`);
      return fail(mediaConflict(before));
    }
    return {
      ok: true,
      value: liveMediaOk({ id: articleId, tenant: tenant.slug, mediaId, changed, usage, media: after }),
      written: { hero: isHero(g2.main, mediaId), changed, before, after, usage },
    };
  }
}
