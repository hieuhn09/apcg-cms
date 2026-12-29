/**
 * Published articles by how many pictures they hold, for the hub's Social › Reels tab
 * (content-engine plan process/features/social-engine/active/social-reels-export_PLAN_29-12-26.md).
 * Parameter parsing, the two statements, row mapping and the response sanitizers of
 *   GET /api/hub/article-images          the ranked list
 *   GET /api/hub/article-images/{id}     the pictures of ONE article, in reading order
 *
 * WHAT COUNTS AS A PICTURE (same rule in both statements): a DISTINCT media that is the
 * article's hero (position 0) or an `upload` node (`relationTo` "media") at any depth of the
 * `en` body, is owned by the article's tenant and has an `image/*` mime type. A repeated
 * media counts once, at its first position.
 *
 * VISIBILITY: `workflow_status = 'published'`, NEVER `_status` (see `scoped.ts`).
 *
 * SQL returns ids, counts and order only. Titles, slugs, pillars and image URLs are read
 * through `scopedFind`: the public URL is built by Payload's afterRead hook, the stored
 * `media.url` column is not it.
 *
 * Every request value, the sharpness threshold and the jsonpath are bound parameters; the
 * literals are schema constants (`'published'`, `'en'`: an enum column is never compared to a
 * bound text value, as in `public-tags.ts`; `'image/%'`). Tenant ids go in as
 * `IN (` + `sql.join` + `)`: drizzle would spread `= ANY(${ids})` into a parameter list.
 *
 * CHECKED on PG 16 (29-12-26, throwaway cluster, schema from src/migrations): reading order with
 * nested nodes, repeated picture, hero also in the body, numeric / string / junk `value`, another
 * tenant's media, video media, null body, other locales ignored, both sorts, `days`, page past
 * the end. 15,000 published articles (11 KB bodies, 20% with 4+ pictures), 12 tenants: about
 * 0.9 s per page in both sorts, most of it reading the bodies. The node ARRAY per body matters:
 * `jsonb_path_query` in a LATERAL made the planner guess 1000 nodes per article and JIT-compile
 * the statement (1.6 s).
 */
import { sql } from "@payloadcms/db-postgres";
import { PG_INT4_MAX } from "@/lib/hub-article-id";
import { usesOf } from "@/lib/hub-tags-usage";

/** A picture is sharp when its SHORT edge is at least this (a vertical Reel is 1080 wide). */
export const SHARP_SHORT_EDGE = 1000;
/** Articles per page: default and hard maximum. */
export const PAGE_LIMIT = 24;
export const PAGE_LIMIT_MAX = 48;
export const MIN_IMAGES = 4;
export const MIN_IMAGES_MAX = 50;

/** `$.**` visits every node in document order; `strict` as in `hub-media-usage.ts`. */
export const MEDIA_UPLOAD_PATH = 'strict $.** ? (@.type == "upload" && @.relationTo == "media")';

export type HubImagesSort = "quality" | "time";
export type HubImagesDays = 30 | 90;

export interface HubArticleImagesParams {
  sort: HubImagesSort;
  days: HubImagesDays | null;
  minImages: number;
  page: number;
  limit: number;
}

export type HubArticleImagesParamsResult =
  | { ok: true; params: HubArticleImagesParams }
  | { ok: false; reason: string };

/** Absent / blank ⇒ `fallback`; ASCII digits within [1, max] ⇒ the number; anything else ⇒ null. */
function intParam(raw: string | null, fallback: number, max: number): number | null {
  const s = raw?.trim() ?? "";
  if (s === "") return fallback;
  if (!/^[0-9]+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= max ? n : null;
}

/** Every value but `tenants` (that one is `narrowHubTenants`). A wrong value is a 400, never a silent default. */
export function parseHubArticleImagesParams(q: URLSearchParams): HubArticleImagesParamsResult {
  const sort = q.get("sort")?.trim() || "quality";
  if (sort !== "quality" && sort !== "time") return { ok: false, reason: "sort must be quality or time" };
  const rawDays = q.get("days")?.trim() || null;
  if (rawDays !== null && rawDays !== "30" && rawDays !== "90") return { ok: false, reason: "days must be 30 or 90" };
  const minImages = intParam(q.get("min"), MIN_IMAGES, MIN_IMAGES_MAX);
  if (minImages === null) return { ok: false, reason: `min must be an integer from 1 to ${MIN_IMAGES_MAX}` };
  const page = intParam(q.get("page"), 1, PG_INT4_MAX);
  if (page === null) return { ok: false, reason: "page must be a positive integer" };
  const limit = intParam(q.get("limit"), PAGE_LIMIT, PAGE_LIMIT_MAX);
  if (limit === null) return { ok: false, reason: `limit must be an integer from 1 to ${PAGE_LIMIT_MAX}` };
  const days = rawDays === null ? null : rawDays === "30" ? 30 : 90;
  return { ok: true, params: { sort, days, minImages, page, limit } };
}

/** The upload nodes of one body as ONE jsonb array, in document order (null for a null body). */
const uploadNodes = () => sql`jsonb_path_query_array(al.body, ${MEDIA_UPLOAD_PATH}::jsonpath, silent => true) AS nodes`;

/**
 * CTEs shared by both statements, on top of a `base` CTE (id, tenant_id, hero_image_id, nodes):
 * `refs` = every reference with its position, `imgs` = one row per article + media at its first
 * position. The CASE guards the cast (a WHERE does not promise to run before it); bigint because
 * a digit string may exceed int4.
 */
const imageCtes = () => sql`
    refs AS (
      SELECT b.id AS article_id, b.hero_image_id::bigint AS media_id, 0::bigint AS pos
      FROM base b
      WHERE b.hero_image_id IS NOT NULL
      UNION ALL
      SELECT b.id, CASE WHEN n.node->>'value' ~ '^[1-9][0-9]{0,17}$' THEN (n.node->>'value')::bigint END, n.pos
      FROM base b
      CROSS JOIN LATERAL jsonb_array_elements(b.nodes) WITH ORDINALITY AS n(node, pos)
    ),
    imgs AS (
      SELECT article_id, media_id, min(pos) AS pos
      FROM refs
      WHERE media_id IS NOT NULL
      GROUP BY article_id, media_id
    )`;

/** The pictures of `base`: a media of the article's OWN tenant, `image/*` only. */
const ownImages = () => sql`
      FROM imgs i
      JOIN base b ON b.id = i.article_id
      JOIN media m ON m.id = i.media_id AND m.tenant_id = b.tenant_id AND m.mime_type LIKE 'image/%'`;

/**
 * One page of articles with at least `minImages` pictures, over all the given tenants, plus the
 * true total on every row. The LEFT JOIN keeps one row (null `id`) when the page is empty, so a
 * page past the end still knows the total.
 *
 * `scanned` is MATERIALIZED so each body is read once; `base` then drops the articles that cannot
 * reach `minImages` (the hero adds at most one picture to the body's nodes).
 *
 * `quality`: most sharp pictures, then average megapixels, then newest. `width` / `height` are
 * `numeric` columns, so the product cannot overflow; a picture without dimensions is not sharp
 * and weighs 0.
 */
export function buildHubArticleImagesQuery(a: HubArticleImagesParams & { tenantIds: (number | string)[] }) {
  const tenants = sql.join(a.tenantIds.map((id) => sql`${id}`), sql`, `);
  const since = a.days === null ? sql`` : sql` AND a.published_at >= now() - make_interval(days => ${a.days}::int)`;
  const newest = sql`c.published_at DESC NULLS LAST, c.id DESC`;
  const order = a.sort === "time" ? newest : sql`c.sharp_count DESC, c.avg_pixels DESC, ${newest}`;
  return sql`
    WITH scanned AS MATERIALIZED (
      SELECT a.id, a.tenant_id, a.published_at, a.hero_image_id, ${uploadNodes()}
      FROM articles a
      LEFT JOIN articles_locales al ON al._parent_id = a.id AND al._locale = 'en'
      WHERE a.tenant_id IN (${tenants}) AND a.workflow_status = 'published'${since}
    ),
    base AS (
      SELECT * FROM scanned WHERE COALESCE(jsonb_array_length(nodes), 0) >= ${a.minImages - 1}::int
    ),${imageCtes()},
    counted AS (
      SELECT b.id, b.tenant_id, b.published_at, count(*) AS image_count,
             count(*) FILTER (WHERE m.width >= ${SHARP_SHORT_EDGE}::int AND m.height >= ${SHARP_SHORT_EDGE}::int) AS sharp_count,
             avg(COALESCE(m.width * m.height, 0)) AS avg_pixels,
             (array_agg(m.id ORDER BY i.pos))[1] AS first_media_id${ownImages()}
      GROUP BY b.id, b.tenant_id, b.published_at
      HAVING count(*) >= ${a.minImages}::int
    )
    SELECT t.total, p.id, p.tenant_id, p.image_count, p.sharp_count, p.first_media_id
    FROM (SELECT count(*) AS total FROM counted) t
    LEFT JOIN LATERAL (
      SELECT c.*, row_number() OVER (ORDER BY ${order}) AS rn
      FROM counted c
      ORDER BY rn
      LIMIT ${a.limit}::int OFFSET ${(a.page - 1) * a.limit}::bigint
    ) p ON true
    ORDER BY p.rn
  `;
}

/** The picture ids of ONE published article of the tenant, in reading order. */
export function buildHubArticleImageOrderQuery(a: { tenantId: number | string; articleId: number }) {
  return sql`
    WITH base AS (
      SELECT a.id, a.tenant_id, a.hero_image_id, ${uploadNodes()}
      FROM articles a
      LEFT JOIN articles_locales al ON al._parent_id = a.id AND al._locale = 'en'
      WHERE a.id = ${a.articleId} AND a.tenant_id = ${a.tenantId} AND a.workflow_status = 'published'
    ),${imageCtes()}
    SELECT m.id AS media_id${ownImages()}
    ORDER BY i.pos
  `;
}

export interface HubArticleImagesRow {
  id: number;
  tenantId: string;
  imageCount: number;
  sharpCount: number;
  firstMediaId: number;
}

/** A positive integer id (int4 arrives as a number, bigint as a string), else null. */
function idOf(v: unknown): number | null {
  const n = usesOf(v);
  return n > 0 ? n : null;
}

/** Raw rows of `buildHubArticleImagesQuery` → the true total + the page, in SQL order; a row without ids (the "empty page" row) is skipped. */
export function mapHubArticleImagesRows(rows: Record<string, unknown>[]): { totalDocs: number; rows: HubArticleImagesRow[] } {
  const out: HubArticleImagesRow[] = [];
  for (const r of rows) {
    const id = idOf(r.id);
    const tenantId = idOf(r.tenant_id);
    const firstMediaId = idOf(r.first_media_id);
    if (id === null || tenantId === null || firstMediaId === null) continue;
    out.push({ id, tenantId: String(tenantId), imageCount: usesOf(r.image_count), sharpCount: usesOf(r.sharp_count), firstMediaId });
  }
  return { totalDocs: usesOf(rows[0]?.total), rows: out };
}

/** Raw rows of `buildHubArticleImageOrderQuery` → media ids in reading order. */
export function mapHubArticleImageOrder(rows: Record<string, unknown>[]): number[] {
  return rows.map((r) => idOf(r.media_id)).filter((id): id is number => id !== null);
}

/**
 * What Payload is asked for (allowlist, same two barriers as the other hub routes: this
 * select, then a sanitizer that builds a FRESH object). Both `filename`s and `prefix` feed the
 * hook that builds the public URLs; they are never emitted.
 */
export const HUB_IMAGES_ARTICLE_SELECT = { title: true, slug: true, publishedAt: true, pillar: true } as const;
export const HUB_IMAGES_MEDIA_SELECT = {
  url: true,
  filename: true,
  prefix: true,
  mimeType: true,
  filesize: true,
  width: true,
  height: true,
  alt: true,
  caption: true,
  credit: true,
  sizes: { card: { url: true, filename: true, width: true, height: true } },
} as const;

type Doc = Record<string, unknown>;

export interface HubImageThumb {
  url: string;
  width: number | null;
  height: number | null;
}

export interface HubArticleImagesItem {
  id: number;
  tenant: { slug: string };
  title: string | null;
  slug: string | null;
  publishedAt: string | null;
  pillar: { slug: string | null; title: string | null } | null;
  imageCount: number;
  sharpCount: number;
  thumb: HubImageThumb | null;
}

export interface HubArticleImage {
  /** 1-based place among the article's pictures. A picture Payload could not return leaves a gap. */
  position: number;
  /** The ORIGINAL file, never a `sizes` variant. */
  url: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  filesize: number | null;
  mimeType: string | null;
  alt: string | null;
  caption: string | null;
  credit: string | null;
  sharp: boolean;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Doc | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Doc) : null);

/** The `card` size (800 wide), else the original: a picture narrower than 800 has no `card` file (null url). */
function thumbOf(media: Doc | undefined): HubImageThumb | null {
  const card = obj(obj(media?.sizes)?.card);
  const cardUrl = str(card?.url);
  if (cardUrl) return { url: cardUrl, width: num(card?.width), height: num(card?.height) };
  const url = str(media?.url);
  return url ? { url, width: num(media?.width), height: num(media?.height) } : null;
}

/** Same rule as `sharp_count` in the SQL. */
export function isSharp(width: number | null, height: number | null): boolean {
  return width !== null && height !== null && Math.min(width, height) >= SHARP_SHORT_EDGE;
}

export function sanitizeHubArticleImagesItem(row: HubArticleImagesRow, article: Doc, media: Doc | undefined, tenantSlug: string): HubArticleImagesItem {
  const pillar = obj(article.pillar);
  return {
    id: row.id,
    tenant: { slug: tenantSlug },
    title: str(article.title),
    slug: str(article.slug),
    publishedAt: str(article.publishedAt),
    pillar: pillar ? { slug: str(pillar.slug), title: str(pillar.title) } : null,
    imageCount: row.imageCount,
    sharpCount: row.sharpCount,
    thumb: thumbOf(media),
  };
}

/** null when the media has no URL (nothing to show or download). */
export function sanitizeHubArticleImage(media: Doc, position: number): HubArticleImage | null {
  const url = str(media.url);
  if (!url) return null;
  const width = num(media.width);
  const height = num(media.height);
  return {
    position,
    url,
    thumbUrl: thumbOf(media)?.url ?? url,
    width,
    height,
    filesize: num(media.filesize),
    mimeType: str(media.mimeType),
    alt: str(media.alt),
    caption: str(media.caption),
    credit: str(media.credit),
    sharp: isSharp(width, height),
  };
}
