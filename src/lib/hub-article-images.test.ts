/**
 * Unit tests for ./hub-article-images (GET /api/hub/article-images and /{id}, content-engine
 * plan social-reels-export_PLAN_29-12-26). No database: the statements are rendered with
 * drizzle's own Postgres dialect and inspected (as in hub-media-usage.test.ts).
 *
 *   npm run test:hub-article-images
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PgDialect } from "drizzle-orm/pg-core";

import {
  buildHubArticleImageOrderQuery,
  buildHubArticleImagesQuery,
  isSharp,
  mapHubArticleImageOrder,
  mapHubArticleImagesRows,
  MEDIA_UPLOAD_PATH,
  parseHubArticleImagesParams,
  sanitizeHubArticleImage,
  sanitizeHubArticleImagesItem,
  SHARP_SHORT_EDGE,
  type HubArticleImagesParams,
} from "./hub-article-images";

const TENANTS = [731, 942];
const DEFAULTS: HubArticleImagesParams = { sort: "quality", days: null, minImages: 4, page: 1, limit: 24 };

const render = (q: unknown) => new PgDialect().sqlToQuery(q as never);
/** The statement text with runs of whitespace folded to one space. */
const flat = (s: string) => s.replace(/\s+/g, " ").trim();
const list = (o: Partial<HubArticleImagesParams> = {}, tenantIds: (number | string)[] = TENANTS) =>
  render(buildHubArticleImagesQuery({ ...DEFAULTS, ...o, tenantIds }));
const detail = () => render(buildHubArticleImageOrderQuery({ tenantId: 731, articleId: 90417 }));
const parse = (qs: string) => parseHubArticleImagesParams(new URLSearchParams(qs));

test("list: one statement; every request value, the threshold and the jsonpath are bound, in order", () => {
  const r = list({ days: 90, minImages: 7, page: 6, limit: 13 });
  assert.deepEqual(r.params, [MEDIA_UPLOAD_PATH, 731, 942, 90, 6, SHARP_SHORT_EDGE, SHARP_SHORT_EDGE, 7, 13, 65]);
  assert.equal(r.sql.includes(";"), false);
  for (let i = 1; i <= r.params.length; i++) assert.equal(r.sql.split(new RegExp(`\\$${i}(?![0-9])`)).length - 1, 1, `$${i} once`);
  for (const v of ["731", "942", "90", "13", "65", "1000", "upload", "relationTo", "strict"]) {
    assert.equal(r.sql.includes(v), false, `${v} must not appear in the SQL text`);
  }
});

test("list: the only quoted literals are schema constants, a digit pattern and a key", () => {
  const literals = [...new Set(list({ days: 30 }).sql.match(/'[^']*'/g))].sort();
  assert.deepEqual(literals, ["'^[1-9][0-9]{0,17}$'", "'en'", "'image/%'", "'published'", "'value'"].sort());
});

test("tenant filter is IN (…) on the articles; media must be the article's own tenant, image/* only", () => {
  const s = flat(list().sql);
  assert.match(s, /WHERE a\.tenant_id IN \(\$2, \$3\) AND a\.workflow_status = 'published' \)/);
  assert.equal(/ANY\s*\(/i.test(s), false);
  assert.match(s, /JOIN media m ON m\.id = i\.media_id AND m\.tenant_id = b\.tenant_id AND m\.mime_type LIKE 'image\/%'/);
  assert.match(flat(list({}, ["5"]).sql), /a\.tenant_id IN \(\$2\)/);
});

test("visibility: workflow_status in both statements, never _status", () => {
  for (const r of [list(), detail()]) {
    assert.match(r.sql, /a\.workflow_status = 'published'/);
    assert.equal(/[^w]_status/.test(r.sql), false);
  }
});

test("list: hero at position 0, distinct media at its first position, min as HAVING and as prefilter", () => {
  const r = list({ minImages: 5 });
  const s = flat(r.sql);
  assert.match(s, /b\.hero_image_id::bigint AS media_id, 0::bigint AS pos/);
  assert.match(s, /jsonb_array_elements\(b\.nodes\) WITH ORDINALITY AS n\(node, pos\)/);
  assert.match(s, /SELECT article_id, media_id, min\(pos\) AS pos FROM refs WHERE media_id IS NOT NULL GROUP BY article_id, media_id/);
  // prefilter = min - 1 (the hero adds at most one), HAVING = min
  assert.match(s, /COALESCE\(jsonb_array_length\(nodes\), 0\) >= \$4::int/);
  assert.match(s, /HAVING count\(\*\) >= \$7::int/);
  assert.deepEqual([r.params[3], r.params[6]], [4, 5]);
  assert.match(s, /scanned AS MATERIALIZED/);
});

test("the two orders end in published_at (nulls last) then id; time has no quality key", () => {
  const newest = "c\\.published_at DESC NULLS LAST, c\\.id DESC\\) AS rn";
  assert.match(flat(list().sql), new RegExp(`OVER \\(ORDER BY c\\.sharp_count DESC, c\\.avg_pixels DESC, ${newest}`));
  assert.match(flat(list({ sort: "time" }).sql), new RegExp(`OVER \\(ORDER BY ${newest}`));
});

test("days: absent ⇒ no date filter; 30 / 90 ⇒ bound", () => {
  assert.equal(/make_interval/.test(list().sql), false);
  const r = list({ days: 30 });
  assert.match(flat(r.sql), /AND a\.published_at >= now\(\) - make_interval\(days => \$4::int\)/);
  assert.equal(r.params[3], 30);
});

test("total comes from a LEFT JOIN, so an empty page keeps it", () => {
  assert.match(flat(list().sql), /FROM \(SELECT count\(\*\) AS total FROM counted\) t LEFT JOIN LATERAL \(.*\) p ON true ORDER BY p\.rn$/);
});

test("detail: article, tenant and path bound; ordered by position; no min", () => {
  const r = detail();
  assert.deepEqual(r.params, [MEDIA_UPLOAD_PATH, 90417, 731]);
  const s = flat(r.sql);
  assert.match(s, /WHERE a\.id = \$2 AND a\.tenant_id = \$3 AND a\.workflow_status = 'published'/);
  assert.match(s, /ORDER BY i\.pos$/);
  assert.equal(/HAVING/.test(s), false);
});

test("the jsonpath: strict, any depth, upload nodes of media only", () => {
  assert.equal(MEDIA_UPLOAD_PATH, 'strict $.** ? (@.type == "upload" && @.relationTo == "media")');
});

test("params: defaults, blank = absent, every accepted value", () => {
  assert.deepEqual(parse(""), { ok: true, params: DEFAULTS });
  assert.deepEqual(parse("sort=&days=%20&min=&page=&limit="), { ok: true, params: DEFAULTS });
  assert.deepEqual(parse("sort=time&days=30&min=1&page=2147483647&limit=48"), {
    ok: true,
    params: { sort: "time", days: 30, minImages: 1, page: 2147483647, limit: 48 },
  });
  assert.deepEqual(parse("sort=quality&days=90&min=50&page=2&limit=1"), {
    ok: true,
    params: { sort: "quality", days: 90, minImages: 50, page: 2, limit: 1 },
  });
});

test("params: a wrong value is refused, never replaced", () => {
  const bad = ["sort=Quality", "sort=-time", "days=31", "days=0", "days=all", "min=0", "min=51", "min=4.5", "min=-4", "min=1e1",
    "page=0", "page=-1", "page=1.5", "page=x", "page=2147483648", "limit=0", "limit=49", "limit=0x10", "limit=%2B5"];
  for (const qs of bad) {
    const r = parse(qs);
    assert.equal(r.ok, false, qs);
    assert.equal(!r.ok && r.reason.startsWith(qs.split("=")[0] as string), true, qs);
  }
});

test("rows: pg strings and numbers; the empty-page row keeps the total; junk rows are skipped", () => {
  const good = { total: "9", id: 5, tenant_id: 2, image_count: "6", sharp_count: "0", first_media_id: "31" };
  assert.deepEqual(mapHubArticleImagesRows([good]), {
    totalDocs: 9,
    rows: [{ id: 5, tenantId: "2", imageCount: 6, sharpCount: 0, firstMediaId: 31 }],
  });
  assert.deepEqual(mapHubArticleImagesRows([{ total: "9", id: null, tenant_id: null, image_count: null, sharp_count: null, first_media_id: null }]), { totalDocs: 9, rows: [] });
  assert.deepEqual(mapHubArticleImagesRows([]), { totalDocs: 0, rows: [] });
  const junk = [{ ...good, id: "x" }, { ...good, tenant_id: undefined }, { ...good, first_media_id: 0 }, {}];
  assert.deepEqual(mapHubArticleImagesRows([good, ...junk]).rows.map((r) => r.id), [5]);
  assert.deepEqual(mapHubArticleImageOrder([{ media_id: 3 }, { media_id: "1" }, { media_id: null }, {}, { media_id: 2 }]), [3, 1, 2]);
});

test("sharp: the SHORT edge decides; a missing dimension is not sharp", () => {
  assert.equal(isSharp(1600, 1067), true);
  assert.equal(isSharp(1000, 1000), true);
  assert.equal(isSharp(999, 4000), false);
  assert.equal(isSharp(1200, 630), false);
  assert.equal(isSharp(null, 2000), false);
  assert.equal(isSharp(2000, null), false);
});

const MEDIA = {
  id: 31, tenant: { readTokens: ["secret"] }, prefix: "alpha", filename: "a.jpg", url: "https://img.example/alpha/a.jpg", mimeType: "image/jpeg",
  filesize: 265000, width: 1600, height: 1067, alt: "A", caption: null, credit: "C",
  sizes: { card: { url: "https://img.example/alpha/a-800x534.jpg", filename: "a-800x534.jpg", width: 800, height: 534 } },
};
const ROW = { id: 5, tenantId: "2", imageCount: 6, sharpCount: 4, firstMediaId: 31 };

test("list item: fresh object with exactly the contract keys; thumb = card, else original, else null", () => {
  const article = { id: 5, title: "T", slug: "t", publishedAt: "2026-12-01T00:00:00.000Z", pillar: { id: 9, slug: "p", title: "P", order: 1 }, body: "never" };
  assert.deepEqual(sanitizeHubArticleImagesItem(ROW, article, MEDIA, "alpha"), {
    id: 5, tenant: { slug: "alpha" }, title: "T", slug: "t", publishedAt: "2026-12-01T00:00:00.000Z", pillar: { slug: "p", title: "P" },
    imageCount: 6, sharpCount: 4, thumb: { url: "https://img.example/alpha/a-800x534.jpg", width: 800, height: 534 },
  });
  const noCard = { ...MEDIA, sizes: { card: { url: null, filename: null, width: null, height: null } } };
  assert.deepEqual(sanitizeHubArticleImagesItem(ROW, {}, noCard, "alpha"), {
    id: 5, tenant: { slug: "alpha" }, title: null, slug: null, publishedAt: null, pillar: null,
    imageCount: 6, sharpCount: 4, thumb: { url: "https://img.example/alpha/a.jpg", width: 1600, height: 1067 },
  });
  assert.equal(sanitizeHubArticleImagesItem(ROW, { pillar: 9 }, undefined, "alpha").thumb, null);
});

test("detail image: the ORIGINAL url and size, card as thumbUrl; no url ⇒ null", () => {
  assert.deepEqual(sanitizeHubArticleImage(MEDIA, 3), {
    position: 3, url: "https://img.example/alpha/a.jpg", thumbUrl: "https://img.example/alpha/a-800x534.jpg", width: 1600, height: 1067,
    filesize: 265000, mimeType: "image/jpeg", alt: "A", caption: null, credit: "C", sharp: true,
  });
  const bare = sanitizeHubArticleImage({ url: "/api/media/file/a.png" }, 1);
  assert.deepEqual([bare?.thumbUrl, bare?.width, bare?.sharp], ["/api/media/file/a.png", null, false]);
  assert.equal(sanitizeHubArticleImage({ ...MEDIA, url: null }, 1), null);
});
