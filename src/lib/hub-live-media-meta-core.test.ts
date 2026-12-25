/**
 * Unit tests for ./hub-live-media-meta-core (`PATCH /api/hub/articles/{id}/live/media/{mediaId}`,
 * content-engine program published-body-images P2). Node's built-in runner, FAKE Payload only:
 * no database is ever reached. The module imports `@payload-config`, which refuses to load
 * without a DATABASE_URL, so a NON-ROUTABLE placeholder is set below when the variable is
 * absent (port 1 on 127.0.0.1; `getPayload` is never called here).
 *
 *   npm run test:hub-live-media
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { Payload } from "payload";
import { PgDialect } from "drizzle-orm/pg-core";

process.env.DATABASE_URL ??= "postgres://p2-media-unit@127.0.0.1:1/p2_media_unit_no_db";
process.env.PAYLOAD_SECRET ??= "p2-media-unit-placeholder";

type Doc = Record<string, unknown>;
type Core = typeof import("./hub-live-media-meta-core");

let core: Core;
before(async () => {
  core = await import("./hub-live-media-meta-core");
});

const ACTOR = { email: "ed@example.invalid", role: "editor" } as const;
const text = (t: string) => ({ type: "text", version: 1, text: t, format: 0, detail: 0, mode: "normal", style: "" });
const para = (t: string) => ({ type: "paragraph", version: 1, direction: "ltr", format: "", indent: 0, textFormat: 0, textStyle: "", children: [text(t)] });
const up = (id: number) => ({ type: "upload", version: 3, format: "", id: `n${id}`, fields: null, relationTo: "media", value: id });
const lex = (...children: unknown[]) => ({ root: { type: "root", version: 1, direction: "ltr", format: "", indent: 0, children } });

const MEDIA_ID = 9;
const OLD = { alt: "Old alt", caption: "Old caption", credit: "Old credit" };
const NEW = { alt: "New alt", caption: "Old caption", credit: "Old credit" };
const BODY = lex(para("Live body."), up(MEDIA_ID), para("More."));
const NO_IMAGE = lex(para("No image."));
const dialect = new PgDialect();
const render = (q: unknown) => dialect.sqlToQuery(q as never);

interface WorldOpts {
  main?: Doc;
  latest?: Doc;
  /** From the 2nd main read on (gate 2), these keys replace the main row's. */
  mainLater?: Doc;
  hubAuthorLookup?: boolean;
  media?: Record<number, Doc | undefined>;
  usage?: number;
  noSession?: boolean;
  /** What the fake write stores instead of `data` (a hook that rewrites a value). */
  storeTransform?: (data: Doc) => Doc;
  updateThrows?: unknown;
}

function world(o: WorldOpts = {}) {
  const tenant = { id: 1, slug: "gcv", status: "active", defaultLanguage: "en", supportedLanguages: ["en"], features: { articles: true } };
  const base: Doc = {
    id: 5, tenant: 1, origin: "manual", workflowStatus: "published", _status: "published", version: 4, lastEngine: 7, engineDraftId: null,
    title: "Title", body: BODY, heroImage: null, scheduledFor: null,
  };
  const st = {
    main: { ...base, ...o.main } as Doc,
    latest: { ...base, ...o.main, ...o.latest } as Doc,
    media: { [MEDIA_ID]: { id: MEDIA_ID, tenant: 1, ...OLD, focalX: 50, focalY: 50 }, ...(o.media ?? {}) } as Record<number, Doc | undefined>,
  };
  const log = {
    reads: [] as Doc[],
    updates: [] as Doc[],
    creates: [] as Doc[],
    events: [] as string[],
    sql: [] as { sql: string; params: unknown[] }[],
    mainReads: 0,
  };
  const sessions: Record<string, unknown> = o.noSession
    ? {}
    : {
        tx1: {
          db: {
            execute: async (q: unknown) => {
              const r = render(q);
              log.sql.push(r);
              if (r.sql.includes("count(*)")) {
                log.events.push("usage");
                return { rows: [{ uses: String(o.usage ?? 0) }] };
              }
              log.events.push("rowlock");
              return { rows: [] };
            },
          },
        },
      };
  const payload = {
    logger: { info: () => {}, warn: () => {}, error: () => {} },
    db: { sessions },
    async findByID(a: Doc) {
      log.reads.push(a);
      if (a.collection === "tenants") return { ...tenant, features: { ...tenant.features } };
      if (a.collection === "content-engines") return { id: 7, hubAuthor: o.hubAuthorLookup ?? true };
      if (a.collection === "articles") {
        if (a.draft) {
          log.events.push(`read:latest${a.req ? ":tx" : ""}`);
          return { ...st.latest };
        }
        log.mainReads++;
        log.events.push("read:main");
        return { ...st.main, ...(log.mainReads > 1 ? o.mainLater : {}) };
      }
      if (a.collection === "media") {
        log.events.push(`read:media${a.req ? ":tx" : ""}`);
        const d = st.media[Number(a.id)];
        return d ? { ...d } : null;
      }
      return null;
    },
    async find() {
      return { docs: [], totalDocs: 0 };
    },
    async create(a: Doc) {
      log.creates.push(a);
      return {};
    },
    async update(a: Doc) {
      log.updates.push(a);
      log.events.push(`update:${String(a.collection)}`);
      if (o.updateThrows) throw o.updateThrows;
      if (a.collection === "media") {
        const id = Number(a.id);
        const data = { ...(a.data as Doc) };
        delete data.tenant;
        st.media[id] = { ...st.media[id], ...(o.storeTransform ? o.storeTransform(data) : data) };
        return { ...st.media[id] };
      }
      return {};
    },
  };
  return { payload: payload as unknown as Payload, st, log, tenant };
}
type World = ReturnType<typeof world>;

const LOCK_REQ = { transactionID: "tx1" } as const;

function deps(w: World, extra: Record<string, unknown> = {}) {
  return {
    getPayload: async () => w.payload,
    authenticate: (async () => ({ ok: true, engine: { id: 60, hubWrite: true, hubAuthor: extra.engineHubAuthor === true }, tenants: [{ id: 1, slug: "gcv" }] })) as never,
    lock: (async (_a: unknown, fn: (c: { req: unknown; lockSlug: () => Promise<void> }) => Promise<{ ok: boolean; value: Response }>) => {
      w.log.events.push("lock");
      const r = await fn({ req: LOCK_REQ, lockSlug: async () => {} });
      w.log.events.push(r.ok ? "commit" : "kill");
      return r.value;
    }) as never,
    liveTenants: ["gcv"],
    metaTenants: ["gcv"],
    wideTenants: [],
    ...extra,
  };
}

const reqBody = (o: Doc = {}): Doc => ({ tenant: "gcv", actor: ACTOR, expected: { ...OLD }, fields: { ...NEW }, ...o });
async function call(w: World, o: { body?: Doc; raw?: string; extra?: Record<string, unknown>; id?: string; mediaId?: string } = {}) {
  const request = new Request(`http://cms.local/api/hub/articles/${o.id ?? "5"}/live/media/${o.mediaId ?? String(MEDIA_ID)}`, {
    method: "PATCH",
    body: o.raw ?? JSON.stringify(o.body ?? reqBody()),
  });
  const res = await core.handleHubLiveMediaMetaWith(request, { params: Promise.resolve({ id: o.id ?? "5", mediaId: o.mediaId ?? String(MEDIA_ID) }) }, deps(w, o.extra) as never);
  return { status: res.status, body: (await res.json()) as Doc };
}
const activity = (w: World) => w.log.creates.filter((c) => c.collection === "activityLog").map((c) => c.data as Doc);
const articleReads = (w: World) => w.log.reads.filter((r) => r.collection === "articles");
const mediaUpdates = (w: World) => w.log.updates.filter((u) => u.collection === "media");

// ── Happy path ───────────────────────────────────────────────────────────────

test("usage 0 ⇒ write, 200 with usage 0; the write carries only the changed keys, locale en, no disableRevalidate", async () => {
  const w = world({ usage: 0 });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [200, { ok: true, id: 5, tenant: "gcv", mediaId: MEDIA_ID, changed: ["alt"], usage: 0, media: NEW }]);
  const ups = mediaUpdates(w);
  assert.equal(ups.length, 1);
  const u = ups[0]!;
  assert.equal(u.collection, "media");
  assert.equal(u.id, MEDIA_ID);
  assert.deepEqual(u.data, { alt: "New alt", tenant: 1 });
  assert.equal(u.locale, "en");
  assert.equal(u.req, LOCK_REQ);
  assert.equal(u.depth, 0);
  assert.equal(u.overrideAccess, true);
  assert.equal((u.context as Doc | undefined)?.disableRevalidate, undefined, "the Media hook must refresh the readers");
  assert.equal("context" in u, false);
  // The article is never written; its version is untouched.
  assert.equal(w.log.updates.filter((x) => x.collection === "articles").length, 0);
  assert.equal(w.st.main.version, 4);
  // Order: gate 1 outside, then the lock: media row lock → gate 2 → media read → usage → write → re-read → commit.
  assert.deepEqual(w.log.events, [
    "read:latest", "read:main",
    "lock", "rowlock", "read:latest:tx", "read:main", "read:media:tx", "usage", "update:media", "read:media:tx", "commit",
  ]);
  // The row lock is the media row, bound id, on the transaction's session.
  const lockSql = w.log.sql.find((q) => !q.sql.includes("count(*)"))!;
  assert.equal(lockSql.sql, 'SELECT 1 FROM media WHERE id = $1 FOR NO KEY UPDATE');
  assert.deepEqual(lockSql.params, [MEDIA_ID]);
  // The usage statement excludes THIS article and is bound to the tenant.
  const usageSql = w.log.sql.find((q) => q.sql.includes("count(*)"))!;
  assert.deepEqual([usageSql.params[0], usageSql.params[1], usageSql.params[2]], [1, 5, MEDIA_ID]);
});

test("caption / credit cleared with null or blank; several keys at once", async () => {
  const w = world();
  const r = await call(w, { body: reqBody({ fields: { alt: "Old alt", caption: null, credit: "  " } }) });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.changed, ["caption", "credit"]);
  assert.deepEqual(r.body.media, { alt: "Old alt", caption: null, credit: null });
  assert.deepEqual(mediaUpdates(w)[0]!.data, { caption: null, credit: null, tenant: 1 });
});

test("ActivityLog: ONE human_edit row with before / after, no e-mail, only when written", async () => {
  const w = world({ usage: 2 });
  const r = await call(w, { body: reqBody({ actor: { ...ACTOR, id: "u-7" }, confirmShared: true, fields: { alt: "New alt", caption: "New cap", credit: "Old credit" } }) });
  assert.equal(r.status, 200);
  const rows = activity(w);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    eventType: "human_edit",
    tenant: 1,
    actorType: "engine",
    actorUser: undefined,
    actorEngine: 60,
    targetCollection: "media",
    targetId: String(MEDIA_ID),
    fromStatus: undefined,
    toStatus: undefined,
    detail: {
      via: "hub-live-media-meta",
      action: "media_meta",
      articleId: 5,
      fields: ["alt", "caption"],
      before: OLD,
      after: { alt: "New alt", caption: "New cap", credit: "Old credit" },
      usage: 2,
      confirmedShared: true,
      actor: { role: "editor", id: "u-7" },
    },
  });
  assert.equal(JSON.stringify(rows[0]).includes("ed@example.invalid"), false, "no e-mail in the log");
  // without id: actor {role} only
  const w2 = world();
  await call(w2);
  assert.deepEqual((activity(w2)[0]!.detail as Doc).actor, { role: "editor" });
});

test("nothing changed (trim-only) ⇒ 200 changed: [], no write, no usage, no log", async () => {
  const w = world({ usage: 3 });
  const r = await call(w, { body: reqBody({ fields: { alt: "  Old alt ", caption: "Old caption", credit: "Old credit " } }) });
  assert.deepEqual([r.status, r.body], [200, { ok: true, id: 5, tenant: "gcv", mediaId: MEDIA_ID, changed: [], media: OLD }]);
  assert.equal("usage" in r.body, false);
  assert.equal(mediaUpdates(w).length, 0);
  assert.equal(w.log.events.includes("usage"), false, "usage not computed");
  assert.equal(activity(w).length, 0);
});

// ── Shared media ─────────────────────────────────────────────────────────────

test("usage 2 without confirmShared ⇒ 409 shared_media 2, nothing written; with confirmShared ⇒ written", async () => {
  for (const extra of [{}, { confirmShared: false }]) {
    const w = world({ usage: 2 });
    const r = await call(w, { body: reqBody(extra) });
    assert.deepEqual([r.status, r.body], [409, { ok: false, status: "shared_media", usage: 2 }]);
    assert.equal(mediaUpdates(w).length, 0);
    assert.equal(w.log.events.at(-1), "kill");
    assert.equal(activity(w).length, 0);
  }
  const w = world({ usage: 2 });
  const r = await call(w, { body: reqBody({ confirmShared: true }) });
  assert.deepEqual([r.status, r.body], [200, { ok: true, id: 5, tenant: "gcv", mediaId: MEDIA_ID, changed: ["alt"], usage: 2, media: NEW }]);
  assert.equal(mediaUpdates(w).length, 1);
  assert.equal(w.log.events.at(-1), "commit");
});

test("readUsage seam: counted on the lock's transaction, tenant + media bound, THIS article excluded", async () => {
  const seen: unknown[] = [];
  const w = world();
  const r = await call(w, { extra: { readUsage: async (_p: unknown, a: Doc, req: unknown) => { seen.push(a, req); return 1; } } });
  assert.deepEqual([r.status, r.body.status, r.body.usage], [409, "shared_media", 1]);
  assert.deepEqual(seen, [{ tenantId: 1, mediaId: MEDIA_ID, excludeArticleId: 5 }, LOCK_REQ]);
});

// ── Optimistic check ─────────────────────────────────────────────────────────

test("expected ≠ stored ⇒ 409 media_conflict with current; null = blank and trimming do not conflict", async () => {
  const w = world();
  const r = await call(w, { body: reqBody({ expected: { ...OLD, credit: "Someone else" } }) });
  assert.deepEqual([r.status, r.body], [409, { ok: false, status: "media_conflict", current: OLD }]);
  assert.equal(mediaUpdates(w).length, 0);
  assert.equal(w.log.events.includes("usage"), false);
  assert.equal(w.log.events.at(-1), "kill");
  // stored null caption vs expected "" ⇒ no conflict
  const w2 = world({ media: { [MEDIA_ID]: { id: MEDIA_ID, tenant: 1, alt: "Old alt", caption: null, credit: " Old credit " } } });
  const r2 = await call(w2, { body: reqBody({ expected: { alt: " Old alt", caption: "", credit: "Old credit" }, fields: { alt: "New alt", caption: null, credit: "Old credit" } }) });
  assert.equal(r2.status, 200);
  assert.deepEqual(r2.body.changed, ["alt"]);
});

test("post-write mismatch ⇒ rollback (kill) + 409 media_conflict with the pre-write values; no log", async () => {
  const w = world({ storeTransform: (d) => ({ ...d, alt: "Rewritten by a hook" }) });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [409, { ok: false, status: "media_conflict", current: OLD }]);
  assert.equal(w.log.events.at(-1), "kill");
  assert.equal(activity(w).length, 0);
});

// ── Switches, auth, tenant, ids ──────────────────────────────────────────────

test("live switch off ⇒ 403 live reason; meta switch off ⇒ 403 own reason; both before any article read", async () => {
  const w = world();
  const r = await call(w, { extra: { liveTenants: [] } });
  assert.deepEqual([r.status, r.body], [403, { ok: false, status: "feature_disabled", reason: "live edit disabled for tenant" }]);
  assert.equal(articleReads(w).length, 0);
  for (const metaTenants of [[], ["dtw"], ["GCV"], ["*"], ["all"]]) {
    const w2 = world();
    const r2 = await call(w2, { extra: { metaTenants } });
    assert.deepEqual([r2.status, r2.body], [403, { ok: false, status: "feature_disabled", reason: "live media edit disabled for tenant" }]);
    assert.equal(articleReads(w2).length, 0);
    assert.equal(mediaUpdates(w2).length, 0);
  }
});

test("meta switch default: read from HUB_LIVE_MEDIA_META_TENANTS on every call", async () => {
  const prev = process.env.HUB_LIVE_MEDIA_META_TENANTS;
  try {
    for (const [v, status] of [[undefined, 403], ["", 403], ["dtw", 403], ["dtw, gcv", 200]] as const) {
      if (v === undefined) delete process.env.HUB_LIVE_MEDIA_META_TENANTS;
      else process.env.HUB_LIVE_MEDIA_META_TENANTS = v;
      const w = world();
      const r = await call(w, { extra: { metaTenants: undefined } });
      assert.equal(r.status, status, `env ${String(v)}`);
    }
  } finally {
    if (prev === undefined) delete process.env.HUB_LIVE_MEDIA_META_TENANTS;
    else process.env.HUB_LIVE_MEDIA_META_TENANTS = prev;
  }
});

test("hubAuthor key ⇒ 403 forbidden; tenant outside the grant ⇒ 403", async () => {
  const w = world();
  const r = await call(w, { extra: { engineHubAuthor: true } });
  assert.deepEqual([r.status, r.body], [403, { ok: false, status: "forbidden", reason: "author key cannot live-edit" }]);
  const w2 = world();
  const r2 = await call(w2, { body: reqBody({ tenant: "wad" }) });
  assert.equal(r2.status, 403);
  assert.equal(r2.body.status, "forbidden");
  assert.equal(articleReads(w2).length, 0);
});

test("malformed ids ⇒ 404 not_found before any article read", async () => {
  for (const [id, mediaId] of [["abc", "9"], ["0", "9"], ["2147483648", "9"], ["5", "x"], ["5", "-1"], ["5", "1.5"], ["5", "2147483648"], ["5", "09"]]) {
    const w = world();
    const r = await call(w, { id, mediaId });
    assert.deepEqual([r.status, r.body], [404, { ok: false, status: "not_found", reason: "article not found for tenant" }], `${id}/${mediaId}`);
    assert.equal(articleReads(w).length, 0);
  }
});

test("article of another tenant ⇒ 404", async () => {
  const w = world({ main: { tenant: 2 } });
  const r = await call(w);
  assert.equal(r.status, 404);
  assert.equal(mediaUpdates(w).length, 0);
});

test("400 / 413 / 422 parse outcomes pass through before the tenant", async () => {
  const w = world();
  const r = await call(w, { body: reqBody({ extra: 1 }) });
  assert.deepEqual([r.status, r.body], [400, { ok: false, status: "bad_request", reason: "unknown field: extra", field: "extra" }]);
  const r2 = await call(world(), { raw: "{" });
  assert.deepEqual([r2.status, r2.body.status], [400, "bad_request"]);
  const r3 = await call(world(), { raw: JSON.stringify(reqBody({ fields: { ...NEW, caption: "x".repeat(1_000_001) } })) });
  assert.deepEqual([r3.status, r3.body.status], [413, "too_large"]);
  const w4 = world();
  const r4 = await call(w4, { body: reqBody({ fields: { alt: "", caption: null, credit: null } }) });
  assert.deepEqual([r4.status, r4.body], [422, { ok: false, status: "invalid", reason: "one or more fields are invalid", fields: { alt: "required" } }]);
  assert.equal(articleReads(w4).length, 0);
});

// ── The live gate (shared `readGate`) ────────────────────────────────────────

test("live gate: scheduled / hidden / not hub-authored / engine on a non-wide tenant ⇒ 422; draft_diverged ⇒ 409", async () => {
  const cases: [Doc, Doc, Partial<WorldOpts>, number, string][] = [
    [{ workflowStatus: "scheduled" }, {}, {}, 422, "scheduled"],
    [{ workflowStatus: "hidden" }, {}, {}, 422, "status"],
    [{}, {}, { hubAuthorLookup: false }, 422, "not_hub_authored"],
    [{ engineDraftId: "content-engine:gcv:1" }, {}, {}, 422, "not_hub_authored"],
    [{ origin: "engine" }, {}, {}, 422, "origin"],
    [{ origin: "import" }, {}, {}, 422, "origin"],
  ];
  for (const [main, latest, o, status, reason] of cases) {
    const w = world({ main, latest, ...o });
    const r = await call(w);
    assert.deepEqual([r.status, r.body], [status, { ok: false, status: "not_live_editable", reason }], reason);
    assert.equal(w.log.events.includes("lock"), false);
  }
  const w = world({ latest: { version: 5 } });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [409, { ok: false, status: "draft_diverged", reason: "article has unpublished changes" }]);
});

test("wide tenant: an engine article (not hub-authored) passes the gate", async () => {
  const w = world({ main: { origin: "engine", engineDraftId: "content-engine:gcv:2", lastEngine: 9 }, hubAuthorLookup: false });
  const r = await call(w, { extra: { wideTenants: ["gcv"] } });
  assert.equal(r.status, 200);
  assert.equal(mediaUpdates(w).length, 1);
  // non-wide: the same article is refused
  const w2 = world({ main: { origin: "engine", engineDraftId: "content-engine:gcv:2", lastEngine: 9 }, hubAuthorLookup: false });
  assert.equal((await call(w2)).status, 422);
});

test("gate 2 (inside the lock) refuses an article that changed after gate 1", async () => {
  const w = world({ mainLater: { workflowStatus: "hidden" } });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [422, { ok: false, status: "not_live_editable", reason: "status" }]);
  assert.equal(w.log.events.at(-1), "kill");
  assert.equal(mediaUpdates(w).length, 0);
});

// ── Media in the article (hero or body) / of the tenant ──────────────────────

test("media neither the hero nor in the live body ⇒ 422 media_not_in_body before the lock", async () => {
  const w = world({ main: { body: lex(para("No image.")) } });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [422, { ok: false, status: "media_not_in_body" }]);
  assert.equal(w.log.events.includes("lock"), false);
  // another media id in the body does not count
  const w2 = world({ main: { body: lex(up(10)) }, media: { 10: { id: 10, tenant: 1, ...OLD } } });
  assert.equal((await call(w2)).body.status, "media_not_in_body");
  // another hero does not count either; nor does no hero at all
  for (const heroImage of [10, "10", { id: 10 }, { id: null }, {}, null, undefined]) {
    const w3 = world({ main: { body: NO_IMAGE, heroImage }, media: { 10: { id: 10, tenant: 1, ...OLD } } });
    const r3 = await call(w3);
    assert.deepEqual([r3.status, r3.body], [422, { ok: false, status: "media_not_in_body" }], JSON.stringify(heroImage));
    assert.equal(w3.log.events.includes("lock"), false);
    assert.equal(mediaUpdates(w3).length, 0);
  }
});

test("hero-only media (bare id, numeric string, populated doc) ⇒ 200, only the changed keys written", async () => {
  for (const heroImage of [MEDIA_ID, String(MEDIA_ID), { id: MEDIA_ID, alt: "Old alt" }, { id: String(MEDIA_ID) }]) {
    const w = world({ main: { body: NO_IMAGE, heroImage } });
    const r = await call(w);
    assert.deepEqual([r.status, r.body], [200, { ok: true, id: 5, tenant: "gcv", mediaId: MEDIA_ID, changed: ["alt"], usage: 0, media: NEW }], JSON.stringify(heroImage));
    const ups = mediaUpdates(w);
    assert.equal(ups.length, 1);
    assert.equal(ups[0]!.id, MEDIA_ID);
    assert.deepEqual(ups[0]!.data, { alt: "New alt", tenant: 1 });
    assert.equal(ups[0]!.locale, "en");
    assert.equal(ups[0]!.req, LOCK_REQ);
    // The article row is never written: the hero itself is not replaced.
    assert.equal(w.log.updates.filter((x) => x.collection === "articles").length, 0);
    assert.equal(w.log.events.at(-1), "commit");
  }
});

test("hero media: ActivityLog detail carries hero: true; a body image's detail has no hero key", async () => {
  const w = world({ main: { body: NO_IMAGE, heroImage: MEDIA_ID } });
  assert.equal((await call(w)).status, 200);
  assert.equal(activity(w).length, 1);
  assert.deepEqual(activity(w)[0]!.detail, {
    via: "hub-live-media-meta",
    action: "media_meta",
    articleId: 5,
    fields: ["alt"],
    before: OLD,
    after: NEW,
    usage: 0,
    confirmedShared: false,
    hero: true,
    actor: { role: "editor" },
  });
  // in the body, with another hero
  const w2 = world({ main: { heroImage: 10 } });
  assert.equal((await call(w2)).status, 200);
  assert.equal("hero" in (activity(w2)[0]!.detail as Doc), false);
});

test("media both the hero and in the body ⇒ 200; one of the two gone at gate 2 ⇒ still 200", async () => {
  const w = world({ main: { heroImage: MEDIA_ID } });
  const r = await call(w);
  assert.deepEqual([r.status, r.body.changed], [200, ["alt"]]);
  assert.equal(mediaUpdates(w).length, 1);
  assert.equal((activity(w)[0]!.detail as Doc).hero, true);
  // hero replaced after gate 1, still a body image: written, logged as a body image
  const w2 = world({ main: { heroImage: MEDIA_ID }, mainLater: { heroImage: 10 } });
  assert.equal((await call(w2)).status, 200);
  assert.equal("hero" in (activity(w2)[0]!.detail as Doc), false);
  // removed from the body after gate 1, still the hero
  const w3 = world({ main: { heroImage: MEDIA_ID }, mainLater: { body: NO_IMAGE } });
  assert.equal((await call(w3)).status, 200);
});

test("hero replaced or removed between gate 1 and gate 2 ⇒ 422 media_not_in_body inside the lock, no write", async () => {
  for (const later of [10, { id: 10 }, null]) {
    const w = world({ main: { body: NO_IMAGE, heroImage: MEDIA_ID }, mainLater: { heroImage: later } });
    const r = await call(w);
    assert.deepEqual([r.status, r.body], [422, { ok: false, status: "media_not_in_body" }], JSON.stringify(later));
    assert.ok(w.log.events.includes("lock"), "gate 1 passed");
    assert.equal(w.log.events.at(-1), "kill");
    assert.equal(mediaUpdates(w).length, 0);
    assert.equal(activity(w).length, 0);
  }
});

test("hero media used by another article ⇒ 409 shared_media, then 200 with confirmShared", async () => {
  const main = { body: NO_IMAGE, heroImage: MEDIA_ID };
  const w = world({ main, usage: 1 });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [409, { ok: false, status: "shared_media", usage: 1 }]);
  assert.equal(mediaUpdates(w).length, 0);
  assert.equal(w.log.events.at(-1), "kill");
  // The count excludes THIS article, so its own hero never asks for the second confirmation.
  const usageSql = w.log.sql.find((q) => q.sql.includes("count(*)"))!;
  assert.deepEqual(usageSql.params.slice(0, 3), [1, 5, MEDIA_ID]);
  const w2 = world({ main, usage: 1 });
  const r2 = await call(w2, { body: reqBody({ confirmShared: true }) });
  assert.deepEqual([r2.status, r2.body], [200, { ok: true, id: 5, tenant: "gcv", mediaId: MEDIA_ID, changed: ["alt"], usage: 1, media: NEW }]);
  assert.equal(mediaUpdates(w2).length, 1);
});

test("hero media of another tenant or missing ⇒ 404 (media reason), nothing written", async () => {
  for (const doc of [{ id: MEDIA_ID, tenant: 2, ...OLD }, undefined]) {
    const w = world({ main: { body: NO_IMAGE, heroImage: MEDIA_ID }, media: { [MEDIA_ID]: doc } });
    const r = await call(w);
    assert.deepEqual([r.status, r.body], [404, { ok: false, status: "not_found", reason: "media not found for tenant" }]);
    assert.equal(mediaUpdates(w).length, 0);
    assert.equal(w.log.events.at(-1), "kill");
  }
});

test("media removed from the body between gate 1 and gate 2 ⇒ 422 media_not_in_body inside the lock", async () => {
  const w = world({ mainLater: { body: lex(para("Image removed.")) } });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [422, { ok: false, status: "media_not_in_body" }]);
  assert.equal(w.log.events.at(-1), "kill");
  assert.equal(mediaUpdates(w).length, 0);
});

test("a nested upload node (inside a list item) counts as in the body", async () => {
  const nested = lex({ type: "list", listType: "bullet", children: [{ type: "listitem", children: [up(MEDIA_ID)] }] });
  const w = world({ main: { body: nested } });
  assert.equal((await call(w)).status, 200);
});

test("media of another tenant or missing ⇒ 404 (media reason), nothing written", async () => {
  const w = world({ media: { [MEDIA_ID]: { id: MEDIA_ID, tenant: 2, ...OLD } } });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [404, { ok: false, status: "not_found", reason: "media not found for tenant" }]);
  assert.equal(mediaUpdates(w).length, 0);
  assert.equal(w.log.events.at(-1), "kill");
  const w2 = world({ media: { [MEDIA_ID]: undefined } });
  assert.equal((await call(w2)).status, 404);
});

// ── Failures ─────────────────────────────────────────────────────────────────

test("no transaction session ⇒ 500 internal_error, nothing written", async () => {
  const w = world({ noSession: true });
  const r = await call(w);
  assert.deepEqual([r.status, r.body], [500, { ok: false, status: "internal_error" }]);
  assert.equal(mediaUpdates(w).length, 0);
  assert.equal(activity(w).length, 1, "only the integration_error row");
  assert.equal(activity(w)[0]!.eventType, "integration_error");
});

test("write errors: lock timeout ⇒ 503 busy; ValidationError ⇒ 422 invalid; anything else ⇒ 500", async () => {
  const busyErr = Object.assign(new Error("lock"), { code: "55P03" });
  const w = world({ updateThrows: busyErr });
  assert.deepEqual([(await call(w)).status], [503]);
  assert.equal(w.log.events.at(-1), "kill");
  const valErr = Object.assign(new Error("x"), { name: "ValidationError", data: { errors: [{ path: "alt", message: "bad" }] } });
  const r2 = await call(world({ updateThrows: valErr }));
  assert.deepEqual([r2.status, r2.body], [422, { ok: false, status: "invalid", reason: "one or more fields are invalid", fields: { alt: "invalid" } }]);
  const w3 = world({ updateThrows: new TypeError("boom") });
  const r3 = await call(w3);
  assert.deepEqual([r3.status, r3.body], [500, { ok: false, status: "internal_error" }]);
  assert.equal(activity(w3).filter((a) => a.eventType === "human_edit").length, 0);
});

test("lock busy ⇒ 503 busy, no activity row", async () => {
  const w = world();
  const r = await call(w, { extra: { lock: async () => new Response(JSON.stringify({ ok: false, status: "busy" }), { status: 503 }) } });
  assert.deepEqual([r.status, r.body], [503, { ok: false, status: "busy" }]);
  assert.equal(activity(w).length, 0);
});

test("lockMediaRow / defaultReadUsage: the transaction's session, bound values", async () => {
  const seen: { sql: string; params: unknown[] }[] = [];
  const payload = { db: { sessions: { t9: { db: { execute: async (q: unknown) => { seen.push(render(q)); return { rows: [{ uses: "4" }] }; } } } } } } as unknown as Payload;
  const req = { transactionID: "t9" } as never;
  await core.lockMediaRow(payload, 77, req);
  assert.deepEqual({ sql: seen[0]!.sql, params: seen[0]!.params }, { sql: "SELECT 1 FROM media WHERE id = $1 FOR NO KEY UPDATE", params: [77] });
  assert.equal(await core.defaultReadUsage(payload, { tenantId: 3, mediaId: 77, excludeArticleId: 12 }, req), 4);
  assert.deepEqual(seen[1]!.params.slice(0, 3), [3, 12, 77]);
  await assert.rejects(core.lockMediaRow(payload, 77, undefined), /no transaction session/);
  await assert.rejects(core.defaultReadUsage({ db: { sessions: { t9: { db: { execute: async () => ({}) } } } } } as unknown as Payload, { tenantId: 3, mediaId: 77, excludeArticleId: 12 }, req), /unexpected query result shape/);
});
