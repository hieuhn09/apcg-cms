/** npm run test:engine-body-images — parse + deterministic names. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { BODY_IMAGES_MAX, bodyImageHash, bodyImageMediaName, bodyImageMediaNames, parseIntakeBodyImages } from "./intake-body-images";

const ok = (n: number) => ({ url: `https://h.example/${n}.jpg`, credit: `C${n}`, alt: `A${n}` });

describe("parseIntakeBodyImages", () => {
  it("returns [] for non-arrays", () => {
    for (const v of [undefined, null, "x", 1, {}, { url: "https://a/b" }]) assert.deepEqual(parseIntakeBodyImages(v), []);
    assert.deepEqual(parseIntakeBodyImages([]), []);
  });
  it("should parse bodyImages: drop malformed items, dedupe URL, cap at 7", () => {
    const input = [
      ok(1),
      null,
      "https://x/y.jpg",
      [ok(2)],
      { url: "ftp://h/x.jpg", credit: "c", alt: "a" },
      { url: "not a url", credit: "c", alt: "a" },
      { url: "https://h/x.jpg", credit: "  ", alt: "a" },
      { url: "https://h/x.jpg", credit: "c" },
      { url: "https://h/x.jpg", credit: "c".repeat(301), alt: "a" },
      { url: "https://h/x.jpg", credit: "c", alt: "a".repeat(201) },
      { url: "https://h/" + "x".repeat(2050), credit: "c", alt: "a" },
      ok(1),
      ...[2, 3, 4, 5, 6, 7, 8, 9].map(ok),
    ];
    const out = parseIntakeBodyImages(input);
    assert.equal(out.length, BODY_IMAGES_MAX);
    assert.deepEqual(out.map((i) => i.url), [1, 2, 3, 4, 5, 6, 7].map((n) => `https://h.example/${n}.jpg`));
  });
  it("trims credit/alt/url and accepts http (blocked later unless allowLocal)", () => {
    assert.deepEqual(parseIntakeBodyImages([{ url: " http://h/a.png ", credit: " Photo X ", alt: " a cat " }]), [{ url: "http://h/a.png", credit: "Photo X", alt: "a cat" }]);
  });
});

describe("body image names", () => {
  it("is sha256(trimmed url) 32 hex, 3 exts, never jpg", () => {
    const h = createHash("sha256").update("https://a/b.jpg").digest("hex").slice(0, 32);
    assert.equal(bodyImageHash(" https://a/b.jpg "), h);
    assert.equal(bodyImageMediaName("https://a/b.jpg", "jpeg"), `bodyimg-${h}.jpeg`);
    assert.deepEqual(bodyImageMediaNames("https://a/b.jpg"), [`bodyimg-${h}.jpeg`, `bodyimg-${h}.png`, `bodyimg-${h}.webp`]);
    assert.ok(!bodyImageMediaNames("https://a/b.jpg").some((n) => n.endsWith(".jpg")));
    assert.notEqual(bodyImageHash("https://a/b.jpg"), bodyImageHash("https://a/c.jpg"));
  });
});
