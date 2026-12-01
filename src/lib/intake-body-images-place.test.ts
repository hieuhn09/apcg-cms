/** npm run test:engine-body-images — placement table. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bodyImageNodeId, bodyImageSlots, placeBodyImages, placementPositions } from "./intake-body-images-place";

const p = (t: string) => ({ type: "paragraph", version: 1, children: [{ type: "text", version: 1, text: t }] });
const h = (t: string) => ({ type: "heading", tag: "h2", version: 1, children: [{ type: "text", version: 1, text: t }] });
const list = () => ({ type: "list", version: 1, children: [{ type: "listitem", version: 1, children: [{ type: "text", version: 1, text: "li" }] }] });
const quote = () => ({ type: "quote", version: 1, children: [{ type: "text", version: 1, text: "q" }] });
const root = (children: unknown[]) => ({ root: { type: "root", version: 1, children } });
const kids = (b: unknown) => (b as { root: { children: Array<Record<string, unknown>> } }).root.children;

function check(body: unknown, ids: number[]) {
  const c = kids(body);
  const firstPara = c.findIndex((n) => n.type === "paragraph");
  const uploads = c.map((n, i) => [n, i] as const).filter(([n]) => n.type === "upload");
  for (const [, i] of uploads) {
    assert.ok(i > firstPara, "no image before the first paragraph");
    assert.notEqual(c[i - 1]?.type, "upload", "never adjacent");
    assert.equal(c[i - 1]?.type, "paragraph", "always right after a paragraph");
  }
  assert.deepEqual(uploads.map(([n]) => n.value), ids.slice(0, uploads.length), "array order kept");
  return uploads.length;
}

describe("placeBodyImages", () => {
  for (const m of [0, 1, 2, 3, 4, 5, 8, 12]) {
    for (const n of [1, 3, 7]) {
      it(`should place k=min(N,floor(M/2)) images, never before paragraph 1, never adjacent, input unmutated (M=${m}, N=${n})`, () => {
        const body = root(Array.from({ length: m }, (_, i) => p(`p${i}`)));
        const snap = JSON.stringify(body);
        const ids = Array.from({ length: n }, (_, i) => 100 + i);
        const out = placeBodyImages(body, ids);
        const k = Math.min(n, Math.floor(m / 2));
        assert.equal(bodyImageSlots(body, n), k);
        assert.equal(out.placed, k);
        assert.equal(check(out.body, ids), k);
        assert.equal(JSON.stringify(body), snap, "input not mutated");
        assert.ok(k <= m / 2);
      });
    }
  }
  it("upload nodes have the hub shape and deterministic ids", () => {
    const out = placeBodyImages(root([p("a"), p("b"), p("c"), p("d")]), [7, 8]);
    const ups = kids(out.body).filter((n) => n.type === "upload");
    assert.deepEqual(ups[0], { type: "upload", version: 3, format: "", id: bodyImageNodeId(0), fields: null, relationTo: "media", value: 7 });
    assert.equal(bodyImageNodeId(1), "000000000000000001000001");
    assert.equal(JSON.stringify(placeBodyImages(root([p("a"), p("b"), p("c"), p("d")]), [7, 8]).body), JSON.stringify(out.body));
  });
  it("ignores lists/headings/quotes and empty paragraphs; never inserts inside a list", () => {
    const body = root([h("H"), p("a"), list(), p("b"), quote(), p(""), p("c"), h("H2"), p("d"), list()]);
    const out = placeBodyImages(body, [1, 2, 3]);
    assert.equal(out.placed, 2);
    check(out.body, [1, 2, 3]);
    for (const n of kids(out.body)) if (n.type === "list") assert.ok(!JSON.stringify(n).includes('"upload"'));
  });
  it("empty body, heading-only body, non-lexical input", () => {
    assert.equal(placeBodyImages(root([]), [1]).placed, 0);
    assert.equal(placeBodyImages(root([h("a"), h("b"), h("c")]), [1]).placed, 0);
    assert.equal(placeBodyImages(null, [1]).placed, 0);
    assert.equal(placeBodyImages({ root: {} }, [1]).placed, 0);
    assert.equal(placeBodyImages(root([p("a"), p("b")]), []).placed, 0);
  });
  it("does not put an image next to an existing upload", () => {
    const up = { type: "upload", version: 3, relationTo: "media", value: 9 };
    const out = placeBodyImages(root([p("a"), up, p("b")]), [1]);
    assert.equal(out.placed, 0);
  });
  it("positions are distinct and inside [1, M-1]", () => {
    for (let m = 2; m <= 30; m++) for (let k = 1; k <= Math.floor(m / 2); k++) {
      const ps = placementPositions(m, k);
      assert.equal(ps.length, k);
      assert.equal(new Set(ps).size, k);
      assert.ok(ps.every((x) => x >= 1 && x <= m - 1));
      for (let i = 1; i < ps.length; i++) assert.ok(ps[i]! > ps[i - 1]!);
    }
  });
});
