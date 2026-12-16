/**
 * Unit tests for ./hub-live-media-meta-pure (hub live edit of a body image's alt / caption /
 * credit; content-engine program published-body-images P2). Node's built-in runner, no DB,
 * no `@payload-config`.
 *
 *   npm run test:hub-live-media
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { HUB_FIELD_CODES } from "./hub-author-limits";
import {
  currentMediaMeta,
  diffMediaMeta,
  fieldsAsMeta,
  HUB_LIVE_MEDIA_META_BODY_KEYS,
  HUB_MEDIA_META_KEYS,
  liveMediaAuthorKeyRefused,
  liveMediaLiveDisabled,
  liveMediaMetaDisabled,
  liveMediaNotFound,
  liveMediaOk,
  mediaConflict,
  mediaMetaMatches,
  mediaMetaWriteData,
  mediaNotInBody,
  normalizeMetaValue,
  parseLiveMediaMetaBody,
  sharedMedia,
} from "./hub-live-media-meta-pure";

type Doc = Record<string, unknown>;

const ACTOR = { email: "ed@example.invalid", role: "editor" };
const META = { alt: "A harbour at dawn", caption: "The old port", credit: "Photo: Jane Roe" };
const good = (o: Doc = {}): Doc => ({ tenant: "gcv", actor: ACTOR, expected: { ...META }, fields: { ...META }, ...o });

const p400 = (raw: unknown) => {
  const r = parseLiveMediaMetaBody(raw);
  assert.equal(r.ok, false, `expected a 400 for ${JSON.stringify(raw)}`);
  if (r.ok) throw new Error("unreachable");
  assert.equal(r.status, 400);
  assert.equal(r.body.status, "bad_request");
  return r.body;
};
const p422 = (raw: unknown): Record<string, string> => {
  const r = parseLiveMediaMetaBody(raw);
  assert.equal(r.ok, false, `expected a 422 for ${JSON.stringify(raw)}`);
  if (r.ok) throw new Error("unreachable");
  assert.equal(r.status, 422);
  assert.equal(r.body.status, "invalid");
  assert.equal(r.body.reason, "one or more fields are invalid");
  const fields = r.body.fields as Record<string, string>;
  for (const c of Object.values(fields)) assert.ok((HUB_FIELD_CODES as readonly string[]).includes(c), `code ${c} ∈ HubFieldCode`);
  return fields;
};
const ok = (raw: unknown) => {
  const r = parseLiveMediaMetaBody(raw);
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
  return r.value;
};

test("body keys: the closed set, in order", () => {
  assert.deepEqual([...HUB_LIVE_MEDIA_META_BODY_KEYS], ["tenant", "actor", "expected", "fields", "confirmShared"]);
  assert.deepEqual([...HUB_MEDIA_META_KEYS], ["alt", "caption", "credit"]);
});

test("a valid body parses; confirmShared defaults to false; tenant trimmed; values trimmed", () => {
  const v = ok(good());
  assert.deepEqual(v, { tenant: "gcv", actor: ACTOR, expected: META, fields: META, confirmShared: false });
  assert.equal(ok(good({ confirmShared: true })).confirmShared, true);
  assert.equal(ok(good({ confirmShared: false })).confirmShared, false);
  assert.equal(ok(good({ tenant: "  gcv " })).tenant, "gcv");
  const t = ok(good({ fields: { alt: "  Alt  ", caption: " Cap ", credit: " Cred " } }));
  assert.deepEqual(t.fields, { alt: "Alt", caption: "Cap", credit: "Cred" });
  // actor id kept (string or number), like the live route.
  assert.deepEqual(ok(good({ actor: { ...ACTOR, id: "u-1" } })).actor, { ...ACTOR, id: "u-1" });
  assert.deepEqual(ok(good({ actor: { ...ACTOR, id: 42 } })).actor, { ...ACTOR, id: 42 });
});

test("unknown / missing keys ⇒ 400 (top level, expected, fields, actor)", () => {
  assert.deepEqual(p400(good({ version: 3 })), { ok: false, status: "bad_request", reason: "unknown field: version", field: "version" });
  for (const k of ["tenant", "actor", "expected", "fields"]) {
    const b = good();
    delete b[k];
    assert.deepEqual(p400(b), { ok: false, status: "bad_request", reason: `${k} is required`, field: k });
  }
  assert.equal(p400(good({ expected: { ...META, focalX: 1 } })).field, "expected.focalX");
  assert.equal(p400(good({ fields: { ...META, title: "x" } })).field, "fields.title");
  for (const k of ["alt", "caption", "credit"]) {
    const e: Doc = { ...META };
    delete e[k];
    assert.deepEqual(p400(good({ expected: e })), { ok: false, status: "bad_request", reason: `expected.${k} is required`, field: `expected.${k}` });
    const f: Doc = { ...META };
    delete f[k];
    assert.equal(p400(good({ fields: f })).field, `fields.${k}`);
  }
  // unknown actor key: the live route's 400 (parsePublishBody).
  const a = p400(good({ actor: { ...ACTOR, name: "x" } }));
  assert.equal(a.reason, "unknown field(s): actor.name");
  // a very long unknown key is cut to 64 characters.
  const long = "k".repeat(200);
  assert.equal(p400(good({ [long]: 1 })).field, "k".repeat(64));
});

test("wrong types ⇒ 400 (body, tenant, expected, fields, values, confirmShared)", () => {
  for (const raw of [null, [], "x", 3, true]) assert.equal(p400(raw).field, "body");
  for (const t of ["", "   ", 3, null, {}]) assert.equal(p400(good({ tenant: t })).field, "tenant");
  for (const x of [null, [], "x", 1]) {
    assert.equal(p400(good({ expected: x })).field, "expected");
    assert.equal(p400(good({ fields: x })).field, "fields");
  }
  for (const v of [1, true, {}, [], undefined]) {
    assert.equal(p400(good({ expected: { ...META, caption: v } })).field, "expected.caption");
    assert.equal(p400(good({ fields: { ...META, credit: v } })).field, "fields.credit");
    assert.equal(p400(good({ fields: { ...META, alt: v } })).field, "fields.alt");
  }
  for (const c of ["true", 1, null, {}]) assert.equal(p400(good({ confirmShared: c })).field, "confirmShared");
});

test("actor field errors ⇒ 422 actor.* (the live route's codes)", () => {
  assert.deepEqual(p422(good({ actor: { email: "nope", role: "editor" } })), { "actor.email": "format" });
  assert.deepEqual(p422(good({ actor: { email: "a@b.co", role: "viewer" } })), { "actor.role": "format" });
  assert.deepEqual(p422(good({ actor: "x" })), { actor: "type" });
  // merged with value errors
  assert.deepEqual(p422(good({ actor: { email: "a@b.co" }, fields: { ...META, alt: "" } })), { "actor.role": "required", alt: "required" });
});

test("alt: blank / null ⇒ required; `]`, CR, LF, C0, bidi ⇒ format; over 300 ⇒ too_long", () => {
  const altCode = (alt: unknown) => p422(good({ fields: { ...META, alt } })).alt;
  assert.equal(altCode(""), "required");
  assert.equal(altCode("   "), "required");
  assert.equal(altCode(null), "required");
  assert.equal(altCode("a]b"), "format");
  assert.equal(altCode("a\rb"), "format");
  assert.equal(altCode("a\nb"), "format");
  assert.equal(altCode("a\u0007b"), "format");
  assert.equal(altCode("a‮b"), "format");
  assert.equal(altCode("a\uD800b"), "format");
  assert.equal(altCode("x".repeat(301)), "too_long");
  assert.equal(ok(good({ fields: { ...META, alt: "x".repeat(300) } })).fields.alt, "x".repeat(300));
  // `]` beats the length.
  assert.equal(altCode("]".repeat(301)), "format");
});

test("caption ≤ 500 and credit ≤ 300; CR/LF ⇒ format; `]` allowed there", () => {
  assert.deepEqual(p422(good({ fields: { ...META, caption: "c".repeat(501) } })), { caption: "too_long" });
  assert.equal(ok(good({ fields: { ...META, caption: "c".repeat(500) } })).fields.caption, "c".repeat(500));
  assert.deepEqual(p422(good({ fields: { ...META, credit: "c".repeat(301) } })), { credit: "too_long" });
  assert.equal(ok(good({ fields: { ...META, credit: "c".repeat(300) } })).fields.credit, "c".repeat(300));
  assert.deepEqual(p422(good({ fields: { ...META, caption: "a\nb" } })), { caption: "format" });
  assert.deepEqual(p422(good({ fields: { ...META, credit: "a\rb" } })), { credit: "format" });
  assert.deepEqual(p422(good({ fields: { ...META, credit: "a‭b" } })), { credit: "format" });
  assert.equal(ok(good({ fields: { ...META, caption: "[x]" } })).fields.caption, "[x]");
  // every field reported at once
  assert.deepEqual(p422(good({ fields: { alt: "", caption: "c".repeat(501), credit: "a\nb" } })), { alt: "required", caption: "too_long", credit: "format" });
});

test("null and blank both clear caption / credit", () => {
  for (const v of [null, "", "   "]) {
    const f = ok(good({ fields: { alt: "Alt", caption: v, credit: v } })).fields;
    assert.deepEqual(f, { alt: "Alt", caption: null, credit: null });
  }
});

test("expected: any string or null, never length-checked (it is what the client read)", () => {
  const v = ok(good({ expected: { alt: null, caption: "x".repeat(900), credit: "" } }));
  assert.deepEqual(v.expected, { alt: null, caption: "x".repeat(900), credit: "" });
});

test("normalizeMetaValue / currentMediaMeta", () => {
  assert.equal(normalizeMetaValue("  a "), "a");
  for (const v of [null, undefined, 3, {}, ""]) assert.equal(normalizeMetaValue(v), "");
  assert.deepEqual(currentMediaMeta({ alt: "A", caption: null, credit: 5 }), { alt: "A", caption: null, credit: null });
  assert.deepEqual(currentMediaMeta(null), { alt: null, caption: null, credit: null });
  // a localized object (locale "all") is not a string ⇒ null.
  assert.deepEqual(currentMediaMeta({ alt: { en: "A" }, caption: "C", credit: "D" }), { alt: null, caption: "C", credit: "D" });
});

test("expected matching: null = blank, trimmed, every key", () => {
  assert.equal(mediaMetaMatches(META, { ...META }), true);
  assert.equal(mediaMetaMatches({ alt: "A", caption: null, credit: "" }, { alt: " A ", caption: "", credit: null }), true);
  assert.equal(mediaMetaMatches({ alt: "A", caption: null, credit: null }, { alt: "A", caption: "x", credit: null }), false);
  assert.equal(mediaMetaMatches({ alt: "A", caption: null, credit: null }, { alt: "B", caption: null, credit: null }), false);
  assert.equal(mediaMetaMatches({ alt: "A", caption: null, credit: "c" }, { alt: "A", caption: null, credit: "C" }), false);
});

test("diff: each key; trim-only change is no change; order alt, caption, credit", () => {
  const cur = { alt: "A", caption: "Cap", credit: "Cred" };
  assert.deepEqual(diffMediaMeta(cur, { alt: "A", caption: "Cap", credit: "Cred" }), []);
  assert.deepEqual(diffMediaMeta({ alt: " A ", caption: "Cap ", credit: " Cred" }, { alt: "A", caption: "Cap", credit: "Cred" }), []);
  assert.deepEqual(diffMediaMeta(cur, { alt: "B", caption: "Cap", credit: "Cred" }), ["alt"]);
  assert.deepEqual(diffMediaMeta(cur, { alt: "A", caption: null, credit: "Cred" }), ["caption"]);
  assert.deepEqual(diffMediaMeta(cur, { alt: "A", caption: "Cap", credit: "New" }), ["credit"]);
  assert.deepEqual(diffMediaMeta(cur, { alt: "B", caption: null, credit: null }), ["alt", "caption", "credit"]);
  // stored null vs cleared ⇒ no change
  assert.deepEqual(diffMediaMeta({ alt: "A", caption: null, credit: "" }, { alt: "A", caption: null, credit: null }), []);
});

test("write data holds only the changed keys; null clears", () => {
  const f = { alt: "B", caption: null, credit: "C" };
  assert.deepEqual(mediaMetaWriteData(f, ["alt"]), { alt: "B" });
  assert.deepEqual(mediaMetaWriteData(f, ["caption", "credit"]), { caption: null, credit: "C" });
  assert.deepEqual(mediaMetaWriteData(f, []), {});
  assert.deepEqual(fieldsAsMeta(f), { alt: "B", caption: null, credit: "C" });
});

test("frozen response bodies", async () => {
  const j = async (r: Response) => [r.status, await r.json()];
  assert.deepEqual(await j(liveMediaAuthorKeyRefused()), [403, { ok: false, status: "forbidden", reason: "author key cannot live-edit" }]);
  assert.deepEqual(await j(liveMediaLiveDisabled()), [403, { ok: false, status: "feature_disabled", reason: "live edit disabled for tenant" }]);
  assert.deepEqual(await j(liveMediaMetaDisabled()), [403, { ok: false, status: "feature_disabled", reason: "live media edit disabled for tenant" }]);
  assert.deepEqual(await j(liveMediaNotFound()), [404, { ok: false, status: "not_found", reason: "media not found for tenant" }]);
  assert.deepEqual(await j(mediaNotInBody()), [422, { ok: false, status: "media_not_in_body" }]);
  assert.deepEqual(await j(mediaConflict({ alt: "A", caption: null, credit: "c" })), [409, { ok: false, status: "media_conflict", current: { alt: "A", caption: null, credit: "c" } }]);
  assert.deepEqual(await j(sharedMedia(2)), [409, { ok: false, status: "shared_media", usage: 2 }]);
  const m = { alt: "A", caption: null, credit: null };
  assert.deepEqual(await j(liveMediaOk({ id: 5, tenant: "gcv", mediaId: 9, changed: ["alt"], usage: 0, media: m })), [
    200,
    { ok: true, id: 5, tenant: "gcv", mediaId: 9, changed: ["alt"], usage: 0, media: m },
  ]);
  // changed: [] ⇒ no `usage` key at all
  const none = (await liveMediaOk({ id: 5, tenant: "gcv", mediaId: 9, changed: [], media: m }).json()) as Doc;
  assert.deepEqual(none, { ok: true, id: 5, tenant: "gcv", mediaId: 9, changed: [], media: m });
  assert.equal("usage" in none, false);
});
