/**
 * engine-conflict-log-probe.ts — local-only probe for the EngineConflictLog writes of
 * `POST /api/engine/intake` (refresh of an engine-owned article with locked fields, and the
 * optimistic-lock version mismatch).
 *
 * Regression (10-12-26): a refresh of an article with ANY locked field returned HTTP 500
 * "The following field is invalid: Engine Value", because the route stored a bare string in
 * the json fields `engineValue` / `currentValue`. Every write now goes through
 * `logEngineConflict` (src/lib/engine-conflict-log.ts), which stores one object shape.
 *
 * LOCAL ONLY. First statements: refuse any non-local DATABASE_URL
 * (scripts/lib/local-db-guard.ts, no override) and any PROBE_BASE_URL that is not loopback.
 * It creates AND deletes rows (run-tagged, cleaned in `finally`), temporarily points the seeded
 * `dtw` tenant's frontendUrl at a loopback listener (restored in `finally`) and sends HTTP
 * writes to the local server only.
 *
 * Server preconditions (a disposable PG16 + `next dev` webpack, see process/context/tests/all-tests.md):
 *   PAYLOAD_DB_PUSH=true, npm run db:seed (tenant dtw exists)
 *
 *   PROBE_BASE_URL=http://127.0.0.1:3511 npm run probe:engine-conflict-log
 *
 * Exit code 0 = every check passed; 1 = at least one FAIL; 2 = refused / precondition missing.
 */
import "./lib/env";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";
import { assertLocalDb, LocalDbGuardError } from "./lib/local-db-guard";
import { pCreate, pDelete, pFind, pUpdate } from "./lib/payload-loose";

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
    console.error(`[conflict-log-probe] PROBE_BASE_URL must be loopback; refusing (${host || "unparseable"}).`);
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
const TAG = `zz-conflictlog-probe-${RUN}`;
const LOCKED = ["title", "dek", "body", "takeaways", "engineSourceName"];

let checks = 0;
let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  checks += 1;
  if (!ok) failures += 1;
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` | ${detail}` : ""}`);
}
const info = (l: string) => console.log(`  INFO  ${l}`);
const kids = (b: unknown) => ((b as { root?: { children?: unknown[] } } | null)?.root?.children ?? []) as unknown[];
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Loopback receiver for the tenant revalidate webhook (never a real frontend). */
function startListener(): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"ok":true}');
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function main(): Promise<void> {
  console.log(`[conflict-log-probe] run ${RUN} | database ${dbBanner} (local) | server ${BASE}`);
  const server = await startListener();
  const LISTENER = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const pre = await fetch(`${BASE}/api/engine/intake`, { method: "POST", body: "{}" }).catch(() => null);
  if (!pre || pre.status !== 401) {
    console.error(`[conflict-log-probe] preflight: expected 401 from intake, got ${pre ? pre.status : "no response"}.`);
    server.close();
    process.exit(2);
  }

  const { getPayload } = await import("payload");
  const { default: config } = await import("@payload-config");
  const payload: Payload = await getPayload({ config });
  const db = (payload.db as unknown as { drizzle: Exec }).drizzle;
  const { sql } = await import("@payloadcms/db-postgres");

  const T = (await pFind(payload, "tenants", { where: { slug: { equals: "dtw" } }, limit: 1 })).docs[0] as unknown as Doc | undefined;
  if (!T) {
    console.error("[conflict-log-probe] tenant dtw must exist: run `npm run db:seed` on the local DB first.");
    server.close();
    process.exit(2);
  }
  const pillar = (await pFind(payload, "pillars", { where: { and: [{ tenant: { equals: T.id } }, { slug: { not_in: ["pressroom", "exclusive", "press-room"] } }] }, limit: 1 })).docs[0] as unknown as Doc | undefined;
  if (!pillar) {
    console.error("[conflict-log-probe] dtw has no engine-writable pillar: run `npm run db:seed` first.");
    server.close();
    process.exit(2);
  }
  const maxAuthorBefore = Number((await db.execute(sql`SELECT coalesce(max(id),0)::int AS n FROM authors`)).rows?.[0]?.n ?? 0);

  const tok = randomBytes(24).toString("hex");
  const created = { articles: [] as Id[], engines: [] as Id[] };
  const restoreTenant: Record<string, unknown> = { frontendUrl: T.frontendUrl ?? "" };
  const draftId = `content-engine:conflictlog-probe:${RUN}`;
  const intake = async (over: Record<string, unknown>) => {
    const req = {
      publicationId: "dtw",
      engineDraftId: draftId,
      slug: TAG,
      pillarSlug: String(pillar.slug),
      byline: `${TAG} Writer`,
      publishedAt: "2026-12-10T00:00:00.000Z",
      ...over,
    };
    const r = await fetch(`${BASE}/api/engine/intake`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${tok}` }, body: JSON.stringify(req) });
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (json.id != null && !created.articles.map(String).includes(String(json.id))) created.articles.push(json.id as Id);
    return { status: r.status, json };
  };
  const readArticle = async (id: Id) => (await payload.findByID({ collection: "articles", id, depth: 0, overrideAccess: true } as never)) as unknown as Doc;
  const conflictRows = async (articleId: Id) =>
    (await pFind(payload, "engineConflictLog", { where: { article: { equals: articleId } }, sort: "id", limit: 50 })).docs as unknown as Doc[];

  try {
    const eng = (await pCreate(payload, "content-engines", { name: `${TAG}-eng`, engineType: "other", status: "active", allowedTenants: [T.id], allowedActions: ["create_article", "update_article"], rawToken: tok })) as unknown as Doc;
    created.engines.push(eng.id);
    await pUpdate(payload, "tenants", T.id, { frontendUrl: LISTENER });

    /* (a) create */
    console.log("\n[a] create an engine article (dtw)");
    const ra = await intake({
      title: `${TAG} original title`,
      dek: "Original dek",
      body_markdown: "Original paragraph one.\n\nOriginal paragraph two.",
      takeaways: ["Original takeaway"],
      sourceProvenance: { url: `https://source.example/${TAG}/v1`, name: "Original source" },
    });
    check("(a) 201 created", ra.status === 201, `${ra.status} ${JSON.stringify(ra.json)}`);
    const id = ra.json.id as Id | undefined;
    if (id == null) throw new Error("create returned no id; cannot continue");

    /* (b) lock fields the way an editor would (no human session ⇒ article stays engine-owned) */
    console.log("\n[b] lock title, dek, body, takeaways, engineSourceName");
    await pUpdate(payload, "articles", id, { lockedFields: LOCKED.map((field) => ({ field })) }, { context: { disableRevalidate: true } });
    const before = await readArticle(id);
    check("(b) article still engine-owned (editedByHuman false)", before.editedByHuman === false, String(before.editedByHuman));
    check("(b) 5 locked fields stored", eq(((before.lockedFields as Doc[]) ?? []).map((f) => f.field), LOCKED), JSON.stringify(before.lockedFields));

    /* (c) refresh with every locked field changed */
    console.log("\n[c] refresh: every locked field changed by the engine");
    const newTitle = `${TAG} engine title v2`;
    const rc = await intake({
      title: newTitle,
      dek: "Engine dek v2",
      body_markdown: "Engine paragraph one.\n\nEngine paragraph two.\n\nEngine paragraph three.",
      takeaways: ["Engine takeaway A", "Engine takeaway B"],
      sourceProvenance: { url: `https://source.example/${TAG}/v2`, name: "Engine source v2" },
    });
    check("(c) 200 refreshed (was HTTP 500 'invalid: Engine Value' before the fix)", rc.status === 200 && rc.json.status === "refreshed", `${rc.status} ${JSON.stringify(rc.json)}`);
    check("(c) response lists the 5 skipped locked fields", eq([...((rc.json.skippedLockedFields as string[]) ?? [])].sort(), [...LOCKED].sort()), JSON.stringify(rc.json.skippedLockedFields));
    const after = await readArticle(id);
    for (const f of LOCKED) check(`(c) locked ${f} unchanged`, eq(after[f], before[f]));
    check("(c) unlocked engineSourceUrl written", after.engineSourceUrl === `https://source.example/${TAG}/v2`, String(after.engineSourceUrl));
    info(`(c) version ${String(before.version)} -> ${String(after.version)}`);

    /* (d) one conflict row per locked field, one shape */
    console.log("\n[d] EngineConflictLog rows of the refresh");
    const rows = await conflictRows(id);
    const locked = rows.filter((r) => r.reason === "locked");
    check("(d) exactly 5 'locked' rows", locked.length === 5, String(locked.length));
    check("(d) one row per locked field", eq(locked.map((r) => r.field).sort(), [...LOCKED].sort()), JSON.stringify(locked.map((r) => r.field)));
    check("(d) every row names the engine and the tenant", locked.every((r) => String(r.engine) === String(eng.id) && String(r.tenant) === String(T.id)));
    const byField = (f: string) => locked.find((r) => r.field === f) ?? ({} as Doc);
    check("(d) title: engineValue {kind text, new title}", eq(byField("title").engineValue, { kind: "text", text: newTitle }), JSON.stringify(byField("title").engineValue));
    check("(d) title: currentValue {kind text, stored title}", eq(byField("title").currentValue, { kind: "text", text: before.title }), JSON.stringify(byField("title").currentValue));
    check("(d) dek: engine vs current text", eq(byField("dek").engineValue, { kind: "text", text: "Engine dek v2" }) && eq(byField("dek").currentValue, { kind: "text", text: before.dek }));
    check("(d) takeaways: engine vs current text", eq(byField("takeaways").engineValue, { kind: "text", text: "Engine takeaway A\nEngine takeaway B" }) && eq(byField("takeaways").currentValue, { kind: "text", text: before.takeaways }));
    check("(d) engineSourceName: engine vs current text", eq(byField("engineSourceName").engineValue, { kind: "text", text: "Engine source v2" }) && eq(byField("engineSourceName").currentValue, { kind: "text", text: before.engineSourceName }));
    const bodyRow = byField("body");
    const ev = bodyRow.engineValue as { kind?: string; topLevelNodes?: number } | undefined;
    check("(d) body: engineValue is a richtext summary (3 paragraphs), not the document", ev?.kind === "richtext" && ev.topLevelNodes === 3, JSON.stringify(ev));
    check("(d) body: currentValue is a richtext summary of the stored body", eq(bodyRow.currentValue, { kind: "richtext", topLevelNodes: kids(before.body).length }), JSON.stringify(bodyRow.currentValue));
    const types = (await db.execute(sql`SELECT DISTINCT jsonb_typeof(engine_value) AS e, jsonb_typeof(current_value) AS c FROM engine_conflict_log WHERE article_id = ${Number(id)}`)).rows ?? [];
    check("(d) DB: engine_value and current_value are jsonb objects on every row", types.length === 1 && types[0]?.e === "object" && types[0]?.c === "object", JSON.stringify(types));

    /* (e) optimistic-lock mismatch: 409 + a 'version' row, same shape */
    console.log("\n[e] refresh with a stale expectedVersion");
    const re = await intake({ title: newTitle, body_markdown: "Stale write.", expectedVersion: 9999, sourceProvenance: { url: `https://source.example/${TAG}/v3`, name: "x" } });
    check("(e) 409 version_mismatch", re.status === 409 && re.json.reason === "version_mismatch", `${re.status} ${JSON.stringify(re.json)}`);
    const vRow = (await conflictRows(id)).find((r) => r.reason === "version_mismatch") ?? ({} as Doc);
    check("(e) version row: engineValue {kind number, 9999}", eq(vRow.engineValue, { kind: "number", number: 9999 }), JSON.stringify(vRow.engineValue));
    check("(e) version row: currentValue {kind number, stored version}", eq(vRow.currentValue, { kind: "number", number: after.version }), JSON.stringify(vRow.currentValue));
    check("(e) stale write not applied", (await readArticle(id)).engineSourceUrl === `https://source.example/${TAG}/v2`);
  } finally {
    console.log("\n[cleanup]");
    for (const id of created.articles) {
      try {
        // engine_conflict_log.article_id is NOT NULL with ON DELETE SET NULL: delete the rows first.
        await db.execute(sql`DELETE FROM engine_conflict_log WHERE article_id = ${Number(id)}`);
        await db.execute(sql`DELETE FROM translation_jobs WHERE article_id = ${Number(id)}`);
        await pDelete(payload, "articles", id, { context: { disableRevalidate: true } });
      } catch (err) {
        console.log(`  (cleanup) article ${String(id)}: ${(err as Error).message}`);
      }
    }
    const newAuthors = (await pFind(payload, "authors", { where: { and: [{ id: { greater_than: maxAuthorBefore } }, { name: { equals: `${TAG} Writer` } }] }, limit: 50 })).docs as unknown as Doc[];
    for (const a of newAuthors) await pDelete(payload, "authors", a.id).catch((err: Error) => console.log(`  (cleanup) author: ${err.message}`));
    for (const e of created.engines) await pDelete(payload, "content-engines", e).catch((err: Error) => console.log(`  (cleanup) engine: ${err.message}`));
    await pUpdate(payload, "tenants", T.id, restoreTenant).catch((err: Error) => console.log(`  (cleanup) tenant restore: ${err.message}`));
    server.close();
  }
  console.log(`\n[conflict-log-probe] ${checks - failures}/${checks} checks passed${failures ? `, ${failures} FAILED` : ""}`);
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error("[conflict-log-probe] crashed:", err);
  process.exit(1);
});
