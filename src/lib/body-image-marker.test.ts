/**
 * npm run test:engine-body-images — the intake body-image marker scanner
 * (pr-inline-body-images P1, plan D3/D4/§5.1). Pure: no DB, no network.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BODY_IMAGE_MARKER_RE, cleanIntakeMarkdown, scanIntakeMarkdown, stripLooseBodyImageText } from "./body-image-marker";
import { findMediaTokenLines } from "./hub-author-media-token";

const keys = (md: string) => scanIntakeMarkdown(md).markers.map((m) => m.key);

describe("marker regex (§5.1)", () => {
  it("is a whole-line match without the m flag; key [A-Za-z0-9_-]{1,64}", () => {
    assert.equal(BODY_IMAGE_MARKER_RE.flags, "");
    assert.ok(BODY_IMAGE_MARKER_RE.test("![](body-image:1)"));
    assert.ok(BODY_IMAGE_MARKER_RE.test(`![](body-image:${"a".repeat(64)})`));
    for (const bad of [
      `![](body-image:${"a".repeat(65)})`,
      "![](body-image:)",
      "![x](body-image:1)",
      " ![](body-image:1)",
      "![](body-image:1) ",
      "![](body-image:1)\n",
      "![](body-image:1 \"t\")",
      "![](body-image:a.b)",
      "x\n![](body-image:1)",
    ]) {
      assert.equal(BODY_IMAGE_MARKER_RE.test(bad), false, JSON.stringify(bad));
    }
  });
});

describe("valid markers", () => {
  it("standalone lines at the start, middle and end are found in body order with their line index", () => {
    const md = "![](body-image:2)\n\nA.\n\n![](body-image:1)\n\nB.\n\n![](body-image:3)";
    const s = scanIntakeMarkdown(md);
    assert.deepEqual(s.markers, [
      { line: 0, key: "2" },
      { line: 4, key: "1" },
      { line: 8, key: "3" },
    ]);
    assert.equal(s.text, "\nA.\n\n\nB.\n");
  });
  it("render puts the replacement on the marker line; no entry ⇒ the line is removed", () => {
    const md = "A.\n\n![](body-image:1)\n\nB.\n\n![](body-image:2)\n\nC.";
    const s = scanIntakeMarkdown(md);
    assert.equal(s.render(new Map([[2, "![](cms-media:7)"]])), "A.\n\n![](cms-media:7)\n\nB.\n\n\nC.");
    assert.equal(s.render(new Map()), s.text);
    assert.equal(s.text, "A.\n\n\nB.\n\n\nC.");
  });
  it("a duplicate key keeps the FIRST occurrence; every later line is removed", () => {
    const s = scanIntakeMarkdown("A.\n\n![](body-image:1)\n\nB.\n\n![](body-image:1)\n\nC.");
    assert.deepEqual(s.markers, [{ line: 2, key: "1" }]);
    assert.equal(s.render(new Map([[2, "T"], [6, "U"]])), "A.\n\nT\n\nB.\n\n\nC.");
  });
  it("a neighbour that is not strictly empty (text, spaces, \\r) ⇒ not a marker, line still removed", () => {
    for (const md of ["A.\n![](body-image:1)\n\nB.", "A.\n\n![](body-image:1)\nB.", "A.\n \n![](body-image:1)\n\nB.", "A.\r\n\r\n![](body-image:1)\r\n\r\nB."]) {
      const s = scanIntakeMarkdown(md);
      assert.deepEqual(s.markers, [], JSON.stringify(md));
      assert.ok(!s.text.includes("body-image:"), JSON.stringify(md));
    }
  });
  it("a \\r at the end of the marker line itself ⇒ not a marker (split on \\n only), text removed", () => {
    const s = scanIntakeMarkdown("A.\n\n![](body-image:1)\r\n\nB.");
    assert.deepEqual(s.markers, []);
    assert.equal(s.text, "A.\n\n\nB.");
  });
  it("two markers separated by one blank line are both valid", () => {
    assert.deepEqual(keys("A.\n\n![](body-image:1)\n\n![](body-image:2)\n\nB."), ["1", "2"]);
  });
  it("adjacent marker lines are not standalone ⇒ neither is valid", () => {
    assert.deepEqual(keys("A.\n\n![](body-image:1)\n![](body-image:2)\n\nB."), []);
  });
  it("the whole body being one marker is valid", () => {
    assert.deepEqual(keys("![](body-image:1)"), ["1"]);
  });
});

describe("fences (same rule as findMediaTokenLines)", () => {
  // The cms-media fence vectors of hub-author-media-token.test.ts, scheme swapped.
  const vectors = [
    "```\n\n![](cms-media:5)\n\n```",
    "~~~\n![](cms-media:5)\n~~~",
    "```\nx\n```\n\n![](cms-media:9)",
    "````\n```\n\n![](cms-media:5)\n\n```\n````",
    "```\nx\n`````\n\n![](cms-media:5)",
    "~~~~\nx\n~~~\n\n![](cms-media:5)",
    "```\nx\n``` y\n\n![](cms-media:5)",
    "``` a`b\n\n![](cms-media:5)",
    "```\n\n![](cms-media:5)",
    "```\r\n\n![](cms-media:5)",
    "~~~ a \n\n![](cms-media:5)",
    "```\n\n```\r\n\n![](cms-media:5)",
    "A.\n\n![](cms-media:3)",
  ];
  for (const md of vectors) {
    it(`parity: ${JSON.stringify(md)}`, () => {
      assert.deepEqual(keys(md.replace(/cms-media:/g, "body-image:")), findMediaTokenLines(md).map((t) => t.id));
    });
  }
  it("a marker inside a fence is removed from the code block (never kept as text)", () => {
    const s = scanIntakeMarkdown("```\n\n![](body-image:1)\n\n```\n\nB.");
    assert.deepEqual(s.markers, []);
    assert.equal(s.text, "```\n\n\n```\n\nB.");
  });
  it("fences are tracked on the CLEANED lines, so a valid marker is outside a fence in the output too", () => {
    // Raw "``` body-image:x" is not a closer; cleaned "``` " is, and that is what the output holds.
    const s = scanIntakeMarkdown("```\nx\n``` body-image:x\n\n![](body-image:1)\n\nB.");
    assert.deepEqual(s.markers.map((m) => m.key), ["1"]);
    const out = s.render(new Map([[s.markers[0]!.line, "![](cms-media:7)"]]));
    assert.deepEqual(findMediaTokenLines(out).map((t) => t.id), ["7"]);
  });
  it("a loose scheme line removed by the strip never separates a marker from its blank neighbour", () => {
    assert.deepEqual(keys("A.\n\nbody-image:x\n\n![](body-image:1)\n\nB."), ["1"]);
  });
});

describe("always-strip (marker mode or not)", () => {
  it("every MEDIA_TOKEN_RE line is removed, whatever the alt", () => {
    const s = scanIntakeMarkdown("A.\n\n![](cms-media:5)\n\n![any alt](cms-media:6)\n\nB. ![](cms-media:7) stays text\n\n![](cms-media:0)");
    assert.equal(s.text, "A.\n\n\n\nB. ![](cms-media:7) stays text\n\n![](cms-media:0)");
    assert.deepEqual(findMediaTokenLines(s.text), []);
  });
  it("inline images / links to the scheme and the bare scheme are removed from a line", () => {
    assert.equal(stripLooseBodyImageText("See ![x](body-image:1) and [y]( <body-image:2>) or body-image:3, done."), "See  and  or  done.");
    assert.equal(stripLooseBodyImageText("no scheme here"), "no scheme here");
  });
  it("a line left blank by the strip is removed; strictly empty lines are kept", () => {
    assert.equal(cleanIntakeMarkdown("A.\n\n![x](body-image:1)\n\n  body-image:2  \n\nB."), "A.\n\n\n\nB.");
  });
  it("a marker-shaped line that is not valid is removed, never kept as an image", () => {
    assert.equal(cleanIntakeMarkdown("A.\n![](body-image:1)\nB."), "A.\nB.");
  });
  it("a body without either scheme is returned unchanged (same string, no split)", () => {
    const md = "A.\n\n![a](https://x.test/i.png)\r\n\nB.";
    const s = scanIntakeMarkdown(md);
    assert.equal(s.text, md);
    assert.equal(s.render(new Map([[0, "x"]])), md);
    assert.deepEqual(s.markers, []);
  });
  it("readMin input: words of markers and tokens are not in the cleaned text", () => {
    const t = cleanIntakeMarkdown("One two.\n\n![](body-image:1)\n\n![](cms-media:9)\n\nThree body-image:4.");
    assert.equal(t.split(/\s+/).filter(Boolean).length, 3);
  });
});

describe("linear time", () => {
  it("long hostile lines scan in < 200 ms", () => {
    const lines = [
      "![" + "[".repeat(100_000),
      "![x](" + "body-image:".repeat(10_000),
      "[" + "a".repeat(100_000) + "](body-image:1",
      "`".repeat(100_000) + " ",
      "body-image:" + "x".repeat(100_000),
    ];
    for (const l of lines) {
      const t0 = performance.now();
      scanIntakeMarkdown(`${l}\n\n![](body-image:1)\n\n${l}`);
      const ms = performance.now() - t0;
      assert.ok(ms < 200, `${ms} ms`);
    }
  });
  it("10,000 markers scan in < 500 ms", () => {
    const md = Array.from({ length: 10_000 }, (_, i) => `![](body-image:${i + 1})`).join("\n\n");
    const t0 = performance.now();
    assert.equal(scanIntakeMarkdown(md).markers.length, 10_000);
    assert.ok(performance.now() - t0 < 500);
  });
});
