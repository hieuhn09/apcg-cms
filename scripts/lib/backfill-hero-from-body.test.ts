import { test } from "node:test";
import assert from "node:assert/strict";
import { bodyMediaIds, decide, firstBodyMediaId, resultCsv, runBackfill, summarize, type Candidate, type MediaInfo, type RunDeps, type WriteResult } from "./backfill-hero-from-body";

const body = (...children: unknown[]) => ({ root: { type: "root", children } });
const p = (text: string) => ({ type: "paragraph", children: [{ type: "text", text }] });
const up = (value: unknown, relationTo = "media") => ({ type: "upload", relationTo, value });

test("first body image: document order, nested, value shapes", () => {
  assert.equal(firstBodyMediaId(body(p("a"), up(7), up(9))), 7);
  assert.equal(firstBodyMediaId(body(p("a"), { type: "list", children: [{ type: "listitem", children: [up({ id: 12 })] }] }, up(3))), 12);
  assert.equal(firstBodyMediaId(body(up("44"))), 44);
  assert.equal(firstBodyMediaId(body(up(5, "videoMedia"), up(6))), 6);
  assert.equal(firstBodyMediaId(body(up(null), up({}), up(8))), 8);
  assert.equal(firstBodyMediaId(body(p("no images"))), null);
  assert.equal(firstBodyMediaId(null), null);
  assert.equal(firstBodyMediaId({}), null);
  assert.deepEqual(bodyMediaIds(body(up(7), p("x"), up(7), up(9))), [7, 9]);
});

test("decision rules", () => {
  const m = (o: Partial<MediaInfo> = {}): MediaInfo => ({ id: 1, tenant: 3, mimeType: "image/jpeg", width: 1560, ...o });
  assert.equal(decide(3, null, null), "no-body-image");
  assert.equal(decide(3, 1, null), "media-missing");
  assert.equal(decide(3, 1, m({ tenant: 4 })), "media-other-tenant");
  assert.equal(decide(3, 1, m({ tenant: { id: 3 } })), "would-update");
  assert.equal(decide("3", 1, m()), "would-update");
  assert.equal(decide(3, 1, m({ mimeType: "application/pdf" })), "media-not-image");
  assert.equal(decide(3, 1, m({ width: 400 })), "media-too-small");
  assert.equal(decide(3, 1, m({ width: 400 }), 300), "would-update");
  assert.equal(decide(3, 1, m({ width: undefined, mimeType: undefined })), "would-update");
});

function fakeDeps(writeResult: (id: number | string) => WriteResult = () => ({ status: "updated" })) {
  const writes: Array<[number | string, number]> = [];
  const arts: Candidate[] = [
    { id: 1, slug: "a", title: "A, with comma", workflowStatus: "published", body: body(up(10)) },
    { id: 2, slug: "b", title: "B", workflowStatus: "published", body: body(p("text only")) },
    { id: 3, slug: "c", title: "C", workflowStatus: "draft", body: body(up(11)) },
    { id: 4, slug: "d", title: "D", workflowStatus: "published", body: body(up(12)) },
    { id: 5, slug: "e", title: "E", workflowStatus: "published", body: body(up(13)) },
  ];
  const media: Record<number, MediaInfo> = {
    10: { id: 10, tenant: 3, mimeType: "image/jpeg", width: 1560, filename: "a.jpeg" },
    11: { id: 11, tenant: 3, mimeType: "image/jpeg", width: 1200, filename: "c.jpeg" },
    12: { id: 12, tenant: 9, mimeType: "image/jpeg", width: 1200, filename: "d.jpeg" },
    13: { id: 13, tenant: 3, mimeType: "image/png", width: 2000, filename: "e.png" },
  };
  const deps: RunDeps = {
    tenantId: async (s) => (s === "wad" ? 3 : null),
    candidates: async () => arts,
    media: async (id) => media[id] ?? null,
    write: async (_t, id, mid) => {
      writes.push([id, mid]);
      return writeResult(id);
    },
  };
  return { deps, writes };
}

test("dry run never writes and reports would-update", async () => {
  const { deps, writes } = fakeDeps();
  const r = await runBackfill(deps, { apply: false, tenants: ["wad"] });
  assert.equal(writes.length, 0);
  assert.deepEqual(r.map((x) => x.outcome), ["would-update", "no-body-image", "would-update", "media-other-tenant", "would-update"]);
  assert.deepEqual(summarize(r), { wad: { "would-update": 3, "no-body-image": 1, "media-other-tenant": 1 } });
});

test("apply writes only eligible rows, honours status filter and limit, surfaces write outcomes", async () => {
  const { deps, writes } = fakeDeps((id) => (id === 5 ? { status: "skip-draft-diverged", detail: "draft_diverged" } : { status: "updated" }));
  const r = await runBackfill(deps, { apply: true, tenants: ["wad"], statuses: ["published"] });
  assert.deepEqual(writes, [[1, 10], [5, 13]]);
  assert.deepEqual(r.map((x) => [x.articleId, x.outcome]), [[1, "updated"], [2, "no-body-image"], [4, "media-other-tenant"], [5, "skip-draft-diverged"]]);

  const limited = fakeDeps();
  const r2 = await runBackfill(limited.deps, { apply: true, tenants: ["wad"], limit: 1 });
  assert.equal(limited.writes.length, 1);
  assert.deepEqual(r2.filter((x) => x.detail === "limit reached").map((x) => x.articleId), [3, 5]);
});

test("falls back to the next usable body image; reports the first failure when none is usable", async () => {
  const { deps, writes } = fakeDeps();
  deps.candidates = async () => [
    { id: 7, slug: "g", title: "G", workflowStatus: "published", body: body(up(20), up(12), up(10)) },
    { id: 8, slug: "h", title: "H", workflowStatus: "published", body: body(up(20), up(12)) },
  ];
  const base = deps.media;
  deps.media = async (id) => (id === 20 ? { id: 20, tenant: 3, mimeType: "image/png", width: 120, filename: "logo.png" } : base(id));
  const r = await runBackfill(deps, { apply: true, tenants: ["wad"] });
  assert.deepEqual(writes, [[7, 10]]);
  assert.equal(r[0]!.outcome, "updated");
  assert.equal(r[0]!.mediaId, 10);
  assert.equal(r[0]!.mediaFilename, "a.jpeg");
  assert.equal(r[1]!.outcome, "media-too-small");
  assert.equal(r[1]!.mediaId, 20);
});

test("a throwing write becomes an error row; unknown tenant throws", async () => {
  const { deps } = fakeDeps();
  deps.write = async () => {
    throw new Error("boom");
  };
  const r = await runBackfill(deps, { apply: true, tenants: ["wad"], statuses: ["published"] });
  assert.equal(r[0]!.outcome, "error");
  assert.match(r[0]!.detail, /boom/);
  await assert.rejects(runBackfill(deps, { apply: false, tenants: ["nope"] }), /tenant not found/);
});

test("result CSV quotes cells", async () => {
  const { deps } = fakeDeps();
  const csv = resultCsv(await runBackfill(deps, { apply: false, tenants: ["wad"] }));
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], "tenant,articleId,slug,title,workflowStatus,mediaId,mediaFilename,mediaWidth,outcome,detail");
  assert.equal(lines[1], 'wad,1,a,"A, with comma",published,10,a.jpeg,1560,would-update,');
});
