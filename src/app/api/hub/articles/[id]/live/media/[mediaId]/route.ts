/**
 * PATCH /api/hub/articles/{id}/live/media/{mediaId} — edit the alt / caption / credit of ONE
 * image of a published article: its hero or an image of its live body (content-engine program
 * published-body-images P2). Any other media ⇒ 422 `media_not_in_body`.
 * Body `{tenant, actor, expected:{alt, caption, credit}, fields:{alt, caption, credit},
 * confirmShared?}`. Writes the shared `media` row only (never the article); other articles
 * using it change too, so the first call answers 409 `shared_media` when they exist and
 * `confirmShared: true` is required. Auth: a ContentEngines token with hubRead + hubWrite
 * (an engine that also carries hubAuthor is refused). Off unless the CMS tenant is on BOTH
 * `HUB_LIVE_EDIT_TENANTS` and `HUB_LIVE_MEDIA_META_TENANTS` (src/lib/hub-author-live-pure.ts).
 * Everything lives in src/lib/hub-live-media-meta-core.ts (check order, live gate, lock +
 * media row lock, optimistic check, usage, write, post-write check). Internal route: no CORS.
 */

import { handleHubLiveMediaMeta } from "@/lib/hub-live-media-meta-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Lock wait (≤ 3 s) + the Media revalidate webhook (≤ 5 s). */
export const maxDuration = 30;

export const PATCH = (request: Request, ctx: { params: Promise<{ id: string; mediaId: string }> }) => handleHubLiveMediaMeta(request, ctx);
