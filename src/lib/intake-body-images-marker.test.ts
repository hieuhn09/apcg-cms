/**
 * npm run test:engine-body-images — marker mode of the intake body step
 * (pr-inline-body-images P1, plan D3/D4): `buildIntakeBody` with fake deps and the REAL
 * converters (resolved Payload config, no DB connection, no network).
 */
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Payload } from "payload";

// payload.config reads these at import time; no connection is made by the converters.
process.env.DATABASE_URL ??= "postgres://x@127.0.0.1:1/x_no_db";
process.env.PAYLOAD_SECRET ??= "x-placeholder";

import { bodyImagesResponse, buildIntakeBody, intakeBodyConverters, runBodyImages, type BodyImagesDeps, type IntakeBodyConverters } from "./intake-body-images-core";
import { bodyImageMediaNames, parseIntakeBodyImagesIndexed, type IndexedIntakeBodyImage } from "./intake-body-images";
import { cleanIntakeMarkdown } from "./body-image-marker";

const HOST = "img.example.com";
const ENV = { ENGINE_BODY_IMAGES_TENANTS: "wad", ENGINE_BODY_IMAGES_URL_HOSTS: HOST };
const url = (n: number) => `https://${HOST}/a/${n}.jpg`;
const raw = (n: number) => ({ url: url(n), credit: `Credit ${n}`, alt: `Alt ${n}` });
/** Images 1..n as the parser returns them for a clean request (rawIndex = n - 1). */
const imgs = (...ns: number[]): IndexedIntakeBodyImage[] => ns.map((n) => ({ ...raw(n), rawIndex: n - 1 }));
/** Id of a created image: 100 + its URL number (deterministic under concurrency). */
const idOf = (u: string) => 100 + Number(/\/(\d+)\.jpg$/.exec(u)![1]);

type Node = Record<string, unknown>;
const kids = (b: unknown): Node[] => (b as { root: { children: Node[] } }).root.children;
const shape = (b: unknown) => kids(b).map((n) => (n.type === "upload" ? `upload:${String(n.value)}` : n.type === "paragraph" ? `p:${textOf(n)}` : String(n.type)));
/** Link nodes get a fresh generated id on every conversion: blank it to compare two conversions. */
const norm = (b: unknown) => JSON.parse(JSON.stringify(b).replace(/"id":"[0-9a-f]{24}"/g, '"id":"<id>"')) as unknown;
const textOf = (n: Node): string => ((n.children as Node[] | undefined) ?? []).map((c) => (typeof c.text === "string" ? c.text : textOf(c))).join("");

let CONV: IntakeBodyConverters;
before(async () => {
  const config = (await (await import("../../payload.config")).default) as unknown as Payload["config"];
  CONV = intakeBodyConverters({ config } as Payload);
});

function fakeDeps(o: { found?: Record<string, { id: number | string; alt?: string; credit?: string }>; fail?: Set<number>; hang?: Set<number>; ids?: Record<number, number | string> } = {}) {
  const calls = { find: 0, upload: 0, uploaded: [] as number[] };
  const deps: BodyImagesDeps = {
    find: async (names) => {
      calls.find++;
      for (const n of names) if (o.found?.[n]) return o.found[n]!;
      return null;
    },
    update: async () => {},
    upload: async (i, opt) => {
      calls.upload++;
      const n = idOf(i.url) - 100;
      calls.uploaded.push(n);
      if (o.hang?.has(n)) return new Promise(() => {});
      await new Promise((r) => setTimeout(r, 1));
      if (o.fail?.has(n)) return { ok: false, code: "fetch_failed", reason: "x" };
      return { ok: true, id: o.ids?.[n] ?? idOf(i.url), filename: opt.filenameFor("jpeg") };
    },
  };
  return { deps, calls };
}

const run = (markdown: string, images: IndexedIntakeBodyImage[], deps: BodyImagesDeps, extra: { env?: Record<string, string>; converters?: IntakeBodyConverters; tenantSlug?: string; deadlineMs?: number; warn?: (m: string) => void } = {}) =>
  buildIntakeBody({ tenantSlug: extra.tenantSlug ?? "wad", markdown, images, deps, converters: extra.converters ?? CONV, env: extra.env ?? ENV, deadlineMs: extra.deadlineMs, warn: extra.warn });

const MD3 = "A.\n\n![](body-image:2)\n\nB.\n\n![](body-image:1)\n\nC.";

describe("inline placement with the REAL converter (mode inline)", () => {
  it("each image lands exactly at its marker, in marker order, as a media upload node", async () => {
    const { deps, calls } = fakeDeps();
    const r = await run(MD3, imgs(1, 2), deps);
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["p:A.", "upload:102", "p:B.", "upload:101", "p:C."]);
    for (const n of kids(r.body).filter((k) => k.type === "upload")) assert.equal(n.relationTo, "media");
    assert.deepEqual(calls.uploaded, [2, 1], "fetched in marker order");
    assert.equal(r.summary?.placed, 2);
    assert.equal(r.summary?.created, 2);
    assert.deepEqual(r.summary?.dropped, []);
    assert.deepEqual(bodyImagesResponse(r.summary!), { placed: 2, dropped: 0, reasons: {}, mode: "inline" });
    assert.equal(r.text, "A.\n\n\nB.\n\n\nC.");
  });
  it("a fetch failure removes that marker line; the other image keeps its place", async () => {
    const { deps } = fakeDeps({ fail: new Set([2]) });
    const r = await run(MD3, imgs(1, 2), deps);
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["p:A.", "p:B.", "upload:101", "p:C."]);
    assert.deepEqual(r.summary?.dropped, [{ index: 1, code: "fetch_failed", reason: "x" }]);
    assert.deepEqual(bodyImagesResponse(r.summary!), { placed: 1, dropped: 1, reasons: { fetch_failed: 1 }, mode: "inline" });
  });
  it("a duplicate marker keeps the first line only and fetches once", async () => {
    const { deps, calls } = fakeDeps();
    const r = await run("A.\n\n![](body-image:1)\n\nB.\n\n![](body-image:1)\n\nC.", imgs(1), deps);
    assert.deepEqual(shape(r.body), ["p:A.", "upload:101", "p:B.", "p:C."]);
    assert.equal(calls.upload, 1);
  });
  it("orphan / out-of-range / non-numeric keys ⇒ line removed as invalid_item; an image no marker names is not fetched (trimmed)", async () => {
    const { deps, calls } = fakeDeps();
    const md = "A.\n\n![](body-image:4)\n\nB.\n\n![](body-image:x)\n\n![](body-image:0)\n\n![](body-image:2)\n\nC.";
    const r = await run(md, imgs(1, 2, 3), deps);
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["p:A.", "p:B.", "upload:102", "p:C."]);
    assert.deepEqual(calls.uploaded, [2]);
    assert.deepEqual(
      r.summary?.dropped.map((d) => [d.index, d.code]),
      [
        [3, "invalid_item"],
        [-1, "invalid_item"],
        [-1, "invalid_item"],
        [0, "trimmed"],
        [2, "trimmed"],
      ],
    );
    assert.deepEqual(bodyImagesResponse(r.summary!), { placed: 1, dropped: 2, reasons: { invalid_item: 3, trimmed: 2 }, mode: "inline" });
    assert.ok(!JSON.stringify(r.body).includes("body-image"));
  });
  it("index shift: a duplicate URL in the middle and an over-long alt are parser drops; the other markers still map to their RAW index", async () => {
    const request = [raw(1), raw(1), raw(3), { ...raw(4), alt: "a".repeat(201) }, raw(5)];
    const parsed = parseIntakeBodyImagesIndexed(request);
    assert.deepEqual(parsed.map((p) => p.rawIndex), [0, 2, 4]);
    const { deps, calls } = fakeDeps();
    const md = "![](body-image:5)\n\nA.\n\n![](body-image:2)\n\nB.\n\n![](body-image:3)\n\nC.\n\n![](body-image:4)\n\nD.\n\n![](body-image:1)";
    const r = await run(md, parsed, deps);
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["upload:105", "p:A.", "p:B.", "upload:103", "p:C.", "p:D.", "upload:101"]);
    assert.deepEqual(calls.uploaded, [5, 3, 1]);
    assert.deepEqual(r.summary?.dropped.map((d) => [d.index, d.code]), [
      [1, "invalid_item"],
      [3, "invalid_item"],
    ]);
  });
  it("an id reused by filename (no fetch) passes the subset check", async () => {
    const { deps, calls } = fakeDeps({ found: { [bodyImageMediaNames(url(1))[0]!]: { id: 9, alt: "x", credit: "y" } } });
    const r = await run(MD3, imgs(1, 2), deps);
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["p:A.", "upload:102", "p:B.", "upload:9", "p:C."]);
    assert.equal(calls.uploaded.length, 1);
    assert.equal(r.summary?.reused, 1);
  });
  it("an engine cms-media line (any alt) is dropped: only ids this request fetched can be placed", async () => {
    const { deps } = fakeDeps();
    const r = await run("A.\n\n![](cms-media:7)\n\n![x](cms-media:8)\n\n![](body-image:1)\n\nB.", imgs(1), deps);
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["p:A.", "upload:101", "p:B."]);
  });
  it("every marker failing ⇒ inline with no upload, markers gone", async () => {
    const { deps } = fakeDeps({ fail: new Set([1, 2]) });
    const r = await run(MD3, imgs(1, 2), deps);
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["p:A.", "p:B.", "p:C."]);
    assert.equal(r.summary?.placed, 0);
  });
});

describe("outside marker mode (exit b) and requests without markers", () => {
  it("a marker in a fence is not a marker: the old rule runs (mode auto) and the code block loses the line", async () => {
    const { deps } = fakeDeps();
    const r = await run("```\n\n![](body-image:1)\n\n```\n\nB.\n\nC.\n\nD.", imgs(1), deps);
    assert.equal(r.summary?.mode, "auto");
    assert.ok(!JSON.stringify(r.body).includes("body-image"));
    assert.equal(r.text, "```\n\n\n```\n\nB.\n\nC.\n\nD.");
  });
  it("tenant off / empty host list / no images ⇒ summary null, no dep called, markers still stripped", async () => {
    for (const [env, images, slug] of [
      [{}, imgs(1), "wad"],
      [ENV, imgs(1), "gcv"],
      [{ ENGINE_BODY_IMAGES_TENANTS: "wad" }, imgs(1), "wad"],
      [ENV, [], "wad"],
    ] as const) {
      const { deps, calls } = fakeDeps();
      const r = await run(MD3, [...images], deps, { env: { ...env }, tenantSlug: slug });
      assert.equal(r.summary, null);
      assert.equal(calls.find + calls.upload, 0);
      assert.ok(!JSON.stringify(r.body).includes("body-image"));
      assert.deepEqual(r.body, await CONV.plain("A.\n\n\nB.\n\n\nC."));
    }
  });
  it("no marker ⇒ byte-identical to the old path (plain conversion + runBodyImages), mode auto", async () => {
    const md = "A.\n\nB.\n\nC.\n\nD.\n\nE.";
    const a = fakeDeps();
    const r = await run(md, imgs(1, 2), a.deps);
    const b = fakeDeps();
    const old = await runBodyImages({ tenantSlug: "wad", body: await CONV.plain(md), images: imgs(1, 2), deps: b.deps, env: ENV });
    assert.deepEqual(r.body, old.body);
    assert.deepEqual(r.summary, { ...old.summary!, mode: "auto" });
    assert.equal(r.text, md);
    assert.deepEqual(bodyImagesResponse(r.summary!), { placed: 2, dropped: 0, reasons: {}, mode: "auto" });
  });
  it("no marker and no images ⇒ exactly markdownToLexical(md), summary null", async () => {
    const md = "# T\n\nA *b* [c](https://x.test).\n\n![a](https://x.test/i.png)";
    const { deps } = fakeDeps();
    const r = await run(md, [], deps);
    assert.equal(r.summary, null);
    assert.deepEqual(norm(r.body), norm(await CONV.plain(md)));
    assert.equal(r.text, md);
  });
});

describe("exits a and d", () => {
  it("(a) deadline: the unresolved marker is removed (budget), finished ones stay inline", async () => {
    const { deps } = fakeDeps({ hang: new Set([2]) });
    const r = await run(MD3, imgs(1, 2), deps, { deadlineMs: 80 });
    assert.equal(r.summary?.mode, "inline");
    assert.deepEqual(shape(r.body), ["p:A.", "p:B.", "upload:101", "p:C."]);
    assert.deepEqual(r.summary?.dropped, [{ index: 1, code: "budget" }]);
  });
  it("(d) the inline converter throws ⇒ fallback: plain conversion + old rule with the ids already fetched (no refetch), one warn without URL", async () => {
    const { deps, calls } = fakeDeps();
    const warns: string[] = [];
    const converters: IntakeBodyConverters = { plain: CONV.plain, inline: async () => () => { throw new Error("boom"); } };
    const r = await run(MD3, imgs(1, 2), deps, { converters, warn: (m) => warns.push(m) });
    assert.equal(r.summary?.mode, "fallback");
    assert.equal(calls.upload, 2, "no refetch");
    const ups = shape(r.body).filter((s) => s.startsWith("upload:"));
    assert.deepEqual(ups.sort(), ["upload:101", "upload:102"]);
    assert.equal(r.summary?.placed, 2);
    assert.ok(!JSON.stringify(r.body).includes("body-image"));
    assert.equal(warns.length, 1);
    assert.match(warns[0]!, /inline placement failed \(convert\)/);
    assert.ok(!warns[0]!.includes("https://"));
    assert.deepEqual(bodyImagesResponse(r.summary!), { placed: 2, dropped: 0, reasons: {}, mode: "fallback" });
  });
  it("(d) the editor config fails to build ⇒ fallback", async () => {
    const { deps } = fakeDeps();
    const converters: IntakeBodyConverters = { plain: CONV.plain, inline: () => Promise.reject(new Error("cfg")) };
    const r = await run(MD3, imgs(1, 2), deps, { converters, warn: () => {} });
    assert.equal(r.summary?.mode, "fallback");
    assert.equal(r.summary?.placed, 2);
  });
  it("(d) subset check: a tree holding an upload id this request did not fetch ⇒ fallback", async () => {
    const { deps } = fakeDeps();
    const rogue = { root: { type: "root", version: 1, children: [{ type: "upload", relationTo: "media", value: 999, version: 3, fields: null, format: "" }] } };
    const converters: IntakeBodyConverters = { plain: CONV.plain, inline: async () => () => rogue };
    const warns: string[] = [];
    const r = await run(MD3, imgs(1, 2), deps, { converters, warn: (m) => warns.push(m) });
    assert.equal(r.summary?.mode, "fallback");
    assert.match(warns[0]!, /\(ids\)/);
    assert.ok(!shape(r.body).includes("upload:999"));
  });
  it("(d) a non-canonical media id cannot become a token ⇒ fallback, id still placed by the old rule", async () => {
    const { deps } = fakeDeps({ ids: { 1: "abc" } });
    const warns: string[] = [];
    const r = await run(MD3, imgs(1, 2), deps, { warn: (m) => warns.push(m) });
    assert.equal(r.summary?.mode, "fallback");
    assert.match(warns[0]!, /\(id\)/);
    assert.deepEqual(shape(r.body).filter((s) => s.startsWith("upload:")).sort(), ["upload:102", "upload:abc"]);
  });
  it("(d) a legacy `![media:N]()` line would add an upload the count check rejects ⇒ fallback with the REAL converter", async () => {
    const { deps } = fakeDeps();
    const r = await run("A.\n\n![media:5]()\n\n![](body-image:1)\n\nB.", imgs(1), deps, { warn: () => {} });
    assert.equal(r.summary?.mode, "fallback");
  });
});

describe("readMin and translation read the stripped text", () => {
  it("result.text is the cleaned Markdown (markers, engine tokens and loose scheme text removed)", async () => {
    const md = "One two.\n\n![](body-image:1)\n\n![](cms-media:4)\n\nThree body-image:9.";
    const { deps } = fakeDeps();
    const r = await run(md, imgs(1), deps);
    assert.equal(r.text, cleanIntakeMarkdown(md));
    assert.equal(r.text.split(/\s+/).filter(Boolean).length, 3);
  });
  it("routes: intake readMin uses the stripped text, refresh decides the body lock before any fetch, translation strips", () => {
    const intake = readFileSync(new URL("../app/api/engine/intake/route.ts", import.meta.url), "utf8");
    assert.ok(intake.includes("readMin: estimateReadMin(bodyStep.text)"));
    assert.ok(/const bodyStep = locked\.has\("body"\)\s+\?\s+null\s+:\s+await applyIntakeBody\(/.test(intake));
    assert.ok(intake.indexOf("const bodyStep = locked.has") < intake.indexOf("const candidates"), "lock decided before the candidates (and any fetch)");
    assert.ok(!intake.includes("markdownToLexical"), "every intake conversion goes through applyIntakeBody");
    const translation = readFileSync(new URL("../app/api/engine/translation/route.ts", import.meta.url), "utf8");
    assert.ok(translation.includes("markdownToLexical(payload, cleanIntakeMarkdown(fields.body_markdown))"));
  });
});
