/**
 * Unit tests for ./hub-media-usage (hub live media-meta route, content-engine program
 * published-body-images P2). No database: the statement is rendered with drizzle's own
 * Postgres dialect (the same rendering the adapter does) and inspected.
 *
 *   npm run test:hub-live-media
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PgDialect } from "drizzle-orm/pg-core";

import { buildMediaUsageQuery, MEDIA_UPLOAD_NODE_PATH, mediaUsageOf, mediaUsageVars } from "./hub-media-usage";

const TENANT = 731;
const MEDIA = 48213;
const ARTICLE = 90417;

function render() {
  const q = buildMediaUsageQuery({ tenantId: TENANT, mediaId: MEDIA, excludeArticleId: ARTICLE });
  return new PgDialect().sqlToQuery(q as never);
}
/** The statement text with runs of whitespace folded to one space. */
const flat = (s: string) => s.replace(/\s+/g, " ").trim();

test("one statement; every value is a bound parameter, in order", () => {
  const r = render();
  const vars = mediaUsageVars(MEDIA);
  assert.deepEqual(r.params, [TENANT, ARTICLE, MEDIA, MEDIA_UPLOAD_NODE_PATH, vars, TENANT, MEDIA, MEDIA_UPLOAD_NODE_PATH, vars]);
  assert.deepEqual(JSON.parse(vars), { n: MEDIA, s: String(MEDIA) });
  // ONE statement (no `;` separator), placeholders $1..$9 each used once.
  assert.equal(r.sql.includes(";"), false);
  for (let i = 1; i <= 9; i++) assert.equal(r.sql.split(`$${i}`).length - 1, 1, `$${i} once`);
  assert.equal(/\$10\b/.test(r.sql), false);
});

test("no interpolated value: ids, tenant and the words of the jsonpath are not in the SQL text", () => {
  const s = render().sql;
  for (const v of [String(TENANT), String(MEDIA), String(ARTICLE), "upload", "media\"", "strict $.**"]) {
    assert.equal(s.includes(v), false, `${v} must not appear in the SQL text`);
  }
  // No quoted literal at all in the statement.
  assert.equal(/'/.test(s), false);
});

test("tenant filter on every branch; latest = true; the four branches", () => {
  const s = flat(render().sql);
  assert.match(s, /^SELECT count\(\*\) AS uses FROM articles a WHERE a\.tenant_id = \$1 AND a\.id <> \$2 AND \(/);
  // hero (main row)
  assert.match(s, /a\.hero_image_id = \$3/);
  // published body, any locale (no `_locale` filter)
  assert.match(s, /EXISTS \( SELECT 1 FROM articles_locales al WHERE al\._parent_id = a\.id AND jsonb_path_exists\(al\.body, \$4::jsonpath, \$5::jsonb, true\) \)/);
  assert.equal(/_locale\b/.test(s), false);
  // latest version, same tenant: hero OR body
  assert.match(s, /FROM _articles_v v WHERE v\.parent_id = a\.id AND v\.latest = true AND v\.version_tenant_id = \$6 AND \( v\.version_hero_image_id = \$7 OR EXISTS \( SELECT 1 FROM _articles_v_locales vl WHERE vl\._parent_id = v\.id AND jsonb_path_exists\(vl\.version_body, \$8::jsonpath, \$9::jsonb, true\) \) \)/);
  // the branches are ORed under the tenant + exclusion filter of the article
  assert.equal(s.split(" OR ").length - 1, 3);
});

test("the jsonpath: strict, any depth, upload node of media, number OR digit string", () => {
  assert.equal(MEDIA_UPLOAD_NODE_PATH, 'strict $.** ? (@.type == "upload" && @.relationTo == "media" && (@.value == $n || @.value == $s))');
  assert.deepEqual(JSON.parse(mediaUsageVars(7)), { n: 7, s: "7" });
});

test("mediaUsageOf: bigint string, number, null, empty ⇒ 0", () => {
  assert.equal(mediaUsageOf([{ uses: "2" }]), 2);
  assert.equal(mediaUsageOf([{ uses: 3 }]), 3);
  assert.equal(mediaUsageOf([{ uses: "0" }]), 0);
  assert.equal(mediaUsageOf([{ uses: null }]), 0);
  assert.equal(mediaUsageOf([{ uses: "" }]), 0);
  assert.equal(mediaUsageOf([{ uses: "x" }]), 0);
  assert.equal(mediaUsageOf([]), 0);
  assert.equal(mediaUsageOf(null), 0);
  assert.equal(mediaUsageOf(undefined), 0);
});
