import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, engineSlugFromDraftId, engineToTenantSlug, parseFocalCsv, runFocalRows, summarize, type RunDeps } from "./apply-hero-focal";

const H = "articleId,publication,engineDraftId,people,focalX,focalY,width,height";

test("engine slug → tenant slug", () => {
  assert.equal(engineToTenantSlug("briefasia"), "brief-asia");
  assert.equal(engineToTenantSlug("wad"), "wad");
  assert.equal(engineToTenantSlug("dtw"), "dtw");
  assert.equal(engineSlugFromDraftId("content-engine:wad:abc-123"), "wad");
  assert.equal(engineSlugFromDraftId("wad:abc"), null);
});

test("CSV parsing keeps good rows and ignores bad ones", () => {
  const csv = [
    H,
    "a1,wad,content-engine:wad:a1,1,30,20,1200,800",
    "a2,briefasia,content-engine:briefasia:a2,0,,,1200,800",
    "a3,wad,content-engine:wad:a3,1,101,20,1,1",
    "a4,wad,content-engine:dtw:a4,1,30,20,1,1",
    "a5,wad,bogus,1,30,20,1,1",
    "a6,wad,content-engine:wad:a6,1,30,,1,1",
    "a7,wad,content-engine:wad:a7,1,30.5,20,1,1",
    "a8,wad,content-engine:wad:a8,1,30",
    "",
  ].join("\n");
  const p = parseFocalCsv(csv);
  assert.deepEqual(p.rows.map((r) => r.articleId), ["a1", "a2"]);
  assert.deepEqual(p.rows[0]!.focal, { x: 30, y: 20 });
  assert.equal(p.rows[1]!.focal, null);
  assert.equal(p.rows[1]!.tenantSlug, "brief-asia");
  assert.deepEqual(p.bad.map((b) => b.reason), ["focal_value", "engine_draft_id_publication_mismatch", "engine_draft_id_shape", "focal_half_empty", "focal_value", "column_count"]);
  assert.throws(() => parseFocalCsv("articleId,publication\n"), /missing column/);
});

test("decision: update / skip-already-set / skip-no-focal", () => {
  assert.equal(decide({ x: 30, y: 20 }, 50, 50), "update");
  assert.equal(decide({ x: 30, y: 20 }, null, null), "update");
  assert.equal(decide({ x: 30, y: 20 }, 40, 50), "skip-already-set");
  assert.equal(decide(null, 50, 50), "skip-no-focal");
});

function fakeDeps(updates: unknown[]): RunDeps {
  return {
    tenantId: async (s) => (s === "wad" ? 1 : s === "brief-asia" ? 2 : null),
    findByDraftId: async (t, d) => (d.endsWith(":a1") ? { id: 10, heroImage: 100 } : d.endsWith(":a2") ? { id: 11, heroImage: { id: 101 } } : d.endsWith(":a3") ? { id: 12, heroImage: null } : null),
    findById: async (t, id) => (id === "77" && t === 2 ? { id: 77, heroImage: 100 } : null),
    media: async (id) => (id === 100 ? { id, tenant: 1, focalX: 50, focalY: 50 } : { id, tenant: 1, focalX: 10, focalY: 90 }),
    updateMediaFocal: async (id, cols) => { updates.push({ id, cols }); },
  };
}

const runCsv = [
  "articleId,publication,engineDraftId,people,focalX,focalY,width,height,cmsPostId",
  "a1,wad,content-engine:wad:a1,1,30,20,1,1,",
  "a2,wad,content-engine:wad:a2,1,30,20,1,1,",
  "a3,wad,content-engine:wad:a3,1,30,20,1,1,",
  "a4,wad,content-engine:wad:a4,1,30,20,1,1,",
  "a9,wad,content-engine:wad:a9,0,,,1,1,",
  "b1,briefasia,,1,30,20,1,1,77",
].join("\n");

test("dry run never calls update", async () => {
  const updates: unknown[] = [];
  const res = await runFocalRows(parseFocalCsv(runCsv).rows, fakeDeps(updates), { apply: false });
  assert.equal(updates.length, 0);
  assert.deepEqual(res.map((r) => r.outcome), ["would-update", "skipped-already-set", "no-hero", "not-found", "skipped-no-focal", "error"]);
  assert.equal(summarize(res).wad!["would-update"], 1);
});

test("apply writes only unset focal, tenant filter and limit work", async () => {
  const updates: unknown[] = [];
  const res = await runFocalRows(parseFocalCsv(runCsv).rows, fakeDeps(updates), { apply: true, tenants: ["wad"] });
  assert.deepEqual(updates, [{ id: 100, cols: { focalX: 30, focalY: 20 } }]);
  assert.equal(res.at(-1)!.outcome, "skipped-tenant");
  const lim = await runFocalRows(parseFocalCsv(runCsv).rows, fakeDeps([]), { apply: false, limit: 1 });
  assert.equal(lim.length, 1);
});
