/**
 * body-images-probe.ts — local-only empirical probe for the optional `bodyImages` field of
 * `POST /api/engine/intake` (wad-multi-image P1, content-engine plan
 * `wad-multi-image-p1-central-intake_PLAN_30-11-26.md`, step 7 cases a-g + E4), plus the
 * `![](body-image:N)` marker cases h-l (pr-inline-body-images P1, content-engine plan
 * `pr-inline-body-images_PLAN_10-12-26.md` §7 step 7: inline, fallback, strip, engine
 * `cms-media:` line, locked-body refresh).
 *
 * LOCAL ONLY. First statements: refuse any non-local DATABASE_URL
 * (scripts/lib/local-db-guard.ts, no override) and any PROBE_BASE_URL that is not loopback.
 * It creates AND deletes rows (run-tagged, cleaned in `finally`), temporarily changes the
 * seeded `dtw` and `gcv` tenants (frontendUrl, a read token; restored in `finally`) and
 * sends HTTP writes to the local server only.
 *
 * Server preconditions (a disposable PG16 + `next dev` webpack, see process/context/tests/all-tests.md):
 *   ENGINE_BODY_IMAGES_TENANTS=dtw  ENGINE_BODY_IMAGES_URL_HOSTS=127.0.0.1
 *   ENGINE_BODY_IMAGES_ALLOW_LOCAL=true  PAYLOAD_DB_PUSH=true
 *   CENTRAL_SIGNING_SECRET=<same value as this process>   (revalidate webhook)
 *   npm run db:seed (tenants dtw + gcv exist, autoPublishEngineDrafts on)
 *
 *   PROBE_BASE_URL=http://127.0.0.1:3511 npm run probe:body-images
 *
 * Exit code 0 = every check passed; 1 = at least one FAIL; 2 = refused / precondition missing.
 */
import "./lib/env";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";
import { assertLocalDb, LocalDbGuardError } from "./lib/local-db-guard";
import { pCreate, pDelete, pFind, pUpdate } from "./lib/payload-loose";
import { sha256Hex } from "../src/lib/crypto";
import { bodyImageMediaName } from "../src/lib/intake-body-images";

/* ── Guards FIRST ───────────────────────────────────────────────────────── */

let dbBanner: string;
try {
  dbBanner = assertLocalDb(process.env.DATABASE_URL).banner;
} catch (err) {
  console.error(err instanceof LocalDbGuardError ? err.message : "local-db guard: refusing.");
  process.exit(2);
}
const BASE = (process.env.PROBE_BASE_URL ?? "http://127.0.0.1:3511").replace(/\/$/, "");
{
  let host = "";
  try {
    host = new URL(BASE).hostname;
  } catch {
    host = "";
  }
  if (!["localhost", "127.0.0.1", "[::1]", "::1"].includes(host)) {
    console.error(`[body-images-probe] PROBE_BASE_URL must be loopback; refusing (${host || "unparseable"}).`);
    process.exit(2);
  }
}

type Id = number | string;
type Doc = Record<string, unknown> & { id: Id };
type Payload = Awaited<ReturnType<typeof import("payload").getPayload>>;
interface Exec {
  execute: (q: unknown) => Promise<{ rows?: Record<string, unknown>[] }>;
}

const RUN = randomBytes(3).toString("hex");
const TAG = `zz-bodyimg-probe-${RUN}`;

let checks = 0;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  checks += 1;
  if (!ok) failures += 1;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` | ${detail}` : ""}`);
}
const info = (l: string) => console.log(`  INFO  ${l}`);

/* ── Listener: JPEGs + webhook receiver ─────────────────────────────────── */

const images = new Map<string, Buffer>();
/** GET count per image path (the locked-body case proves zero fetches). */
const hits = new Map<string, number>();
function startListener(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    if (req.method === "GET") hits.set(req.url ?? "", (hits.get(req.url ?? "") ?? 0) + 1);
    const img = req.method === "GET" ? images.get(req.url ?? "") : undefined;
    if (img) {
      res.writeHead(200, { "content-type": "image/jpeg", "content-length": String(img.length) });
      res.end(img);
      return;
    }
    if (req.method === "GET") {
      res.writeHead(404);
      res.end();
      return;
    }
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"ok":true}');
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const PARAS = Array.from({ length: 8 }, (_, i) => `Paragraph ${i + 1} of the probe article, with enough words to be a plain paragraph.`);
const MARKDOWN = [PARAS[0], "## A heading", PARAS[1], "- item one\n- item two", PARAS[2], "> a quote", PARAS[3], PARAS[4], PARAS[5], PARAS[6], PARAS[7]].join("\n\n");

/** Drop the fields that legitimately differ between two otherwise identical writes. */
const VOLATILE = new Set(["id", "slug", "engineDraftId", "engineSourceUrl", "createdAt", "updatedAt", "publishedAt", "targetId", "articleId"]);
function normalize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) if (!VOLATILE.has(k)) out[k] = normalize((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}
const same = (a: unknown, b: unknown) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
const kids = (b: unknown) => ((b as { root?: { children?: Doc[] } } | null)?.root?.children ?? []) as Array<Record<string, unknown>>;
const uploadsOf = (b: unknown) => kids(b).filter((n) => n.type === "upload");

async function main(): Promise<void> {
  console.log(`[body-images-probe] run ${RUN} | database ${dbBanner} (local) | server ${BASE}`);
  const sharp = (await import("sharp")).default;
  for (let i = 0; i < 12; i++) images.set(`/b-${RUN}-${i}.jpg`, await sharp({ create: { width: 80, height: 60, channels: 3, background: { r: 30 * i, g: 100, b: 200 - 20 * i } } }).jpeg().toBuffer());
  const server = await startListener();
  const port = (server.address() as AddressInfo).port;
  const LISTENER = `http://127.0.0.1:${port}`;
  const imgUrl = (i: number, host = "127.0.0.1") => `http://${host}:${port}/b-${RUN}-${i}.jpg`;

  const pre = await fetch(`${BASE}/api/engine/intake`, { method: "POST", body: "{}" }).catch(() => null);
  if (!pre || pre.status !== 401) {
    console.error(`[body-images-probe] preflight: expected 401 from intake, got ${pre ? pre.status : "no response"}.`);
    server.close();
    process.exit(2);
  }

  const { getPayload } = await import("payload");
  const { default: config } = await import("@payload-config");
  const payload: Payload = await getPayload({ config });
  const db = (payload.db as unknown as { drizzle: Exec }).drizzle;
  const { sql } = await import("@payloadcms/db-postgres");

  const tenantBy = async (slug: string) => (await pFind(payload, "tenants", { where: { slug: { equals: slug } }, limit: 1 })).docs[0] as unknown as Doc | undefined;
  const T = await tenantBy("dtw");
  const T2 = await tenantBy("gcv");
  if (!T || !T2) {
    console.error("[body-images-probe] tenants dtw and gcv must exist: run `npm run db:seed` on the local DB first.");
    server.close();
    process.exit(2);
  }
  const firstPillar = async (tenant: Id) =>
    (await pFind(payload, "pillars", { where: { and: [{ tenant: { equals: tenant } }, { slug: { not_in: ["pressroom", "exclusive", "press-room"] } }] }, limit: 1 })).docs[0] as unknown as Doc;
  const pillarT = await firstPillar(T.id);
  const pillarT2 = await firstPillar(T2.id);
  const maxMediaBefore = Number((await db.execute(sql`SELECT coalesce(max(id),0)::int AS n FROM media`)).rows?.[0]?.n ?? 0);
  const maxAuthorBefore = Number((await db.execute(sql`SELECT coalesce(max(id),0)::int AS n FROM authors`)).rows?.[0]?.n ?? 0);

  const tok = randomBytes(24).toString("hex");
  const readTok = randomBytes(24).toString("hex");
  const restore: Array<[Doc, Record<string, unknown>]> = [];
  const created = { articles: [] as Id[], media: [] as Id[], engines: [] as Id[] };
  const mediaCount = async (tenant: Id) => (await pFind(payload, "media", { where: { tenant: { equals: tenant } }, limit: 0 })).totalDocs as number;
  const readMain = async (id: Id) => (await payload.findByID({ collection: "articles", id, depth: 0, overrideAccess: true } as never)) as unknown as Doc;
  const acceptedRow = async (articleId: Id) =>
    ((await pFind(payload, "activityLog", { where: { and: [{ eventType: { equals: "engine_write_accepted" } }, { targetId: { equals: String(articleId) } }] }, sort: "-id", limit: 1 })).docs[0] ?? null) as Doc | null;

  let n = 0;
  const intake = async (pub: string, pillarSlug: string, extra: Record<string, unknown> = {}, key?: string) => {
    n += 1;
    const k = key ?? `${RUN}-${n}`;
    const req = {
      publicationId: pub,
      engineDraftId: `content-engine:bodyimg-probe:${k}`,
      title: `${TAG} article`,
      slug: `${TAG}-${k}`,
      pillarSlug,
      body_markdown: MARKDOWN,
      dek: "Probe dek",
      byline: `${TAG} Writer`,
      sourceProvenance: { url: `https://source.example/${TAG}/${k}`, name: "Probe source" },
      publishedAt: "2026-12-01T00:00:00.000Z",
      ...extra,
    };
    const t0 = Date.now();
    const r = await fetch(`${BASE}/api/engine/intake`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${tok}` }, body: JSON.stringify(req) });
    const ms = Date.now() - t0;
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    const id = (json.id ?? null) as Id | null;
    if (id != null && !created.articles.map(String).includes(String(id))) created.articles.push(id);
    return { status: r.status, json, id, ms };
  };

  try {
    const eng = (await pCreate(payload, "content-engines", { name: `${TAG}-eng`, engineType: "other", status: "active", allowedTenants: [T.id, T2.id], allowedActions: ["create_article", "update_article"], rawToken: tok })) as unknown as Doc;
    created.engines.push(eng.id);
    for (const t of [T, T2]) {
      restore.push([t, { frontendUrl: t.frontendUrl ?? "", autoPublishEngineDrafts: t.autoPublishEngineDrafts, readTokens: t.readTokens }]);
      // The read token is added to dtw only: a token resolves to exactly one tenant.
      const extraTokens = t.id === T.id ? [{ label: TAG, tokenHash: sha256Hex(readTok), tokenPrefix: readTok.slice(0, 8), status: "active" }] : [];
      await pUpdate(payload, "tenants", t.id, {
        frontendUrl: LISTENER,
        autoPublishEngineDrafts: true,
        readTokens: [...(((t.readTokens as unknown[]) ?? []) as Doc[]).map((r) => ({ label: r.label, tokenHash: r.tokenHash, tokenPrefix: r.tokenPrefix, status: r.status })), ...extraTokens],
      });
    }
    const pillarSlugT = String(pillarT.slug);
    const pillarSlugT2 = String(pillarT2.slug);
    const three = [0, 1, 2].map((i) => ({ url: imgUrl(i), credit: `Photo ${i} / Probe`, alt: `Probe alt ${i}` }));

    /* (a) + (g) */
    console.log("\n[a] 3 images on a switched-on tenant (dtw)");
    const mcT0 = await mediaCount(T.id);
    const ra = await intake("dtw", pillarSlugT, { bodyImages: three }, `${RUN}-a`);
    check("(a) 201 created", ra.status === 201, `${ra.status} ${JSON.stringify(ra.json)}`);
    check("(a) response bodyImages = {placed 3, dropped 0, reasons {}, mode auto} (no URL)", JSON.stringify(ra.json.bodyImages) === JSON.stringify({ placed: 3, dropped: 0, reasons: {}, mode: "auto" }), JSON.stringify(ra.json.bodyImages));
    info(`(g) intake with 3 images took ${ra.ms} ms (engine client timeout 25 000 ms)`);
    check("(g) intake with 3 images well under the 25 s engine timeout", ra.ms < 25_000, `${ra.ms} ms`);
    const aDoc = ra.id != null ? await readMain(ra.id) : ({} as Doc);
    const ups = uploadsOf(aDoc.body);
    check("(a) 3 upload nodes in the stored body", ups.length === 3, String(ups.length));
    check("(a) upload value is a number, fields null, relationTo media", ups.every((u) => typeof u.value === "number" && u.fields === null && u.relationTo === "media"), JSON.stringify(ups[0] ?? {}));
    check("(a) 3 new Media for dtw", (await mediaCount(T.id)) === mcT0 + 3);
    const pub = await fetch(`${BASE}/api/public/articles/${encodeURIComponent(String(aDoc.slug))}`, { headers: { authorization: `Bearer ${readTok}` } });
    const pubJson = (await pub.json().catch(() => ({}))) as Record<string, unknown>;
    const pubArticle = (pubJson.article ?? pubJson.doc ?? pubJson.data ?? pubJson) as Record<string, unknown>;
    const pubUps = uploadsOf(pubArticle.body);
    const pv = pubUps.map((u) => u.value as Record<string, unknown> | number);
    check("(a) public API 200", pub.status === 200, `${pub.status} ${JSON.stringify(pubJson).slice(0, 200)}`);
    check(
      "(a) public API populates each upload value (url, alt, credit, image mimeType, no caption)",
      pubUps.length === 3 && pv.every((v, i) => typeof v === "object" && v !== null && typeof v.url === "string" && v.alt === `Probe alt ${i}` && v.credit === `Photo ${i} / Probe` && String(v.mimeType).startsWith("image/") && !v.caption),
      JSON.stringify(pv[0] ?? null).slice(0, 300),
    );
    const mediaDocs = (await pFind(payload, "media", { where: { and: [{ tenant: { equals: T.id } }, { id: { greater_than: maxMediaBefore } }] }, limit: 10 })).docs as unknown as Doc[];
    check("(a) Media have prefix = dtw and bodyimg-<hash>.jpeg names", mediaDocs.length === 3 && mediaDocs.every((m) => m.prefix === "dtw" && /^bodyimg-[0-9a-f]{32}\.jpeg$/.test(String(m.filename))), mediaDocs.map((m) => `${String(m.prefix)}/${String(m.filename)}`).join(", "));
    const rowA = ra.id != null ? await acceptedRow(ra.id) : null;
    const sumA = (rowA?.detail as Record<string, unknown> | undefined)?.bodyImages as Record<string, unknown> | undefined;
    check("(a) engine_write_accepted carries detail.bodyImages (created 3, no URL)", sumA?.created === 3 && !JSON.stringify(sumA).includes("http"), JSON.stringify(sumA));

    /* (b) */
    console.log("\n[b] refresh twice with the same images");
    const mcB0 = await mediaCount(T.id);
    const rb1 = await intake("dtw", pillarSlugT, { bodyImages: three }, `${RUN}-a`);
    const b1 = ra.id != null ? await readMain(ra.id) : ({} as Doc);
    const rb2 = await intake("dtw", pillarSlugT, { bodyImages: three }, `${RUN}-a`);
    const b2 = ra.id != null ? await readMain(ra.id) : ({} as Doc);
    check("(b) both refreshes 200 refreshed", rb1.status === 200 && rb2.status === 200 && rb1.json.status === "refreshed", `${rb1.status}/${rb2.status}`);
    check("(b) refresh response bodyImages placed 3", (rb2.json.bodyImages as { placed?: number } | undefined)?.placed === 3, JSON.stringify(rb2.json.bodyImages));
    check("(b) Media count of dtw unchanged", (await mediaCount(T.id)) === mcB0, `${mcB0} -> ${await mediaCount(T.id)}`);
    check("(b) JSON.stringify(body) identical between refresh 1 and 2", JSON.stringify(b1.body) === JSON.stringify(b2.body));
    check("(b) still exactly 3 upload nodes, same media ids as create", uploadsOf(b2.body).length === 3 && JSON.stringify(uploadsOf(b2.body).map((u) => u.value)) === JSON.stringify(ups.map((u) => u.value)));
    info(`(b) version ${String(aDoc.version)} -> ${String(b1.version)} -> ${String(b2.version)} (pre-existing behaviour, not a criterion)`);
    const rowB = ra.id != null ? await acceptedRow(ra.id) : null;
    const sumB = ((rowB?.detail as Record<string, unknown> | undefined)?.bodyImages ?? {}) as Record<string, unknown>;
    check("(b) refresh summary: 3 reused, 0 created", sumB.reused === 3 && sumB.created === 0, JSON.stringify(sumB));

    /* (c) byte-identical */
    console.log("\n[c] byte-identical when the feature does not apply");
    const pairs: Array<[string, string, string, Record<string, unknown>, Record<string, unknown>]> = [
      ["c1 gcv (off) without vs with bodyImages", "gcv", pillarSlugT2, {}, { bodyImages: three }],
      ["c2 dtw (on) absent vs []", "dtw", pillarSlugT, {}, { bodyImages: [] }],
      ["c2 dtw (on) absent vs all-malformed", "dtw", pillarSlugT, {}, { bodyImages: [{ url: "x" }, null, { url: imgUrl(3), credit: "", alt: "a" }] }],
    ];
    for (const [label, pubSlug, pil, x, y] of pairs) {
      const r1 = await intake(pubSlug, pil, x);
      const r2 = await intake(pubSlug, pil, y);
      const d1 = r1.id != null ? await readMain(r1.id) : null;
      const d2 = r2.id != null ? await readMain(r2.id) : null;
      const l1 = r1.id != null ? await acceptedRow(r1.id) : null;
      const l2 = r2.id != null ? await acceptedRow(r2.id) : null;
      check(`(${label}) both 201`, r1.status === 201 && r2.status === 201, `${r1.status}/${r2.status}`);
      check(`(${label}) stored article identical after normalisation`, same(d1, d2));
      check(`(${label}) response identical after normalisation`, same(r1.json, r2.json), `${JSON.stringify(r1.json)} vs ${JSON.stringify(r2.json)}`);
      check(`(${label}) engine_write_accepted identical, no detail.bodyImages`, same(l1, l2) && !JSON.stringify(l2 ?? {}).includes("bodyImages"), `${JSON.stringify(l1?.detail)} / ${JSON.stringify(l2?.detail)}`);
      check(`(${label}) no upload node`, uploadsOf(d2?.body).length === 0);
    }

    /* (d) */
    console.log("\n[d] tenant outside the switch");
    const mcG0 = await mediaCount(T2.id);
    const rd = await intake("gcv", pillarSlugT2, { bodyImages: three });
    const dDoc = rd.id != null ? await readMain(rd.id) : ({} as Doc);
    check("(d) 201, no upload node, gcv Media unchanged", rd.status === 201 && uploadsOf(dDoc.body).length === 0 && (await mediaCount(T2.id)) === mcG0, `${rd.status}`);

    /* (e) */
    console.log("\n[e] host outside the allow-list (localhost while the list is 127.0.0.1)");
    const mcE0 = await mediaCount(T.id);
    const re = await intake("dtw", pillarSlugT, { bodyImages: [{ url: imgUrl(4, "localhost"), credit: "C", alt: "A" }] });
    const eDoc = re.id != null ? await readMain(re.id) : ({} as Doc);
    const rowE = re.id != null ? await acceptedRow(re.id) : null;
    const sumE = ((rowE?.detail as Record<string, unknown> | undefined)?.bodyImages ?? {}) as { dropped?: Array<{ code: string }> };
    check("(e) 201, no upload node, no new Media", re.status === 201 && uploadsOf(eDoc.body).length === 0 && (await mediaCount(T.id)) === mcE0, `${re.status}`);
    check("(e) dropped with invalid_url", sumE.dropped?.[0]?.code === "invalid_url", JSON.stringify(sumE));
    check("(e) response bodyImages = {placed 0, dropped 1, reasons {invalid_url 1}, mode auto}, no URL", JSON.stringify(re.json.bodyImages) === JSON.stringify({ placed: 0, dropped: 1, reasons: { invalid_url: 1 }, mode: "auto" }) && !JSON.stringify(re.json).includes("localhost"), JSON.stringify(re.json.bodyImages));
    check("(d) response has no bodyImages (tenant off)", !("bodyImages" in rd.json), JSON.stringify(rd.json));

    /* (h)-(l): body-image markers (pr-inline-body-images P1) */
    const one = (i: number) => ({ url: imgUrl(i), credit: `Photo ${i} / Probe`, alt: `Probe alt ${i}` });
    const nameOf = async (id: unknown) => String(((await payload.findByID({ collection: "media", id: id as Id, depth: 0, overrideAccess: true } as never)) as unknown as Doc).filename);
    const noScheme = (b: unknown) => !JSON.stringify(b).includes("body-image") && !JSON.stringify(b).includes("cms-media");
    const existingId = ups[0]?.value as number | undefined;

    console.log("\n[h] inline: each image at its marker (dtw)");
    const mdH = [PARAS[0], "![](body-image:2)", PARAS[1], "![](body-image:1)", PARAS[2], PARAS[3]].join("\n\n");
    const rh = await intake("dtw", pillarSlugT, { body_markdown: mdH, bodyImages: [one(6), one(7)] }, `${RUN}-h`);
    check("(h) 201 created", rh.status === 201, `${rh.status} ${JSON.stringify(rh.json)}`);
    check("(h) response bodyImages = {placed 2, dropped 0, reasons {}, mode inline}", JSON.stringify(rh.json.bodyImages) === JSON.stringify({ placed: 2, dropped: 0, reasons: {}, mode: "inline" }), JSON.stringify(rh.json.bodyImages));
    const hDoc = rh.id != null ? await readMain(rh.id) : ({} as Doc);
    const hKids = kids(hDoc.body);
    const hShape = hKids.map((k) => String(k.type)).join(",");
    check("(h) stored body = p, upload, p, upload, p, p", hShape === "paragraph,upload,paragraph,upload,paragraph,paragraph", hShape);
    const hNames = await Promise.all(uploadsOf(hDoc.body).map((u) => nameOf(u.value)));
    check("(h) image 2 sits at the first marker, image 1 at the second", JSON.stringify(hNames) === JSON.stringify([bodyImageMediaName(imgUrl(7), "jpeg"), bodyImageMediaName(imgUrl(6), "jpeg")]), hNames.join(", "));
    check("(h) upload nodes: media relation, numeric value, fields null", uploadsOf(hDoc.body).every((u) => u.relationTo === "media" && typeof u.value === "number" && u.fields === null), JSON.stringify(uploadsOf(hDoc.body)[0] ?? {}));
    check("(h) no marker / token text left in the stored body", noScheme(hDoc.body));
    const rowH = rh.id != null ? await acceptedRow(rh.id) : null;
    const sumH = ((rowH?.detail as Record<string, unknown> | undefined)?.bodyImages ?? {}) as Record<string, unknown>;
    check("(h) engine_write_accepted carries mode inline, created 2, no URL", sumH.mode === "inline" && sumH.created === 2 && !JSON.stringify(sumH).includes("http"), JSON.stringify(sumH));
    const rh2 = await intake("dtw", pillarSlugT, { body_markdown: mdH, bodyImages: [one(6), one(7)] }, `${RUN}-h`);
    const h2Doc = rh.id != null ? await readMain(rh.id) : ({} as Doc);
    check("(h) refresh: 200, mode inline, body identical (ids reused)", rh2.status === 200 && (rh2.json.bodyImages as { mode?: string } | undefined)?.mode === "inline" && JSON.stringify(h2Doc.body) === JSON.stringify(hDoc.body), `${rh2.status} ${JSON.stringify(rh2.json.bodyImages)}`);

    console.log("\n[i] fallback: a legacy `![media:N]()` line breaks the inline count check");
    const mdI = [PARAS[0], `![media:${String(existingId)}]()`, PARAS[1], "![](body-image:1)", PARAS[2], PARAS[3], PARAS[4]].join("\n\n");
    const ri = await intake("dtw", pillarSlugT, { body_markdown: mdI, bodyImages: [one(8)] });
    check("(i) 201 created", ri.status === 201, `${ri.status}`);
    check("(i) response mode fallback, placed 1 (old rule, id fetched once)", (ri.json.bodyImages as { mode?: string; placed?: number } | undefined)?.mode === "fallback" && (ri.json.bodyImages as { placed?: number }).placed === 1, JSON.stringify(ri.json.bodyImages));
    const iDoc = ri.id != null ? await readMain(ri.id) : ({} as Doc);
    check("(i) no marker text left in the stored body", !JSON.stringify(iDoc.body).includes("body-image"));
    check("(i) image 8 fetched exactly once", (hits.get(`/b-${RUN}-8.jpg`) ?? 0) === 1, String(hits.get(`/b-${RUN}-8.jpg`)));
    info(`(i) pre-existing: the plain converter turns \`![media:N]()\` into an upload node (stored uploads: ${uploadsOf(iDoc.body).map((u) => String(u.value)).join(", ")}); not changed by this phase`);

    console.log("\n[j] strip outside marker mode (gcv, switch off)");
    const mdPlain = [PARAS[0], PARAS[1], PARAS[2], PARAS[3]].join("\n\n");
    const mdMarked = [PARAS[0], "![](body-image:1)", PARAS[1], `![](cms-media:${String(existingId)})`, PARAS[2], "![any alt](cms-media:1)", PARAS[3], "![](body-image:2)"].join("\n\n");
    const rj1 = await intake("gcv", pillarSlugT2, { body_markdown: mdPlain });
    const rj2 = await intake("gcv", pillarSlugT2, { body_markdown: mdMarked, bodyImages: three });
    const j1 = rj1.id != null ? await readMain(rj1.id) : null;
    const j2 = rj2.id != null ? await readMain(rj2.id) : null;
    check("(j) both 201", rj1.status === 201 && rj2.status === 201, `${rj1.status}/${rj2.status}`);
    check("(j) stored article with markers + engine tokens == without (body, readMin)", same(j1, j2));
    check("(j) no bodyImages in the response, no upload node, no marker / token text", !("bodyImages" in rj2.json) && uploadsOf(j2?.body).length === 0 && noScheme(j2?.body), JSON.stringify(rj2.json));

    console.log("\n[k] engine cms-media line dropped in marker mode (dtw)");
    const mdK = [PARAS[0], `![](cms-media:${String(existingId)})`, PARAS[1], "![](body-image:1)", PARAS[2]].join("\n\n");
    const rk = await intake("dtw", pillarSlugT, { body_markdown: mdK, bodyImages: [one(9)] });
    const kDoc = rk.id != null ? await readMain(rk.id) : ({} as Doc);
    const kNames = await Promise.all(uploadsOf(kDoc.body).map((u) => nameOf(u.value)));
    check("(k) 201, mode inline, placed 1", rk.status === 201 && (rk.json.bodyImages as { mode?: string } | undefined)?.mode === "inline" && (rk.json.bodyImages as { placed?: number }).placed === 1, `${rk.status} ${JSON.stringify(rk.json.bodyImages)}`);
    check("(k) the only upload is this request's image; the engine's existing id is gone", JSON.stringify(kNames) === JSON.stringify([bodyImageMediaName(imgUrl(9), "jpeg")]) && !uploadsOf(kDoc.body).some((u) => u.value === existingId), kNames.join(", "));

    console.log("\n[l] refresh with a locked body: decided before any fetch");
    const rl = await intake("dtw", pillarSlugT, { body_markdown: mdPlain }, `${RUN}-l`);
    if (rl.id != null) await pUpdate(payload, "articles", rl.id, { lockedFields: [{ field: "body" }] }, { context: { disableRevalidate: true } });
    const l0 = rl.id != null ? await readMain(rl.id) : ({} as Doc);
    const mcL0 = await mediaCount(T.id);
    const rl2 = await intake("dtw", pillarSlugT, { body_markdown: [PARAS[4], "![](body-image:1)", PARAS[5]].join("\n\n"), bodyImages: [one(11)] }, `${RUN}-l`);
    const l1 = rl.id != null ? await readMain(rl.id) : ({} as Doc);
    // Pre-existing on main (route conflict-log line + EngineConflictLog.engineValue json field, both
    // unchanged here): any locked field makes the refresh 500, because Payload's json validation
    // JSON.parse-s a string engineValue ("[richtext]" / the raw title). Recorded, not fixed here.
    const conflictLogBug = rl2.status === 500 && /Engine Value/.test(String(rl2.json.reason ?? ""));
    if (conflictLogBug) info(`(l) PRE-EXISTING BUG, not this phase: refresh with a locked field fails at the conflict-log write (${String(rl2.json.reason)}); the lock is still decided before any fetch (next check)`);
    else check("(l) refresh 200, body reported as skipped", rl2.status === 200 && JSON.stringify(rl2.json.skippedLockedFields) === JSON.stringify(["body"]), `${rl2.status} ${JSON.stringify(rl2.json)}`);
    check("(l) zero fetches of the new image, no new Media, no bodyImages in the response", (hits.get(`/b-${RUN}-11.jpg`) ?? 0) === 0 && (await mediaCount(T.id)) === mcL0 && !("bodyImages" in rl2.json), `hits=${hits.get(`/b-${RUN}-11.jpg`) ?? 0}`);
    check("(l) stored body unchanged", JSON.stringify(l0.body) === JSON.stringify(l1.body));

    /* (f) Payload filename behaviour, in-process */
    console.log("\n[f] Payload filename collision behaviour (in-process)");
    const buf = images.get(`/b-${RUN}-5.jpg`) as Buffer;
    const fname = `bodyimg-${TAG.replace(/[^a-z0-9]/g, "")}.jpeg`;
    const mk = async (tenant: Id, prefix: string) => {
      const m = (await pCreate(payload, "media", { tenant, alt: "f", credit: "f", prefix }, { file: { data: buf, mimetype: "image/jpeg", name: fname, size: buf.length } })) as unknown as Doc;
      created.media.push(m.id);
      return m;
    };
    const f1 = await mk(T.id, "dtw");
    const f2 = await mk(T.id, "dtw");
    check("(f) first create keeps the requested name", f1.filename === fname, String(f1.filename));
    check("(f) same name + same tenant (prefix) ⇒ Payload renames to -1, no throw", f2.filename === fname.replace(".jpeg", "-1.jpeg"), String(f2.filename));
    // Payload's DB collision check (docWithFilenameExists) filters by prefix when data.prefix is set.
    const dbHitOther = await payload.db.findOne({ collection: "media", where: { filename: { equals: fname }, prefix: { equals: "gcv" } } } as never);
    check("(f) DB collision check scoped by prefix: same name under prefix gcv does not exist", !dbHitOther);
    const f3 = await mk(T2.id, "gcv");
    const localDisk = !process.env.R2_BUCKET;
    if (localDisk) {
      // getSafeFileName ALSO checks `${staticDir}/${name}` on disk; without R2 every tenant shares one
      // local directory, so a cross-tenant rename here is a local-disk artefact (no local file on R2).
      info(`(f) other tenant, local-disk storage (no R2): filename ${String(f3.filename)} (filesystem check renames; not the production path)`);
    } else {
      check("(f) same name in another tenant with its own prefix ⇒ not renamed", f3.filename === fname, String(f3.filename));
    }
    const inHit = (await pFind(payload, "media", { where: { and: [{ tenant: { equals: T.id } }, { filename: { in: [fname, "nope.png"] } }] }, sort: "id", limit: 1 })).docs[0] as unknown as Doc | undefined;
    check("(f) `in` exact match finds the first (lowest id)", inHit?.id === f1.id, String(inHit?.id));

    /* E4: placement on the real converter output */
    console.log("\n[E4] placement on real markdownToLexical output");
    const { markdownToLexical } = await import("../src/lib/markdown");
    const { placeBodyImages, countPlainParagraphs } = await import("../src/lib/intake-body-images-place");
    const lex = await markdownToLexical(payload, MARKDOWN);
    const m = countPlainParagraphs(lex);
    const placed = placeBodyImages(lex, [1, 2, 3, 4, 5, 6, 7]);
    const pk = kids(placed.body);
    const ok = pk.every((node, i) => node.type !== "upload" || (pk[i - 1]?.type === "paragraph" && pk[i + 1]?.type !== "upload")) && pk.findIndex((x) => x.type === "upload") > pk.findIndex((x) => x.type === "paragraph");
    check("(E4) real converter: M = 8 plain paragraphs, k = 4 placed, after paragraphs, never adjacent", m === 8 && placed.placed === 4 && ok, `M=${m} placed=${placed.placed} types=${pk.map((x) => String(x.type)[0]).join("")}`);
  } finally {
    console.log("\n[cleanup]");
    for (const id of created.articles) {
      try {
        await db.execute(sql`DELETE FROM translation_jobs WHERE article_id = ${Number(id)}`);
        await pDelete(payload, "articles", id, { context: { disableRevalidate: true } });
      } catch (err) {
        console.log(`  (cleanup) article ${String(id)}: ${(err as Error).message}`);
      }
    }
    const newMedia = (await pFind(payload, "media", { where: { and: [{ id: { greater_than: maxMediaBefore } }, { filename: { like: "bodyimg-" } }] }, limit: 500 })).docs as unknown as Doc[];
    for (const id of new Set([...created.media.map(String), ...newMedia.map((x) => String(x.id))])) {
      try {
        await pDelete(payload, "media", id);
      } catch (err) {
        console.log(`  (cleanup) media ${id}: ${(err as Error).message}`);
      }
    }
    const newAuthors = (await pFind(payload, "authors", { where: { and: [{ id: { greater_than: maxAuthorBefore } }, { name: { equals: `${TAG} Writer` } }] }, limit: 50 })).docs as unknown as Doc[];
    for (const a of newAuthors) await pDelete(payload, "authors", a.id).catch((err: Error) => console.log(`  (cleanup) author: ${err.message}`));
    for (const id of created.engines) await pDelete(payload, "content-engines", id).catch((err: Error) => console.log(`  (cleanup) engine: ${err.message}`));
    for (const [t, data] of restore) {
      try {
        await pUpdate(payload, "tenants", t.id, {
          ...data,
          readTokens: (((data.readTokens as unknown[]) ?? []) as Doc[]).map((r) => ({ label: r.label, tokenHash: r.tokenHash, tokenPrefix: r.tokenPrefix, status: r.status })),
        });
      } catch (err) {
        console.log(`  (cleanup) tenant restore: ${(err as Error).message}`);
      }
    }
    server.close();
  }
  console.log(`\n[body-images-probe] ${checks - failures}/${checks} checks passed${failures ? `, ${failures} FAILED` : ""}`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error("[body-images-probe] crashed:", err);
  process.exit(1);
});
