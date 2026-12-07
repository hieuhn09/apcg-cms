/** npm run test:engine-body-images — placement table. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bodyImageNodeId, bodyImageSlots, inlineImageCount, placeBodyImages, placementPositions } from "./intake-body-images-place";

const p = (t: string) => ({ type: "paragraph", version: 1, children: [{ type: "text", version: 1, text: t }] });
const h = (t: string) => ({ type: "heading", tag: "h2", version: 1, children: [{ type: "text", version: 1, text: t }] });
const list = () => ({ type: "list", version: 1, children: [{ type: "listitem", version: 1, children: [{ type: "text", version: 1, text: "li" }] }] });
const quote = () => ({ type: "quote", version: 1, children: [{ type: "text", version: 1, text: "q" }] });
const root = (children: unknown[]) => ({ root: { type: "root", version: 1, children } });
const kids = (b: unknown) => (b as { root: { children: Array<Record<string, unknown>> } }).root.children;

const types = (b: unknown) => kids(b).map((n) => (n.type === "upload" ? `U${n.value}` : "p")).join(" ");

describe("placeBodyImages (07-12-26 rule: inline 0/1/2 for M<=6, M-1 for M>=7, rest in a tail gallery)", () => {
  const expected: Record<number, string> = {
    0: "U100 U101 U102 U103 U104",
    1: "p U100 U101 U102 U103 U104",
    2: "p p U100 U101 U102 U103 U104",
    3: "p p U100 p U101 U102 U103 U104",
    4: "p p U100 p p U101 U102 U103 U104",
    5: "p p U100 p U101 p p U102 U103 U104",
    6: "p p U100 p p U101 p p U102 U103 U104",
    7: "p U100 p U101 p p U102 p U103 p U104 p",
  };
  for (const m of [0, 1, 2, 3, 4, 5, 6, 7]) {
    it(`should use all 5 images, ${inlineImageCount(m)} inline + rest at the end, input unmutated (M=${m})`, () => {
      const body = root(Array.from({ length: m }, (_, i) => p(`p${i}`)));
      const snap = JSON.stringify(body);
      const ids = [100, 101, 102, 103, 104];
      const out = placeBodyImages(body, ids);
      assert.equal(out.placed, 5);
      assert.equal(bodyImageSlots(body, 5), 5);
      assert.equal(types(out.body), expected[m]);
      assert.equal(JSON.stringify(body), snap, "input not mutated");
      assert.equal(JSON.stringify(placeBodyImages(body, ids).body), JSON.stringify(out.body), "idempotent");
    });
  }
  it("inline count table and slots cap", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(inlineImageCount), [0, 0, 0, 1, 1, 2, 2, 6, 7]);
    assert.equal(bodyImageSlots(root([]), 9), 7);
    assert.equal(bodyImageSlots(null, 3), 0);
  });
  it("long bodies spread every image evenly (M>=7), tail only when images exceed the cap", () => {
    const body = (m: number) => root(Array.from({ length: m }, (_, i) => p(`p${i}`)));
    const ids = (n: number) => Array.from({ length: n }, (_, i) => 100 + i);
    assert.equal(types(placeBodyImages(body(7), ids(2)).body), "p p U100 p p p U101 p p");
    assert.equal(types(placeBodyImages(body(8), ids(7)).body), "p U100 p U101 p U102 p U103 p U104 p U105 p U106 p");
    assert.equal(types(placeBodyImages(body(6), ids(5)).body), "p p U100 p p U101 p p U102 U103 U104");
    assert.equal(types(placeBodyImages(body(3), ids(1)).body), "p p U100 p");
  });
  it("partial set: inline from successes first, tail the rest, ids keyed by input index", () => {
    const out = placeBodyImages(root([p("a"), p("b"), p("c"), p("d"), p("e")]), [10, 30, 40], [0, 2, 3]);
    assert.equal(types(out.body), "p p U10 p U30 p p U40");
    const ups = kids(out.body).filter((n) => n.type === "upload");
    assert.deepEqual(ups.map((n) => n.id), [bodyImageNodeId(0), bodyImageNodeId(2), bodyImageNodeId(3)]);
  });
  it("upload nodes have the hub shape and deterministic ids", () => {
    const out = placeBodyImages(root([p("a"), p("b"), p("c"), p("d")]), [7, 8]);
    const ups = kids(out.body).filter((n) => n.type === "upload");
    assert.deepEqual(ups[0], { type: "upload", version: 3, format: "", id: bodyImageNodeId(0), fields: null, relationTo: "media", value: 7 });
    assert.equal(bodyImageNodeId(1), "000000000000000001000001");
  });
  it("ignores lists/headings/quotes and empty paragraphs; never inserts inside a list", () => {
    const body = root([h("H"), p("a"), list(), p("b"), quote(), p(""), p("c"), h("H2"), p("d"), list()]);
    const out = placeBodyImages(body, [1, 2, 3]);
    assert.equal(out.placed, 3);
    const c = kids(out.body);
    assert.equal(c.slice(-2).map((n) => n.value).join(), "2,3", "tail after the last root child (a list)");
    for (const n of c) if (n.type === "list") assert.ok(!JSON.stringify(n).includes('"upload"'));
  });
  it("empty body, heading-only body, non-lexical input", () => {
    assert.equal(types(placeBodyImages(root([]), [1]).body), "U1");
    assert.equal(placeBodyImages(root([h("a"), h("b")]), [1]).placed, 1);
    assert.equal(placeBodyImages(null, [1]).placed, 0);
    assert.equal(placeBodyImages({ root: {} }, [1]).placed, 0);
    assert.equal(placeBodyImages(root([p("a"), p("b")]), []).placed, 0);
  });
  it("inline image next to an existing upload goes to the tail instead; tail may follow an upload", () => {
    const up = { type: "upload", version: 3, relationTo: "media", value: 9 };
    assert.equal(types(placeBodyImages(root([p("a"), p("b"), up, p("c")]), [1]).body), "p p U9 p U1");
    assert.equal(types(placeBodyImages(root([p("a"), up]), [1]).body), "p U9 U1");
  });
  it("positions are distinct and inside [1, M-1]", () => {
    for (let m = 2; m <= 30; m++) for (let k = 1; k <= m - 1; k++) {
      const ps = placementPositions(m, k);
      assert.equal(ps.length, k);
      assert.equal(new Set(ps).size, k);
      assert.ok(ps.every((x) => x >= 1 && x <= m - 1));
      for (let i = 1; i < ps.length; i++) assert.ok(ps[i]! > ps[i - 1]!);
    }
  });
});
