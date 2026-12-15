/**
 * Unit tests for the single-home pillar hooks with a fake `req` (no DB).
 *
 *   npm run test:single-home
 *
 * Articles `beforeChange` (D-A effective state, D-C keying, G80/G81/G85),
 * the secondary-row / SubSections field validators (G54/G59/G77/G94), the
 * secondary-pillar filterOptions (fail open), and the Pillars row guards (V5).
 */
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  singleHomePillar,
  makeSecondaryRowPillarValidate,
  makeSubSectionPillarValidate,
  makeArticleAuthorValidate,
  secondaryPillarFilterOptions,
} from "./single-home-pillar";
import { pillarRowGuardBeforeChange, pillarRowGuardBeforeDelete } from "./single-home-pillar-row-guard";
import { isSingleHomeRuleError, humanErrorMessage } from "../lib/single-home-pillars";

const V1 = 'pillar rule: "pressroom" is a single-home pillar: an article filed there cannot also have secondary sections.';
const V2 = 'pillar rule: "pressroom" is a single-home pillar: an article filed there cannot have a sub-section.';
const V3 = 'pillar rule: "pressroom" is a single-home pillar: it cannot be added as a secondary section to another article.';
const V4 = 'pillar rule: "pressroom" is a single-home pillar: it cannot have sub-sections.';
const V6 = 'pillar rule: "pressroom" is a single-home pillar: an article filed there cannot be marked exclusive.';

type Doc = Record<string, unknown>;
// 10 = brief-asia pressroom (single-home), 11 = brief-asia asia, 12 = wad pressroom, 13 = gcv finance,
// 14 = gcv pressroom (single-home since GCV Pressroom parity), 15 = gtp press-room (single-home),
// 16 = gtp events-awards (NOT single-home; engine-blocked until 02-12-26, engine-writable since),
// 17 = vowasia press-room (single-home), 18 = vowasia real-weddings (ordinary),
// 12 = wad pressroom is single-home since 20-10-26 (WAD Pressroom parity), 20 = wad architecture (ordinary),
// 19 = world-travel-brief pressroom (fixture only, NOT single-home: the negative control),
// 21 = dtw pressroom (single-home since 04-11-26, OTW Pressroom), 22 = dtw ai (ordinary)
const PILLARS: Doc[] = [
  { id: 10, slug: "pressroom", tenant: 1 },
  { id: 11, slug: "asia", tenant: 1 },
  { id: 12, slug: "pressroom", tenant: 2 },
  { id: 13, slug: "finance", tenant: 3 },
  { id: 14, slug: "pressroom", tenant: 3 },
  { id: 15, slug: "press-room", tenant: 4 },
  { id: 16, slug: "events-awards", tenant: 4 },
  { id: 17, slug: "press-room", tenant: 5 },
  { id: 18, slug: "real-weddings", tenant: 5 },
  { id: 19, slug: "pressroom", tenant: 6 },
  { id: 20, slug: "architecture", tenant: 2 },
  { id: 21, slug: "pressroom", tenant: 7 },
  { id: 22, slug: "ai", tenant: 7 },
];
const TENANTS: Doc[] = [
  { id: 1, slug: "brief-asia" },
  { id: 2, slug: "wad" },
  { id: 3, slug: "gcv" },
  { id: 4, slug: "gtp" },
  { id: 5, slug: "vowasia" },
  { id: 6, slug: "world-travel-brief" },
  { id: 7, slug: "dtw" },
];

interface FakeReq {
  payload: {
    find: (a: Record<string, unknown>) => Promise<{ docs: Doc[] }>;
    findByID: (a: Record<string, unknown>) => Promise<Doc | null>;
    count: (a: Record<string, unknown>) => Promise<{ totalDocs: number }>;
    countVersions: (a: Record<string, unknown>) => Promise<{ totalDocs: number }>;
  };
  context: Record<string, unknown>;
  t?: undefined;
  calls: Array<{ op: string; args: Record<string, unknown> }>;
}

function makeReq(opts: { counts?: Partial<Record<string, number>>; failFind?: boolean; context?: Record<string, unknown> } = {}): FakeReq {
  const calls: FakeReq["calls"] = [];
  const ids = (a: Record<string, unknown>) => ((a.where as { id: { in: unknown[] } }).id.in).map(String);
  return {
    calls,
    context: opts.context ?? {},
    payload: {
      find: async (a) => {
        calls.push({ op: "find", args: a });
        if (opts.failFind) throw new Error("db down");
        const src = a.collection === "pillars" ? PILLARS : a.collection === "tenants" ? TENANTS : [];
        return { docs: src.filter((d) => ids(a).includes(String(d.id))) };
      },
      findByID: async (a) => {
        calls.push({ op: "findByID", args: a });
        return PILLARS.find((p) => String(p.id) === String(a.id)) ?? null;
      },
      count: async (a) => {
        calls.push({ op: "count", args: a });
        return { totalDocs: opts.counts?.[a.collection as string] ?? 0 };
      },
      countVersions: async (a) => {
        calls.push({ op: "countVersions", args: a });
        return { totalDocs: opts.counts?.versions ?? 0 };
      },
    },
  };
}

const collection = { slug: "articles" };

async function run(args: { operation: "create" | "update"; data: Doc; originalDoc?: Doc; req?: FakeReq }) {
  const req = args.req ?? makeReq();
  const out = await (singleHomePillar as unknown as (a: Record<string, unknown>) => Promise<unknown>)({
    data: args.data,
    originalDoc: args.originalDoc ?? {},
    operation: args.operation,
    req,
    collection,
    context: req.context,
  });
  return { out, req };
}

async function rejectsWith(p: Promise<unknown>, message: string) {
  await assert.rejects(p, (err: unknown) => {
    assert.equal(isSingleHomeRuleError(err), true, `not a single-home error: ${String(err)}`);
    assert.equal(humanErrorMessage(err), message);
    return true;
  });
}

describe("Articles beforeChange hook: create (always evaluated)", () => {
  it("plain create uses originalDoc = {} (G81/G92) and is evaluated", async () => {
    await rejectsWith(run({ operation: "create", data: { pillar: 10, secondarySections: [{ pillar: 11 }] }, originalDoc: {} }), V1);
    await rejectsWith(run({ operation: "create", data: { pillar: 10, subSection: 5 } }), V2);
    await rejectsWith(run({ operation: "create", data: { pillar: 11, secondarySections: [{ pillar: 10 }] } }), V3);
    await rejectsWith(run({ operation: "create", data: { pillar: 10, exclusive: true } }), V6);
  });
  it("create with absent keys = empty; valid pressroom-only create passes", async () => {
    const { out } = await run({ operation: "create", data: { pillar: 10, title: "x" } });
    assert.deepEqual(out, { pillar: 10, title: "x" });
  });
  it("explicit [] / null are empty", async () => {
    const { out } = await run({ operation: "create", data: { pillar: 10, subSection: null, secondarySections: [], exclusive: false } });
    assert.ok(out);
  });
  it("DUPLICATE (operation create, originalDoc = source doc) is always evaluated (G81)", async () => {
    const source = { id: 99, pillar: 10, subSection: null, secondarySections: [{ id: "r1", pillar: 10 }] };
    await rejectsWith(run({ operation: "create", data: { ...source }, originalDoc: source }), V1);
  });
  it("draft-partial create (only pillar + secondarySections) is evaluated", async () => {
    await rejectsWith(run({ operation: "create", data: { secondarySections: [{ pillar: 10 }] } }), V3);
  });
  it("client sends a foreign data.tenant: rule still keyed on the pillar docs (D-C)", async () => {
    await rejectsWith(run({ operation: "create", data: { tenant: 2, pillar: 10, subSection: 4 } }), V2);
    await rejectsWith(run({ operation: "create", data: { tenant: 1, pillar: 12, subSection: 4 } }), V2);
    const { out } = await run({ operation: "create", data: { tenant: 1, pillar: 19, subSection: 4, secondarySections: [{ pillar: 11 }] } });
    assert.ok(out); // world-travel-brief pressroom is not single-home even when data.tenant claims brief-asia
  });
});

describe("Articles beforeChange hook: tenant keying negative controls", () => {
  it("world-travel-brief pressroom (primary or secondary) is NOT blocked", async () => {
    assert.ok((await run({ operation: "create", data: { pillar: 19, subSection: 4, secondarySections: [{ pillar: 13 }], exclusive: true } })).out);
    assert.ok((await run({ operation: "create", data: { pillar: 13, secondarySections: [{ pillar: 19 }] } })).out);
  });
  it("wad pressroom IS blocked (V1 secondary, V2 sub-section, V3 as secondary, V6 exclusive)", async () => {
    await rejectsWith(run({ operation: "create", data: { pillar: 12, secondarySections: [{ pillar: 20 }] } }).then((r) => r.out), V1);
    await rejectsWith(run({ operation: "create", data: { pillar: 12, subSection: 4 } }).then((r) => r.out), V2);
    await rejectsWith(run({ operation: "create", data: { pillar: 20, secondarySections: [{ pillar: 12 }] } }).then((r) => r.out), V3);
    await rejectsWith(run({ operation: "create", data: { pillar: 12, exclusive: true } }).then((r) => r.out), V6);
    assert.ok((await run({ operation: "create", data: { pillar: 12 } })).out);
  });
  it("dtw pressroom IS blocked (V1 secondary, V2 sub-section, V3 as secondary, V6 exclusive)", async () => {
    await rejectsWith(run({ operation: "create", data: { pillar: 21, secondarySections: [{ pillar: 22 }] } }).then((r) => r.out), V1);
    await rejectsWith(run({ operation: "create", data: { pillar: 21, subSection: 4 } }).then((r) => r.out), V2);
    await rejectsWith(run({ operation: "create", data: { pillar: 22, secondarySections: [{ pillar: 21 }] } }).then((r) => r.out), V3);
    await rejectsWith(run({ operation: "create", data: { pillar: 21, exclusive: true } }).then((r) => r.out), V6);
    assert.ok((await run({ operation: "create", data: { pillar: 21 } })).out);
    assert.ok((await run({ operation: "create", data: { pillar: 22, subSection: 4 } })).out);
  });
  it("gcv pressroom IS blocked (V1 secondary, V2 sub-section, V3 as secondary, V6 exclusive)", async () => {
    await rejectsWith(run({ operation: "create", data: { pillar: 14, secondarySections: [{ pillar: 13 }] } }).then((r) => r.out), V1);
    await rejectsWith(run({ operation: "create", data: { pillar: 14, subSection: 4 } }).then((r) => r.out), V2);
    await rejectsWith(run({ operation: "create", data: { pillar: 13, secondarySections: [{ pillar: 14 }] } }).then((r) => r.out), V3);
    await rejectsWith(run({ operation: "create", data: { pillar: 14, exclusive: true } }).then((r) => r.out), V6);
    assert.ok((await run({ operation: "create", data: { pillar: 14 } })).out);
  });
  it("no tenant lookup when no referenced slug is in the single-home union (G79b)", async () => {
    const { req } = await run({ operation: "create", data: { pillar: 13, secondarySections: [{ pillar: 11 }] } });
    assert.deepEqual(req.calls.map((c) => c.args.collection), ["pillars"]);
  });
});

describe("Articles beforeChange hook: vowasia press-room", () => {
  const VA = (rule: string) => `pillar rule: "press-room" is a single-home pillar: ${rule}`;
  it("vowasia press-room IS blocked (V1 secondary, V2 sub-section, V3 as secondary); press-room alone passes", async () => {
    await rejectsWith(run({ operation: "create", data: { pillar: 17, secondarySections: [{ pillar: 18 }] } }).then((r) => r.out), VA("an article filed there cannot also have secondary sections."));
    await rejectsWith(run({ operation: "create", data: { pillar: 17, subSection: 4 } }).then((r) => r.out), VA("an article filed there cannot have a sub-section."));
    await rejectsWith(run({ operation: "create", data: { pillar: 18, secondarySections: [{ pillar: 17 }] } }).then((r) => r.out), VA("it cannot be added as a secondary section to another article."));
    assert.ok((await run({ operation: "create", data: { pillar: 17 } })).out);
  });
  it("an ordinary vowasia pillar keeps its sub-section (only press-room is single-home in the CMS)", async () => {
    assert.ok((await run({ operation: "create", data: { pillar: 18, subSection: 4 } })).out);
  });
});

describe("Articles beforeChange hook: update (D-A effective state)", () => {
  const legacy = { id: 1, pillar: 10, subSection: 5, secondarySections: [{ id: "r1", pillar: 11 }], exclusive: true };
  it("unchanged taxonomy (equal) is exempt with ZERO lookups", async () => {
    const req = makeReq({ failFind: true });
    const { out } = await run({ operation: "update", data: { workflowStatus: "hidden", pillar: 10, subSection: 5, secondarySections: [{ id: "r1", pillar: { id: 11 } }], exclusive: true }, originalDoc: legacy, req });
    assert.ok(out);
    assert.equal(req.calls.length, 0);
  });
  it("status-only write with absent keys (effectively equal) is exempt with zero lookups", async () => {
    const req = makeReq({ failFind: true });
    const { out } = await run({ operation: "update", data: { workflowStatus: "published" }, originalDoc: legacy, req });
    assert.ok(out);
    assert.equal(req.calls.length, 0);
  });
  it("populated-object originalDoc vs id data is normalised (no change)", async () => {
    const req = makeReq({ failFind: true });
    const populated = { pillar: { id: 11, slug: "asia" }, subSection: null, secondarySections: [] };
    const { out } = await run({ operation: "update", data: { pillar: 11, secondarySections: [] }, originalDoc: populated, req });
    assert.ok(out);
    assert.equal(req.calls.length, 0);
  });
  it("changed secondarySections is evaluated", async () => {
    await rejectsWith(run({ operation: "update", data: { secondarySections: [{ pillar: 10 }] }, originalDoc: { pillar: 11, secondarySections: [] } }), V3);
  });
  it("changed subSection is evaluated", async () => {
    await rejectsWith(run({ operation: "update", data: { subSection: 6 }, originalDoc: { pillar: 10, subSection: null } }), V2);
  });
  it("primary change to pressroom is evaluated against the EFFECTIVE stored rows", async () => {
    await rejectsWith(run({ operation: "update", data: { pillar: 10 }, originalDoc: { pillar: 11, secondarySections: [{ id: "r", pillar: 13 }] } }), V1);
  });
  it("draft-partial update {secondarySections} on a pressroom primary is evaluated", async () => {
    await rejectsWith(run({ operation: "update", data: { secondarySections: [{ pillar: 11 }] }, originalDoc: { pillar: 10, secondarySections: [] } }), V1);
  });
  it("PATCH secondarySections: [] on a pressroom primary passes", async () => {
    const { out } = await run({ operation: "update", data: { secondarySections: [] }, originalDoc: { pillar: 10, secondarySections: [] } });
    assert.ok(out);
  });
  it("restoreVersion: data = restored version, originalDoc = current latest; changed => evaluated", async () => {
    const restored = { pillar: 10, subSection: null, secondarySections: [{ id: "x", pillar: 11 }] };
    await rejectsWith(run({ operation: "update", data: restored, originalDoc: { pillar: 11, secondarySections: [] } }), V1);
  });
  it("req.context flags (systemWrite/hubWrite/translationWrite) are NOT honoured", async () => {
    const req = makeReq({ context: { systemWrite: true, hubWrite: true, translationWrite: true } });
    await rejectsWith(run({ operation: "update", data: { subSection: 6 }, originalDoc: { pillar: 10 }, req }), V2);
  });
  it("lookup errors propagate on a taxonomy change (fail closed)", async () => {
    await assert.rejects(run({ operation: "update", data: { pillar: 10 }, originalDoc: { pillar: 11 }, req: makeReq({ failFind: true }) }), /db down/);
  });
});

describe("Articles beforeChange hook: V6 exclusive (C10)", () => {
  it("existing pressroom article patched with exclusive:true is blocked", async () => {
    await rejectsWith(run({ operation: "update", data: { exclusive: true }, originalDoc: { pillar: 10, exclusive: false } }), V6);
  });
  it("unchanged exclusive:true legacy doc patched only for status is NOT re-blocked", async () => {
    const req = makeReq({ failFind: true });
    const { out } = await run({ operation: "update", data: { workflowStatus: "hidden" }, originalDoc: { pillar: 10, exclusive: true }, req });
    assert.ok(out);
    assert.equal(req.calls.length, 0);
  });
  it("a flip to false never triggers evaluation (G79a)", async () => {
    const req = makeReq({ failFind: true });
    const { out } = await run({ operation: "update", data: { exclusive: false }, originalDoc: { pillar: 10, exclusive: true, secondarySections: [{ pillar: 11 }] }, req });
    assert.ok(out);
    assert.equal(req.calls.length, 0);
  });
  it("G64: exclusive:true article with another primary, PATCH {pillar: pressroom} is blocked", async () => {
    await rejectsWith(run({ operation: "update", data: { pillar: 10 }, originalDoc: { pillar: 11, exclusive: true } }), V6);
  });
});

describe("Articles beforeChange hook: restore bypass (G85)", () => {
  const ctx = () => ({ isRestoringVersion: true });
  it("isRestoringVersion + data={pillar} with stored subSection -> V2", async () => {
    await rejectsWith(run({ operation: "update", data: { pillar: 10 }, originalDoc: { pillar: 11, subSection: 5 }, req: makeReq({ context: ctx() }) }), V2);
  });
  it("isRestoringVersion + data={pillar} with stored secondary rows -> V1", async () => {
    await rejectsWith(run({ operation: "update", data: { pillar: 10 }, originalDoc: { pillar: 11, secondarySections: [{ id: "a", pillar: 13 }] }, req: makeReq({ context: ctx() }) }), V1);
  });
  it("isRestoringVersion + data={pillar} with stored exclusive:true -> V6", async () => {
    await rejectsWith(run({ operation: "update", data: { pillar: 10 }, originalDoc: { pillar: 11, exclusive: true }, req: makeReq({ context: ctx() }) }), V6);
  });
  it("data lacking pillar, stored primary = pressroom, new secondary rows -> evaluated on the effective state", async () => {
    await rejectsWith(run({ operation: "update", data: { secondarySections: [{ pillar: 11 }] }, originalDoc: { pillar: 10 }, req: makeReq({ context: ctx() }) }), V1);
  });
});

describe("Articles beforeChange hook: fail-closed normaliser through the hook (G80/G86)", () => {
  const pushObj = { $push: { pillar: 10 } };
  const pushArr = { $push: [{ pillar: 10 }] };
  for (const [name, value] of [["{$push: obj}", pushObj], ["{$push: [..]}", pushArr]] as const) {
    it(`${name} is rejected on create, update, draft and publish`, async () => {
      for (const operation of ["create", "update"] as const) {
        for (const _status of ["draft", "published"]) {
          await assert.rejects(
            run({ operation, data: { _status, secondarySections: value }, originalDoc: operation === "update" ? { pillar: 11 } : {} }),
            (err: unknown) => isSingleHomeRuleError(err),
          );
        }
      }
    });
  }
  it("null-prototype rows (GraphQL inputs) are evaluated", async () => {
    const row = Object.create(null) as Record<string, unknown>;
    row.pillar = 10;
    await rejectsWith(run({ operation: "create", data: { pillar: 11, secondarySections: [row] } }), V3);
  });
  it("unsafe-integer ids are rejected", async () => {
    await assert.rejects(run({ operation: "create", data: { pillar: Number.MAX_SAFE_INTEGER + 1 } }), (e: unknown) => isSingleHomeRuleError(e));
  });
});

describe("secondary row pillar validate (G54/G59/G77/G94)", () => {
  type V = (value: unknown, options: Record<string, unknown>) => Promise<string | true>;
  let baseCalls: number;
  const base = async () => {
    baseCalls += 1;
    return true as const;
  };
  const validate = makeSecondaryRowPillarValidate(base as never) as unknown as V;
  beforeEach(() => {
    baseCalls = 0;
  });
  const opts = (previousValue: unknown, req = makeReq()) => ({ previousValue, req, filterOptions: () => false, data: {}, siblingData: {} });

  it("unchanged legacy row (id-matched previousValue) passes WITHOUT calling relationship()", async () => {
    assert.equal(await validate(10, opts(10)), true);
    assert.equal(await validate({ id: 10 }, opts(10)), true);
    assert.equal(baseCalls, 0);
  });
  it("changed row is blocked (V3) after the base relationship validator", async () => {
    assert.equal(await validate(10, opts(11)), V3);
    assert.equal(baseCalls, 1);
  });
  it("row without an id (previousValue undefined) is evaluated and blocked", async () => {
    assert.equal(await validate(10, opts(undefined)), V3);
  });
  it("base validator's message wins and filterOptions is stripped", async () => {
    let seen: unknown = "unset";
    const v = makeSecondaryRowPillarValidate((async (_v: unknown, o: { filterOptions?: unknown }) => {
      seen = o.filterOptions;
      return "This relationship field has the following invalid selections";
    }) as never) as unknown as V;
    assert.equal(await v(11, opts(undefined)), "This relationship field has the following invalid selections");
    assert.equal(seen, undefined);
  });
  it("a changed gcv pressroom row is blocked (V3)", async () => {
    assert.equal(await validate(14, opts(undefined)), V3);
  });
  it("a changed wad pressroom row is blocked (V3)", async () => {
    assert.equal(await validate(12, opts(undefined)), V3);
  });
  it("a changed dtw pressroom row is blocked (V3); dtw ai passes", async () => {
    assert.equal(await validate(21, opts(undefined)), V3);
    assert.equal(await validate(22, opts(undefined)), true);
  });
  it("ordinary and world-travel-brief pressroom rows pass", async () => {
    assert.equal(await validate(11, opts(undefined)), true);
    assert.equal(await validate(19, opts(undefined)), true);
    assert.equal(await validate(null, opts(undefined)), true);
  });
});

describe("SubSections pillar validate (V4)", () => {
  type V = (value: unknown, options: Record<string, unknown>) => Promise<string | true>;
  const validate = makeSubSectionPillarValidate((async () => true) as never) as unknown as V;
  it("a sub-section under the single-home pillar is refused", async () => {
    assert.equal(await validate(10, { req: makeReq() }), V4);
  });
  it("a sub-section under gcv pressroom is refused", async () => {
    assert.equal(await validate(14, { req: makeReq() }), V4);
  });
  it("a sub-section under vowasia press-room is refused; vowasia real-weddings is fine", async () => {
    assert.equal(await validate(17, { req: makeReq() }), 'pillar rule: "press-room" is a single-home pillar: it cannot have sub-sections.');
    assert.equal(await validate(18, { req: makeReq() }), true);
  });
  it("a sub-section under wad pressroom is refused", async () => {
    assert.equal(await validate(12, { req: makeReq() }), V4);
  });
  it("a sub-section under dtw pressroom is refused; dtw ai is fine", async () => {
    assert.equal(await validate(21, { req: makeReq() }), V4);
    assert.equal(await validate(22, { req: makeReq() }), true);
  });
  it("other pillars (incl. world-travel-brief pressroom) are fine", async () => {
    assert.equal(await validate(11, { req: makeReq() }), true);
    assert.equal(await validate(19, { req: makeReq() }), true);
  });
  it("base validator message wins", async () => {
    const v = makeSubSectionPillarValidate((async () => "required") as never) as unknown as V;
    assert.equal(await v(null, { req: makeReq() }), "required");
  });
  it("lookup errors propagate (fail closed)", async () => {
    await assert.rejects(validate(10, { req: makeReq({ failFind: true }) }), /db down/);
  });
});

describe("Articles author validate (optional only for single-home)", () => {
  type V = (value: unknown, options: Record<string, unknown>) => Promise<string | true>;
  const REQ = "This field is required.";
  const base = async (v: unknown, o: { required?: boolean }) => (o.required && (v === null || v === undefined) ? REQ : true);
  const validate = makeArticleAuthorValidate(base as never) as unknown as V;
  const opts = (pillar: unknown, req = makeReq(), where: "sibling" | "data" | "original" = "sibling") => ({
    req,
    siblingData: where === "sibling" ? { pillar } : {},
    data: where === "data" ? { pillar } : {},
    originalDoc: where === "original" ? { pillar } : undefined,
  });

  it("a Pressroom article may have no author", async () => {
    assert.equal(await validate(null, opts(10)), true);
    assert.equal(await validate(undefined, opts(10, makeReq(), "original")), true);
  });
  it("an ordinary article without an author fails with the stock message", async () => {
    assert.equal(await validate(null, opts(11)), REQ);
    assert.equal(await validate(5, opts(11)), true);
  });
  it("moving a Pressroom article to an ordinary pillar requires an author", async () => {
    assert.equal(await validate(null, { req: makeReq(), siblingData: { pillar: 11 }, data: { pillar: 11 }, originalDoc: { pillar: 10 } }), REQ);
  });
  it("fails closed: no pillar, unknown pillar, or lookup error requires an author", async () => {
    assert.equal(await validate(null, opts(null)), REQ);
    assert.equal(await validate(null, opts(999)), REQ);
    assert.equal(await validate(null, opts(10, makeReq({ failFind: true }))), REQ);
  });
  it("a wad Pressroom article may have no author; an ordinary wad pillar requires one", async () => {
    assert.equal(await validate(null, opts(12)), true);
    assert.equal(await validate(null, opts(12, makeReq(), "data")), true);
    assert.equal(await validate(null, opts(20)), REQ);
    assert.equal(await validate(5, opts(20)), true);
  });
  it("a dtw Pressroom article may have no author; an ordinary dtw pillar requires one", async () => {
    assert.equal(await validate(null, opts(21)), true);
    assert.equal(await validate(null, opts(21, makeReq(), "data")), true);
    assert.equal(await validate(null, opts(22)), REQ);
    assert.equal(await validate(5, opts(22)), true);
  });
  it("a world-travel-brief pillar named pressroom and an ordinary gcv pillar still require an author (tenant-scoped)", async () => {
    assert.equal(await validate(null, opts(19)), REQ);
    assert.equal(await validate(null, opts(13, makeReq(), "data")), REQ);
  });
  it("a gcv Pressroom article may have no author", async () => {
    assert.equal(await validate(null, opts(14)), true);
    assert.equal(await validate(null, opts(14, makeReq(), "data")), true);
  });
  it("a gtp press-room article may have no author", async () => {
    assert.equal(await validate(null, opts(15)), true);
    assert.equal(await validate(null, opts(15, makeReq(), "data")), true);
  });
  it("a vowasia press-room article may have no author; vowasia real-weddings requires one", async () => {
    assert.equal(await validate(null, opts(17)), true);
    assert.equal(await validate(null, opts(17, makeReq(), "data")), true);
    assert.equal(await validate(null, opts(18)), REQ);
    assert.equal(await validate(5, opts(18)), true);
  });
  it("a gtp events-awards article (not single-home) requires an author", async () => {
    assert.equal(await validate(null, opts(16)), REQ);
    assert.equal(await validate(5, opts(16)), true);
  });
  it("an engine-created press release (create, author key absent) is accepted in each PR title's Pressroom (15-12-26)", async () => {
    // Engine intake create: `author: undefined`, pillar in both data and siblingData, no originalDoc.
    const create = (pillar: number) => ({ req: makeReq(), siblingData: { pillar }, data: { pillar }, originalDoc: undefined });
    for (const pressroom of [10, 14, 12, 21]) assert.equal(await validate(undefined, create(pressroom)), true, `pillar ${pressroom}`);
    // The same create on each title's ordinary pillar still needs an author.
    for (const ordinary of [11, 13, 20, 22]) assert.equal(await validate(undefined, create(ordinary)), REQ, `pillar ${ordinary}`);
  });
});

describe("secondary pillar filterOptions (UX only, fail open)", () => {
  type F = (a: Record<string, unknown>) => Promise<unknown>;
  const fo = secondaryPillarFilterOptions as unknown as F;
  it("brief-asia, primary = other -> exclude pressroom", async () => {
    assert.deepEqual(await fo({ data: { tenant: 1, pillar: 11 }, req: makeReq() }), { slug: { not_in: ["pressroom"] } });
  });
  it("brief-asia, primary = pressroom -> false", async () => {
    assert.equal(await fo({ data: { tenant: 1, pillar: 10 }, req: makeReq() }), false);
  });
  it("unconfigured tenant / missing tenant -> exactly true", async () => {
    assert.equal(await fo({ data: { tenant: 6, pillar: 19 }, req: makeReq() }), true);
    assert.equal(await fo({ data: {}, req: makeReq() }), true);
  });
  it("lookup failure -> exactly true (never throws)", async () => {
    assert.equal(await fo({ data: { tenant: 1, pillar: 10 }, req: makeReq({ failFind: true }) }), true);
  });
});

describe("Pillars row guard: beforeChange (V5 rename / move)", () => {
  type H = (a: Record<string, unknown>) => Promise<unknown>;
  const bc = pillarRowGuardBeforeChange as unknown as H;
  const stored = { id: 10, tenant: 1, slug: "pressroom" };
  it("CREATE of (brief-asia, pressroom) is allowed (originalDoc = {}), and duplicate too", async () => {
    const req = makeReq();
    assert.ok(await bc({ operation: "create", data: { tenant: 1, slug: "pressroom" }, originalDoc: {}, req }));
    assert.ok(await bc({ operation: "create", data: { tenant: 2, slug: "pressroom" }, originalDoc: stored, req }));
    assert.equal(req.calls.length, 0);
  });
  it("update with an unchanged pair (incl. absent keys, populated tenant) is allowed with zero lookups", async () => {
    const req = makeReq({ failFind: true });
    assert.ok(await bc({ operation: "update", data: { title: "Pressroom" }, originalDoc: stored, req }));
    assert.ok(await bc({ operation: "update", data: { tenant: { id: 1 }, slug: "pressroom" }, originalDoc: stored, req }));
    assert.ok(await bc({ operation: "update", data: { tenant: "1" }, originalDoc: stored, req }));
    assert.equal(req.calls.length, 0);
  });
  it("slug rename (incl. case/whitespace) is a ValidationError on path slug", async () => {
    for (const slug of ["press", "Pressroom "]) {
      await assert.rejects(bc({ operation: "update", data: { slug }, originalDoc: stored, req: makeReq() }), (err: unknown) => {
        assert.equal(humanErrorMessage(err), "pillar rule: this pillar's slug cannot be changed.");
        assert.equal((err as { data?: { errors?: { path?: string }[] } }).data?.errors?.[0]?.path, "slug");
        return true;
      });
    }
  });
  it("tenant move out of brief-asia and of WAD's pressroom into brief-asia are APIError 400", async () => {
    for (const [orig, data] of [
      [stored, { tenant: 2 }],
      [{ id: 12, tenant: 2, slug: "pressroom" }, { tenant: { id: 1 } }],
    ] as const) {
      await assert.rejects(bc({ operation: "update", data, originalDoc: orig, req: makeReq() }), (err: unknown) => {
        assert.equal((err as Error).message, "pillar rule: this pillar cannot be moved to another tenant.");
        assert.equal((err as { status?: number }).status, 400);
        assert.equal(isSingleHomeRuleError(err), true);
        return true;
      });
    }
  });
  it("wad pressroom rename is blocked (WAD Pressroom parity)", async () => {
    await assert.rejects(bc({ operation: "update", data: { slug: "press" }, originalDoc: { id: 12, tenant: 2, slug: "pressroom" }, req: makeReq() }), /slug|invalid/);
  });
  it("dtw pressroom rename and tenant move are blocked (OTW Pressroom)", async () => {
    await assert.rejects(bc({ operation: "update", data: { slug: "press" }, originalDoc: { id: 21, tenant: 7, slug: "pressroom" }, req: makeReq() }), /slug|invalid/);
    await assert.rejects(bc({ operation: "update", data: { tenant: 6 }, originalDoc: { id: 21, tenant: 7, slug: "pressroom" }, req: makeReq() }), /moved to another tenant/);
  });
  it("world-travel-brief pressroom rename and a non-single-home move are allowed", async () => {
    assert.ok(await bc({ operation: "update", data: { slug: "press" }, originalDoc: { id: 19, tenant: 6, slug: "pressroom" }, req: makeReq() }));
    assert.ok(await bc({ operation: "update", data: { tenant: 2 }, originalDoc: { id: 13, tenant: 3, slug: "finance" }, req: makeReq() }));
  });
  it("gcv pressroom rename is blocked; moving WAD's (single-home) pressroom into gcv is blocked", async () => {
    await assert.rejects(bc({ operation: "update", data: { slug: "press" }, originalDoc: { id: 14, tenant: 3, slug: "pressroom" }, req: makeReq() }), /slug|invalid/);
    await assert.rejects(bc({ operation: "update", data: { tenant: 3 }, originalDoc: { id: 12, tenant: 2, slug: "pressroom" }, req: makeReq() }), /moved to another tenant/);
  });
  it("renaming another brief-asia pillar to pressroom is blocked", async () => {
    await assert.rejects(bc({ operation: "update", data: { slug: "pressroom" }, originalDoc: { id: 11, tenant: 1, slug: "asia" }, req: makeReq() }), /slug|invalid/);
  });
});

describe("Pillars row guard: beforeDelete (V5 in-use)", () => {
  type H = (a: Record<string, unknown>) => Promise<unknown>;
  const bd = pillarRowGuardBeforeDelete as unknown as H;
  it("0-ref single-home delete is allowed; reads tenant+slug from the STORED doc", async () => {
    const req = makeReq();
    await bd({ id: 10, req, collection: { slug: "pillars" }, context: req.context });
    assert.equal(req.calls[0]!.op, "findByID");
    assert.equal(req.calls[0]!.args.overrideAccess, true);
  });
  for (const key of ["articles", "subsections", "newsletters", "versions"]) {
    it(`in use by ${key} -> APIError 400`, async () => {
      const req = makeReq({ counts: { [key]: 1 } });
      await assert.rejects(bd({ id: 10, req, collection: { slug: "pillars" }, context: req.context }), (err: unknown) => {
        assert.equal((err as Error).message, "pillar rule: this pillar cannot be deleted while articles or sub-sections use it.");
        assert.equal((err as { status?: number }).status, 400);
        return true;
      });
    });
  }
  it("draft-only reference count uses countVersions with latest=true and version.* paths", async () => {
    const req = makeReq();
    await bd({ id: 10, req, collection: { slug: "pillars" }, context: req.context });
    const cv = req.calls.find((c) => c.op === "countVersions")!;
    assert.deepEqual(cv.args.where, {
      and: [
        { latest: { equals: true } },
        { or: [{ "version.pillar": { equals: 10 } }, { "version.secondarySections.pillar": { equals: 10 } }] },
      ],
    });
  });
  it("wad pressroom (single-home) delete while referenced is APIError 400", async () => {
    const req = makeReq({ counts: { articles: 4 } });
    await assert.rejects(bd({ id: 12, req, collection: { slug: "pillars" }, context: req.context }), (err: unknown) => {
      assert.equal((err as { status?: number }).status, 400);
      return true;
    });
  });
  it("dtw pressroom (single-home) delete while referenced is APIError 400", async () => {
    const req = makeReq({ counts: { articles: 2 } });
    await assert.rejects(bd({ id: 21, req, collection: { slug: "pillars" }, context: req.context }), (err: unknown) => {
      assert.equal((err as { status?: number }).status, 400);
      return true;
    });
  });
  it("world-travel-brief pressroom (not single-home) delete is allowed even when referenced", async () => {
    const req = makeReq({ counts: { articles: 4 } });
    await bd({ id: 19, req, collection: { slug: "pillars" }, context: req.context });
    assert.equal(req.calls.filter((c) => c.op === "count").length, 0);
  });
});
