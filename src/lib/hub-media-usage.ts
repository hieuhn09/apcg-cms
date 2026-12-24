/**
 * How many OTHER articles of a tenant use one media (hub live edit of a body image's alt /
 * caption / credit, content-engine program published-body-images P2; CMS plan
 * process/general-plans/active/hub-live-body-images-edit_PLAN_16-12-26.md). The live
 * media-meta route asks for a second confirmation (`confirmShared`) when this is > 0, because
 * editing the shared Media changes what every one of those articles shows.
 *
 * ONE statement, in the style of `hub-tags-usage.ts`. An article counts once when it is of the
 * tenant, is not the request's article, and ANY of these holds:
 *   - its main row's `hero_image_id` is the media;
 *   - one of its `articles_locales.body` (any locale) has an upload node (`type` "upload",
 *     `relationTo` "media") whose `value` is the media id, as a number or a digit string, at
 *     any depth;
 *   - its `_articles_v` row with `latest = true` (and the same tenant) has
 *     `version_hero_image_id` = the media, or one of that version's
 *     `_articles_v_locales.version_body` holds such a node (a pending edit or a hidden article).
 * Only articles are counted (no other collection references a body image).
 *
 * Every VALUE is a bound parameter (tenant, media id, excluded article, the jsonpath variables
 * as one jsonb parameter). The jsonpath is a constant (`MEDIA_UPLOAD_NODE_PATH`, the only place
 * the words "upload" and "media" appear) and is bound too, so the statement text holds no quoted
 * literal at all. `strict` mode (as the PostgreSQL docs advise with `.**`): `lax` unwraps arrays
 * inside the comparison, so a node with `value: [42]` or `type: ["upload"]` would match (checked
 * on PG 16, 16-12-26); the `silent` flag (4th argument) turns a structural error into "no match"
 * instead of a failed statement.
 */
import { sql } from "@payloadcms/db-postgres";
import { usesOf } from "@/lib/hub-tags-usage";

/** `$.**` visits every node at any depth; `$n` / `$s` come from the bound variables. */
export const MEDIA_UPLOAD_NODE_PATH = 'strict $.** ? (@.type == "upload" && @.relationTo == "media" && (@.value == $n || @.value == $s))';

/** The jsonpath variables: the media id as a number AND as its digit string. */
export function mediaUsageVars(mediaId: number): string {
  return JSON.stringify({ n: mediaId, s: String(mediaId) });
}

export function buildMediaUsageQuery(a: { tenantId: number | string; mediaId: number; excludeArticleId: number }) {
  const vars = mediaUsageVars(a.mediaId);
  return sql`
    SELECT count(*) AS uses
    FROM articles a
    WHERE a.tenant_id = ${a.tenantId}
      AND a.id <> ${a.excludeArticleId}
      AND (
        a.hero_image_id = ${a.mediaId}
        OR EXISTS (
          SELECT 1 FROM articles_locales al
          WHERE al._parent_id = a.id
            AND jsonb_path_exists(al.body, ${MEDIA_UPLOAD_NODE_PATH}::jsonpath, ${vars}::jsonb, true)
        )
        OR EXISTS (
          SELECT 1 FROM _articles_v v
          WHERE v.parent_id = a.id
            AND v.latest = true
            AND v.version_tenant_id = ${a.tenantId}
            AND (
              v.version_hero_image_id = ${a.mediaId}
              OR EXISTS (
                SELECT 1 FROM _articles_v_locales vl
                WHERE vl._parent_id = v.id
                  AND jsonb_path_exists(vl.version_body, ${MEDIA_UPLOAD_NODE_PATH}::jsonpath, ${vars}::jsonb, true)
              )
            )
        )
      )
  `;
}

/** The count of the ONE result row (`uses`, a bigint string from pg); no row / null / junk ⇒ 0. */
export function mediaUsageOf(rows: Record<string, unknown>[] | null | undefined): number {
  return usesOf(rows?.[0]?.uses);
}
