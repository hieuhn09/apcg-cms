/**
 * npm run test:engine-body-images — orchestration of intake body images with fake deps
 * (fake Payload, fake fetch/DNS/measure): no DB, no network.
 */
import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import type { Payload } from "payload";
import { applyIntakeBody, bodyImagesResponse, payloadBodyImagesDeps, runBodyImages, type BodyImagesDeps } from "./intake-body-images-core";
import { bodyImageNodeId } from "./intake-body-images-place";
import { bodyImageMediaName, bodyImageMediaNames, type IntakeBodyImage } from "./intake-body-images";
import type { HeroUploadDeps } from "./engine-hero-upload";

const HOST = "img.example.com";
const ENV = { ENGINE_BODY_IMAGES_TENANTS: "wad", ENGINE_BODY_IMAGES_URL_HOSTS: HOST };
const p = (t: string) => ({ type: "paragraph", version: 1, children: [{ type: "text", version: 1, text: t }] });
const body = (m: number) => ({ root: { type: "root", version: 1, children: Array.from({ length: m }, (_, i) => p(`p${i}`)) } });
const img = (n: number, url = `https://${HOST}/a/${n}.jpg`): IntakeBodyImage => ({ url, credit: `Credit ${n}`, alt: `Alt ${n}` });
const uploads = (b: unknown) => (b as { root: { children: Array<Record<string, unknown>> } }).root.children.filter((n) => n.type === "upload").map((n) => n.value);

let JPEG: Buffer;
before(async () => {
  JPEG = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#fff" } }).jpeg().toBuffer();
});

/** Counting fake deps (no SSRF path; used for gate / k / budget / concurrency logic). */
function fakeDeps(o: { found?: Record<string, { id: number; alt?: string; credit?: string; caption?: string | null }>; fail?: Set<string>; delay?: number; rename?: boolean; updateThrows?: boolean } = {}) {
  const calls = { find: 0, update: 0, upload: 0, inFlight: 0, maxInFlight: 0, updates: [] as unknown[] };
  let nextId = 500;
  const deps: BodyImagesDeps = {
    find: async (names) => {
      calls.find++;
      for (const n of names) if (o.found?.[n]) return o.found[n]!;
      return null;
    },
    update: async (id, data) => {
      calls.update++;
      calls.updates.push([id, data]);
      if (o.updateThrows) throw new Error("x");
    },
    upload: async (i, opt) => {
      calls.upload++;
      calls.inFlight++;
      calls.maxInFlight = Math.max(calls.maxInFlight, calls.inFlight);
      await new Promise((r) => setTimeout(r, o.delay ?? 1));
      calls.inFlight--;
      if (o.fail?.has(i.url)) return { ok: false, code: "fetch_failed", reason: "x" };
      const name = opt.filenameFor("jpeg");
      return { ok: true, id: nextId++, filename: o.rename ? name.replace(".jpeg", "-1.jpeg") : name };
    },
  };
  return { deps, calls };
}

describe("runBodyImages gate (byte-identical off path)", () => {
  it("should call no deps when the tenant is off, the field is absent, or the host list is empty", async () => {
    const b = body(6);
    for (const [env, images, slug] of [
      [{}, [img(1)], "wad"],
      [ENV, [img(1)], "gcv"],
      [ENV, [], "wad"],
      [{ ENGINE_BODY_IMAGES_TENANTS: "wad" }, [img(1)], "wad"],
      [{ ENGINE_BODY_IMAGES_TENANTS: "wad", ENGINE_BODY_IMAGES_URL_HOSTS: " , " }, [img(1)], "wad"],
    ] as const) {
      const { deps, calls } = fakeDeps();
      const r = await runBodyImages({ tenantSlug: slug, body: b, images: [...images], deps, env });
      assert.equal(r.summary, null);
      assert.equal(r.body, b, "same object");
      assert.equal(calls.find + calls.upload + calls.update, 0);
    }
  });
  it("non-Lexical body ⇒ no lookup, no fetch, all trimmed", async () => {
    const { deps, calls } = fakeDeps();
    const r = await runBodyImages({ tenantSlug: "wad", body: { root: {} }, images: [img(1), img(2)], deps, env: ENV });
    assert.equal(calls.find + calls.upload, 0);
    assert.equal(r.summary?.slots, 0);
    assert.deepEqual(r.summary?.dropped.map((d) => d.code), ["trimmed", "trimmed"]);
  });
  it("too few paragraphs (M=1) ⇒ every image still fetched and placed at the end", async () => {
    const { deps } = fakeDeps();
    const r = await runBodyImages({ tenantSlug: "wad", body: body(1), images: [img(1), img(2)], deps, env: ENV });
    assert.equal(r.summary?.slots, 2);
    assert.equal(r.summary?.placed, 2);
    assert.equal(r.summary?.dropped.length, 0);
    const c = (r.body as { root: { children: Array<Record<string, unknown>> } }).root.children;
    assert.deepEqual(c.map((n) => n.type), ["paragraph", "upload", "upload"]);
  });
});

describe("runBodyImages happy path, reuse, k, concurrency", () => {
  it("creates media and places them in array order", async () => {
    const { deps } = fakeDeps();
    const r = await runBodyImages({ tenantSlug: "wad", body: body(8), images: [img(1), img(2), img(3)], deps, env: ENV });
    assert.deepEqual(uploads(r.body), [500, 501, 502]);
    assert.equal(r.summary?.created, 3);
    assert.equal(r.summary?.placed, 3);
  });
  it("should reuse an existing bodyimg Media without fetching and only fill an EMPTY alt/credit (human edits win)", async () => {
    const i1 = img(1);
    const i2 = img(2);
    const i3 = img(3);
    const { deps, calls } = fakeDeps({ found: { [bodyImageMediaNames(i1.url)[1]!]: { id: 9, alt: "", credit: "Edited credit" }, [bodyImageMediaNames(i2.url)[0]!]: { id: 10, alt: "Edited alt", credit: "Edited" }, [bodyImageMediaNames(i3.url)[0]!]: { id: 11, alt: "Alt 3", credit: "Credit 3" } } });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(6), images: [i1, i2, i3], deps, env: ENV });
    assert.equal(calls.upload, 0);
    assert.deepEqual(calls.updates, [[9, { alt: "Alt 1" }]], "non-empty alt/credit are never overwritten");
    assert.deepEqual(uploads(r.body), [9, 10, 11]);
    assert.equal(r.summary?.reused, 3);
    assert.equal(r.summary?.updated, 1);
  });
  it("should fill a reused Media's caption only when it is empty and one was sent (14-12-26)", async () => {
    const withCap = (n: number, caption?: string): IntakeBodyImage => ({ ...img(n), ...(caption !== undefined ? { caption } : {}) });
    const i1 = withCap(1, "Cap 1");
    const i2 = withCap(2, "Cap 2");
    const i3 = withCap(3);
    const { deps, calls } = fakeDeps({ found: {
      [bodyImageMediaNames(i1.url)[0]!]: { id: 9, alt: "A", credit: "C", caption: "" },
      [bodyImageMediaNames(i2.url)[0]!]: { id: 10, alt: "A", credit: "C", caption: "Edited in admin" },
      [bodyImageMediaNames(i3.url)[0]!]: { id: 11, alt: "A", credit: "C", caption: null },
    } });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(6), images: [i1, i2, i3], deps, env: ENV });
    assert.deepEqual(calls.updates, [[9, { caption: "Cap 1" }]], "a non-empty caption is kept; no caption sent ⇒ none written");
    assert.equal(r.summary?.updated, 1);
  });
  it("should pass the caption to a new Media upload only when one was sent", async () => {
    const seen: IntakeBodyImage[] = [];
    const { deps } = fakeDeps();
    const up = deps.upload;
    deps.upload = async (i, o) => { seen.push(i); return up(i, o); };
    await runBodyImages({ tenantSlug: "wad", body: body(6), images: [{ ...img(1), caption: "Cap" }, img(2)], deps, env: ENV });
    assert.deepEqual(seen.map((i) => i.caption), ["Cap", undefined]);
  });
  it("update failure keeps the old id", async () => {
    const i1 = img(1);
    const { deps } = fakeDeps({ updateThrows: true, found: { [bodyImageMediaNames(i1.url)[0]!]: { id: 9, alt: "", credit: "y" } } });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [i1], deps, env: ENV });
    assert.deepEqual(uploads(r.body), [9]);
  });
  it("should record 'renamed' when the created filename differs from the requested name and keep the id", async () => {
    const { deps } = fakeDeps({ rename: true });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps, env: ENV });
    assert.equal(r.summary?.renamed, 1);
    assert.deepEqual(uploads(r.body), [500]);
  });
  it("should fetch all 7 images with ≤ 3 in flight, 1 inline + 6 tail, nothing trimmed, idempotent", async () => {
    const { deps, calls } = fakeDeps({ delay: 5 });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [1, 2, 3, 4, 5, 6, 7].map((n) => img(n)), deps, env: ENV });
    assert.equal(r.summary?.slots, 7);
    assert.equal(calls.upload, 7);
    assert.ok(calls.maxInFlight <= 3);
    assert.equal(r.summary?.placed, 7);
    assert.equal(r.summary?.dropped.length, 0);
    const c = (r.body as { root: { children: Array<Record<string, unknown>> } }).root.children;
    assert.deepEqual(c.map((n) => n.type === "upload" ? "U" : "p").join(""), "ppUppUUUUUU");
    const ids = c.filter((n) => n.type === "upload").map((n) => n.id);
    assert.deepEqual(ids, [0, 1, 2, 3, 4, 5, 6].map(bodyImageNodeId));
    const { deps: d2 } = fakeDeps({ delay: 5 });
    const r2 = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [1, 2, 3, 4, 5, 6, 7].map((n) => img(n)), deps: d2, env: ENV });
    assert.equal(JSON.stringify(r2.body), JSON.stringify(r.body), "same inputs ⇒ identical body");
  });
  it("should spread all 7 images inline for a long body (M=8), no tail", async () => {
    const { deps } = fakeDeps();
    const r = await runBodyImages({ tenantSlug: "wad", body: body(8), images: [1, 2, 3, 4, 5, 6, 7].map((n) => img(n)), deps, env: ENV });
    assert.equal(r.summary?.placed, 7);
    const c = (r.body as { root: { children: Array<Record<string, unknown>> } }).root.children;
    assert.deepEqual(c.map((n) => n.type === "upload" ? "U" : "p").join(""), "pUpUpUpUpUpUpUp");
  });
  it("partial failure: inline from successes first, tail the rest, ids keyed by input index", async () => {
    const fail = new Set([img(2).url, img(5).url]);
    const { deps } = fakeDeps({ fail });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(5), images: [1, 2, 3, 4, 5].map((n) => img(n)), deps, env: ENV });
    assert.equal(r.summary?.placed, 3);
    assert.deepEqual(r.summary?.dropped.map((d) => [d.index, d.code]), [[1, "fetch_failed"], [4, "fetch_failed"]]);
    const c = (r.body as { root: { children: Array<Record<string, unknown>> } }).root.children;
    assert.deepEqual(c.map((n) => n.type === "upload" ? "U" : "p").join(""), "ppUpUppU");
    assert.deepEqual(c.filter((n) => n.type === "upload").map((n) => n.id), [0, 2, 3].map(bodyImageNodeId));
  });
  it("failed images free their slot for the next one; never more than 3 in flight", async () => {
    const fail = new Set([img(1).url, img(2).url]);
    const { deps, calls } = fakeDeps({ fail, delay: 5 });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(12), images: [1, 2, 3, 4, 5, 6, 7].map((n) => img(n)), deps, env: ENV });
    assert.ok(calls.maxInFlight <= 3);
    assert.equal(r.summary?.created, 5);
    assert.equal(uploads(r.body).length, 5);
    assert.deepEqual(r.summary?.dropped.map((d) => [d.index, d.code]), [[0, "fetch_failed"], [1, "fetch_failed"]]);
  });
  it("race: upload_failed then the name is found ⇒ reuse", async () => {
    const i1 = img(1);
    let finds = 0;
    const deps: BodyImagesDeps = {
      find: async () => (finds++ === 0 ? null : { id: 77, alt: "Alt 1", credit: "Credit 1" }),
      update: async () => {},
      upload: async () => ({ ok: false, code: "upload_failed", reason: "unique" }),
    };
    const r = await runBodyImages({ tenantSlug: "wad", body: body(2), images: [i1], deps, env: ENV });
    assert.deepEqual(uploads(r.body), [77]);
  });
  it("should stop starting images once the 12 s budget is spent and record 'budget'", async () => {
    let t = 0;
    const { deps } = fakeDeps();
    const timed: BodyImagesDeps = { ...deps, now: () => t, upload: async (i, o) => { assert.ok(o.timeoutMs <= 6000); t += 7000; return deps.upload(i, o); } };
    const r = await runBodyImages({ tenantSlug: "wad", body: body(14), images: [1, 2, 3, 4, 5, 6, 7].map((n) => img(n)), deps: { ...timed, find: async () => null }, env: { ...ENV } });
    assert.ok((r.summary?.dropped.filter((d) => d.code === "budget").length ?? 0) > 0);
  });
  it("per-image timeout is min(6 s, remaining budget)", async () => {
    const seen: number[] = [];
    const { deps } = fakeDeps();
    for (const [late, expected] of [[0, 6000], [10_000, 2000]] as const) {
      let n = 0;
      seen.length = 0;
      await runBodyImages({
        tenantSlug: "wad", body: body(4), images: [img(1)], env: ENV,
        deps: { ...deps, now: () => (n++ === 0 ? 0 : late), upload: async (i, o) => { seen.push(o.timeoutMs); return deps.upload(i, o); } },
      });
      assert.deepEqual(seen, [expected]);
    }
  });
  it("should return a summary and never throw when any dep throws", async () => {
    const deps: BodyImagesDeps = { find: async () => { throw new Error("db"); }, update: async () => {}, upload: async () => { throw new Error("x"); } };
    const b = body(4);
    const r = await runBodyImages({ tenantSlug: "wad", body: b, images: [img(1)], deps, env: ENV });
    assert.equal(r.body, b);
    assert.equal(r.summary?.dropped[0]?.code, "error");
    const r2 = await runBodyImages({ tenantSlug: "wad", body: b, images: [img(1)], deps: { ...deps, now: () => { throw new Error("clock"); } }, env: ENV });
    assert.equal(r2.body, b);
    assert.ok(r2.summary);
  });
});

/** The real deps over a fake Payload + fake network: exercises validate + strict fetch + create data. */
function realPath(fetchDeps: HeroUploadDeps, opts: { createThrows?: boolean; filenameSuffix?: string } = {}) {
  const creates: Array<Record<string, unknown>> = [];
  const finds: Array<Record<string, unknown>> = [];
  let fetches = 0;
  const payload = {
    find: async (a: Record<string, unknown>) => { finds.push(a); return { docs: [] }; },
    update: async () => ({}),
    create: async (a: Record<string, unknown>) => {
      if (opts.createThrows) throw new Error("db down");
      creates.push(a);
      const f = a.file as { name: string };
      return { id: 900 + creates.length, filename: opts.filenameSuffix ? f.name.replace(".", `${opts.filenameSuffix}.`) : f.name };
    },
    logger: { warn: () => {}, info: () => {}, error: () => {} },
  } as unknown as Payload;
  const wrapped: HeroUploadDeps = {
    resolveHost: fetchDeps.resolveHost ?? (async () => ["93.184.216.34"]),
    measure: fetchDeps.measure,
    fetch: async (u, i) => { fetches++; return (fetchDeps.fetch ?? (async () => new Response(JPEG as unknown as BodyInit, { headers: { "content-type": "image/jpeg" } })))(u, i); },
  };
  return { deps: payloadBodyImagesDeps(payload, 3, "wad", wrapped), creates, finds, fetches: () => fetches };
}

describe("real deps: SSRF + strict fetch", () => {
  it("should create body Media with prefix=tenant slug, alt+credit, no caption, no focal", async () => {
    const rp = realPath({});
    const i1 = img(1);
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [i1], deps: rp.deps, env: ENV });
    assert.equal(rp.creates.length, 1);
    const c = rp.creates[0]!;
    assert.equal(c.collection, "media");
    assert.deepEqual(c.data, { alt: "Alt 1", credit: "Credit 1", prefix: "wad", tenant: 3 });
    assert.equal((c.file as { name: string }).name, bodyImageMediaName(i1.url, "jpeg"));
    assert.equal(r.summary?.renamed, 0);
    const f = rp.finds[0]!;
    assert.equal(f.sort, "id");
    assert.equal(f.limit, 1);
    assert.deepEqual((f.where as { and: unknown[] }).and[1], { filename: { in: bodyImageMediaNames(i1.url) } });
  });
  it("detects a Payload -N rename through the real create path", async () => {
    const rp = realPath({}, { filenameSuffix: "-1" });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps: rp.deps, env: ENV });
    assert.equal(r.summary?.renamed, 1);
    assert.deepEqual(uploads(r.body), [901]);
  });
  it("should drop http://, userinfo, internal, private-IP, off-list hosts without fetching", async () => {
    const env = { ENGINE_BODY_IMAGES_TENANTS: "wad", ENGINE_BODY_IMAGES_URL_HOSTS: `${HOST},localhost,10.0.0.1,*.example.com,metadata.google.internal` };
    for (const url of [
      `http://${HOST}/a.jpg`,
      `https://u:p@${HOST}/a.jpg`,
      "https://localhost/a.jpg",
      "https://metadata.google.internal/a.jpg",
      "https://10.0.0.1/a.jpg",
      "https://other.example.com/a.jpg",
      "https://evil.test/a.jpg",
    ]) {
      const rp = realPath({});
      const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1, url)], deps: rp.deps, env });
      assert.equal(rp.fetches(), 0, url);
      assert.equal(rp.creates.length, 0, url);
      assert.equal(r.summary?.dropped[0]?.code, "invalid_url", url);
      assert.equal(uploads(r.body).length, 0);
    }
  });
  it("drops a host that resolves to a private address, a redirect, a non-image, GIF/SVG", async () => {
    const cases: Array<[HeroUploadDeps, string]> = [
      [{ resolveHost: async () => ["127.0.0.1"] }, "invalid_hero_url"],
      [{ fetch: async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } }) }, "invalid_hero_url"],
      [{ fetch: async () => new Response("<html>", { headers: { "content-type": "text/html" } }) }, "hero_not_an_image"],
      [{ fetch: async () => new Response(Buffer.from("GIF89a....."), { headers: { "content-type": "image/gif" } }) }, "hero_not_an_image"],
      [{ fetch: async () => new Response(Buffer.from("GIF89a....."), { headers: { "content-type": "image/jpeg" } }) }, "hero_not_an_image"],
      [{ fetch: async () => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }) }, "hero_not_an_image"],
      [{ fetch: async () => new Response(null, { status: 404 }) }, "fetch_failed"],
    ];
    for (const [d, code] of cases) {
      const rp = realPath(d);
      const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps: rp.deps, env: ENV });
      assert.equal(r.summary?.dropped[0]?.code, code);
      assert.equal(rp.creates.length, 0);
    }
  });
  it("should reject body images over 5 MB and GIF/SVG", async () => {
    const big = Buffer.concat([JPEG.subarray(0, 3), Buffer.alloc(5 * 1024 * 1024 + 10)]);
    for (const headers of [{ "content-type": "image/jpeg" }, { "content-type": "image/jpeg", "content-length": String(big.length) }] as Array<Record<string, string>>) {
      const rp = realPath({ fetch: async () => new Response(big as unknown as BodyInit, { headers }) });
      const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps: rp.deps, env: ENV });
      assert.equal(r.summary?.dropped[0]?.code, "hero_too_large");
    }
    const rp = realPath({ measure: async () => ({ width: 10_000, height: 10_000 }) });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps: rp.deps, env: ENV });
    assert.equal(r.summary?.dropped[0]?.code, "hero_too_large");
  });
  it("Media create failure drops that image only; others still placed", async () => {
    const rp = realPath({}, { createThrows: true });
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps: rp.deps, env: ENV });
    assert.equal(r.summary?.dropped[0]?.code, "upload_failed");
    let n = 0;
    const rp2 = realPath({ fetch: async () => (n++ === 0 ? new Response(null, { status: 500 }) : new Response(JPEG as unknown as BodyInit, { headers: { "content-type": "image/jpeg" } })) });
    const r2 = await runBodyImages({ tenantSlug: "wad", body: body(6), images: [img(1), img(2)], deps: rp2.deps, env: ENV });
    assert.equal(uploads(r2.body).length, 1);
  });
  it("allowLocal (local probe only) lets http + loopback through", async () => {
    const env = { ...ENV, ENGINE_BODY_IMAGES_URL_HOSTS: "127.0.0.1", ENGINE_BODY_IMAGES_ALLOW_LOCAL: "true" };
    const rp = realPath({});
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1, "http://127.0.0.1:9/a.jpg")], deps: rp.deps, env });
    assert.equal(r.summary?.created, 1);
    const rp2 = realPath({});
    const r2 = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1, "http://127.0.0.1:9/a.jpg")], deps: rp2.deps, env: { ...env, VERCEL_ENV: "preview" } });
    assert.equal(r2.summary?.dropped[0]?.code, "invalid_url");
  });
});

describe("EVL cycle 1 fixes", () => {
  it("I1: a never-resolving dep is cut by the hard deadline: original body, every image 'budget', late completion ignored", async () => {
    const b = body(6);
    let release: (v: null) => void = () => {};
    const deps: BodyImagesDeps = {
      find: () => new Promise((r) => { release = r; }),
      update: async () => {},
      upload: async () => ({ ok: true, id: 1, filename: "x" }),
    };
    const t0 = Date.now();
    const r = await runBodyImages({ tenantSlug: "wad", body: b, images: [img(1), img(2)], deps, env: ENV, deadlineMs: 50 });
    assert.ok(Date.now() - t0 < 2000);
    assert.equal(r.body, b, "original body object");
    assert.equal(r.summary?.placed, 0);
    assert.deepEqual(r.summary?.dropped.map((d) => [d.index, d.code]), [[0, "budget"], [1, "budget"]]);
    const snap = JSON.stringify(r);
    release(null);
    await new Promise((res) => setTimeout(res, 30));
    assert.equal(JSON.stringify(r), snap, "late completion does not mutate the result");
    assert.equal(JSON.stringify(b), JSON.stringify(body(6)), "input body untouched");
  });
  it("I1: the deadline constant is 20 s and a fast run is unaffected by it", async () => {
    const { BODY_IMAGES_HARD_DEADLINE_MS } = await import("./intake-body-images");
    assert.equal(BODY_IMAGES_HARD_DEADLINE_MS, 20_000);
    const { deps } = fakeDeps();
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps, env: ENV });
    assert.equal(r.summary?.placed, 1);
  });
  it("I2: body images are capped at 16 MP (any type) on the real deps", async () => {
    for (const [w, h, ok] of [[5000, 4000, false], [4000, 4000, true]] as const) {
      const rp = realPath({ measure: async () => ({ width: w, height: h }) });
      const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps: rp.deps, env: ENV });
      if (ok) assert.equal(r.summary?.created, 1);
      else assert.equal(r.summary?.dropped[0]?.code, "hero_too_large");
    }
  });
  it("I3: node ids are keyed on the INPUT index (image 1 fails ⇒ images 0 and 2 keep their ids)", async () => {
    const ids = (bd: unknown) => (bd as { root: { children: Array<Record<string, unknown>> } }).root.children.filter((n) => n.type === "upload").map((n) => n.id);
    const full = await runBodyImages({ tenantSlug: "wad", body: body(12), images: [img(1), img(2), img(3)], deps: fakeDeps().deps, env: ENV });
    assert.deepEqual(ids(full.body), [0, 1, 2].map(bodyImageNodeId));
    // refresh where image 1 (index 1) fails transiently
    const partial = await runBodyImages({ tenantSlug: "wad", body: body(12), images: [img(1), img(2), img(3)], deps: fakeDeps({ fail: new Set([img(2).url]) }).deps, env: ENV });
    assert.deepEqual(ids(partial.body), [bodyImageNodeId(0), bodyImageNodeId(2)]);
  });
  it("I3: response summary carries counts and reason codes only (no URL, no free text)", async () => {
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1), img(2), img(3)], deps: fakeDeps({ fail: new Set([img(1).url]) }).deps, env: ENV });
    const resp = bodyImagesResponse(r.summary!);
    assert.deepEqual(resp, { placed: 2, dropped: 1, reasons: { fetch_failed: 1 } });
    assert.ok(!JSON.stringify(resp).includes("http"));
  });
  it("N4: an explicit port other than 443 is refused without fetching; :443 is fine", async () => {
    const rp = realPath({});
    const r = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1, `https://${HOST}:8443/a.jpg`)], deps: rp.deps, env: ENV });
    assert.equal(rp.fetches(), 0);
    assert.equal(r.summary?.dropped[0]?.code, "invalid_url");
    assert.equal(r.summary?.dropped[0]?.reason, "port not allowed");
    const rp2 = realPath({});
    const r2 = await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1, `https://${HOST}:443/a.jpg`)], deps: rp2.deps, env: ENV });
    assert.equal(r2.summary?.created, 1);
  });
  it("N5: tenant on + images + empty host list ⇒ one warn (no URL), nothing called", async () => {
    const saved = { t: process.env.ENGINE_BODY_IMAGES_TENANTS, h: process.env.ENGINE_BODY_IMAGES_URL_HOSTS };
    process.env.ENGINE_BODY_IMAGES_TENANTS = "wad";
    delete process.env.ENGINE_BODY_IMAGES_URL_HOSTS;
    const warns: string[] = [];
    let calls = 0;
    const payload = { find: async () => { calls++; return { docs: [] }; }, create: async () => { calls++; return {}; }, update: async () => { calls++; return {}; }, logger: { warn: (m: string) => warns.push(m), info: () => {}, error: () => {} } } as unknown as Payload;
    try {
      const b = body(4);
      // The route entry point (applyIntakeBody since the marker step); fake converters, so no editor config.
      const converters = { plain: async () => b, inline: async () => (): unknown => { throw new Error("not used"); } };
      const images = [{ ...img(1), rawIndex: 0 }];
      const r = await applyIntakeBody({ payload, tenantId: 3, tenantSlug: "wad", markdown: "p0\n\np1", images, converters });
      assert.equal(r.summary, null);
      assert.equal(r.body, b);
      assert.equal(calls, 0);
      assert.equal(warns.length, 1);
      assert.ok(!warns[0]!.includes("http"));
      const r2 = await applyIntakeBody({ payload, tenantId: 3, tenantSlug: "gcv", markdown: "p0\n\np1", images, converters });
      assert.equal(r2.summary, null);
      assert.equal(warns.length, 1, "no warn for a tenant that is off");
    } finally {
      if (saved.t === undefined) delete process.env.ENGINE_BODY_IMAGES_TENANTS; else process.env.ENGINE_BODY_IMAGES_TENANTS = saved.t;
      if (saved.h === undefined) delete process.env.ENGINE_BODY_IMAGES_URL_HOSTS; else process.env.ENGINE_BODY_IMAGES_URL_HOSTS = saved.h;
    }
  });
  it("N6: a Media create failure is logged with the body-images tag", async () => {
    const warns: string[] = [];
    const payload = { find: async () => ({ docs: [] }), create: async () => { throw new Error("db down"); }, update: async () => ({}), logger: { warn: (m: string) => warns.push(m), info: () => {}, error: () => {} } } as unknown as Payload;
    const deps = payloadBodyImagesDeps(payload, 3, "wad", { resolveHost: async () => ["93.184.216.34"], fetch: async () => new Response(JPEG as unknown as BodyInit, { headers: { "content-type": "image/jpeg" } }) });
    await runBodyImages({ tenantSlug: "wad", body: body(4), images: [img(1)], deps, env: ENV });
    assert.ok(warns.some((w) => w.startsWith("[body-images] media create failed")), warns.join("|"));
  });
});
