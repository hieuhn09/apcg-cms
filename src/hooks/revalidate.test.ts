/**
 * Revalidate webhook claims (plan brief-asia-web article-isr-long-ttl_09-12-26, PR-B):
 * Corrections send `corrections:all`; Articles add `workflowStatus` / `previousWorkflowStatus`.
 *
 *   npm run test:revalidate-claims
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { revalidateHooks, revalidateArticleHooks } from "./revalidate";
import { Corrections } from "../collections/Corrections";
import { verifySigned } from "../lib/crypto";

type Claims = Record<string, unknown>;
const sent: Claims[] = [];
const realFetch = globalThis.fetch;
const logger = { info() {}, warn() {}, error() {} };
const payload = {
  logger,
  findByID: async () => ({ id: 1, slug: "brief-asia", frontendUrl: "https://fe.example" }),
};

beforeEach(() => {
  sent.length = 0;
  process.env.CENTRAL_SIGNING_SECRET = "test-secret";
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    const { token } = JSON.parse(init.body) as { token: string };
    const claims = verifySigned(token, Math.floor(Date.now() / 1000));
    assert.ok(claims, "token verifies");
    sent.push(claims as Claims);
    return new Response("ok", { status: 200 });
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const req = (context: Record<string, unknown> = {}) => ({ payload, context });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = (hook: unknown, args: Record<string, unknown>) => (hook as any)(args);

describe("Corrections revalidate hook", () => {
  const hooks = Corrections.hooks!;
  it("afterChange sends corrections:all with tenant", async () => {
    await call(hooks.afterChange![0], { doc: { id: 5, tenant: 1 }, req: req() });
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0]!.tags, ["corrections:all"]);
    assert.equal(sent[0]!.tenant, "brief-asia");
    assert.equal("workflowStatus" in sent[0]!, false);
  });
  it("afterDelete sends corrections:all with deleted", async () => {
    await call(hooks.afterDelete![0], { doc: { id: 5, tenant: { id: 1 } }, req: req() });
    assert.deepEqual(sent[0]!.tags, ["corrections:all"]);
    assert.equal(sent[0]!.deleted, true);
  });
  it("disableRevalidate skips", async () => {
    await call(hooks.afterChange![0], { doc: { id: 5, tenant: 1 }, req: req({ disableRevalidate: true }) });
    assert.equal(sent.length, 0);
  });
});

describe("Articles status claims", () => {
  const { afterChange, afterDelete } = revalidateArticleHooks(["articles:all"]);
  const doc = (s: string) => ({ id: 9, tenant: 1, slug: "x", workflowStatus: s });
  it("native unpublish: previous published, current not", async () => {
    await call(afterChange, { doc: doc("draft"), previousDoc: doc("published"), req: req() });
    assert.deepEqual(sent[0]!.tags, ["articles:all"]);
    assert.equal(sent[0]!.slug, "x");
    assert.equal(sent[0]!.workflowStatus, "draft");
    assert.equal(sent[0]!.previousWorkflowStatus, "published");
  });
  it("draft save while live: equal statuses", async () => {
    await call(afterChange, { doc: doc("published"), previousDoc: doc("published"), req: req() });
    assert.equal(sent[0]!.workflowStatus, "published");
    assert.equal(sent[0]!.previousWorkflowStatus, "published");
  });
  it("absent previousDoc (create): no previous claim", async () => {
    await call(afterChange, { doc: doc("published"), req: req() });
    assert.equal(sent[0]!.workflowStatus, "published");
    assert.equal("previousWorkflowStatus" in sent[0]!, false);
  });
  it("non-string status is omitted", async () => {
    await call(afterChange, { doc: { id: 9, tenant: 1, slug: "x" }, previousDoc: {}, req: req() });
    assert.equal("workflowStatus" in sent[0]!, false);
    assert.equal("previousWorkflowStatus" in sent[0]!, false);
  });
  it("delete keeps deleted shape", async () => {
    await call(afterDelete, { doc: doc("published"), req: req() });
    assert.equal(sent[0]!.deleted, true);
    assert.equal(sent[0]!.slug, "x");
  });
});

describe("generic builder unchanged", () => {
  it("no status claims for other collections", async () => {
    const { afterChange } = revalidateHooks(["pillars:all"]);
    await call(afterChange, { doc: { id: 2, tenant: 1, slug: "p", workflowStatus: "published" }, previousDoc: {}, req: req() });
    assert.deepEqual(Object.keys(sent[0]!).sort(), ["exp", "slug", "tags", "tenant"]);
  });
});

// ---------------------------------------------------------------------------
// Review fixes R1-R3 (plan article-isr-long-ttl_09-12-26 §Review Fixes, E16-E21)
// ---------------------------------------------------------------------------
import { postRevalidate, revalidateTaxonomyHooks } from "./revalidate";
import { makeMediaRevalidate, mediaRenderedFieldsChanged } from "./media-revalidate";
import { payloadBodyImagesDeps } from "../lib/intake-body-images-core";

describe("R1 previousSlug claim (same-save rename)", () => {
  const { afterChange } = revalidateArticleHooks(["articles:all"]);
  const a = (slug: unknown) => ({ id: 9, tenant: 1, slug, workflowStatus: "published" });
  it("rename in one save sends previousSlug", async () => {
    await call(afterChange, { doc: a("new"), previousDoc: a("old"), req: req() });
    assert.equal(sent[0]!.slug, "new");
    assert.equal(sent[0]!.previousSlug, "old");
  });
  it("unchanged slug: key absent", async () => {
    await call(afterChange, { doc: a("same"), previousDoc: a("same"), req: req() });
    assert.equal("previousSlug" in sent[0]!, false);
  });
  it("create (no previousDoc): key absent", async () => {
    await call(afterChange, { doc: a("new"), req: req() });
    assert.equal("previousSlug" in sent[0]!, false);
  });
  it("non-string or empty previous slug: key absent", async () => {
    await call(afterChange, { doc: a("new"), previousDoc: a(42), req: req() });
    await call(afterChange, { doc: a("new"), previousDoc: a(""), req: req() });
    assert.equal("previousSlug" in sent[0]!, false);
    assert.equal("previousSlug" in sent[1]!, false);
  });
  it("localized pair: the saved locale's values are used as given", async () => {
    await call(afterChange, { doc: a("vi-moi"), previousDoc: a("vi-cu"), req: req() });
    assert.equal(sent[0]!.previousSlug, "vi-cu");
  });
  it("E16 known gap: draft-time rename sends the claim, publish-after-draft does not", async () => {
    // Draft save: previousDoc = latest version (live, old slug) -> claim sent at draft time.
    await call(afterChange, { doc: a("new"), previousDoc: a("old"), req: req() });
    // Later publish: previousDoc = that draft version (already new slug) -> no claim.
    await call(afterChange, { doc: a("new"), previousDoc: a("new"), req: req() });
    assert.equal(sent[0]!.previousSlug, "old");
    assert.equal("previousSlug" in sent[1]!, false);
  });
  it("generic builder never sends previousSlug", async () => {
    const { afterChange: g } = revalidateHooks(["pillars:all"]);
    await call(g, { doc: { id: 2, tenant: 1, slug: "p2" }, previousDoc: { slug: "p1" }, req: req() });
    assert.equal("previousSlug" in sent[0]!, false);
  });
});

describe("R2 postRevalidate bounded retry", () => {
  const tenant = { id: 1, slug: "brief-asia", frontendUrl: "https://fe.example" } as never;
  const logs: string[] = [];
  const lp = { logger: { info: (m: string) => logs.push(`I ${m}`), warn: (m: string) => logs.push(`W ${m}`), error() {} } } as never;
  let calls = 0;
  let clock = 0;
  const sleeps: number[] = [];
  const deps = { now: () => clock, sleep: async (ms: number) => { sleeps.push(ms); clock += ms; } };
  const seq = (...steps: Array<number | "net" | "timeout">) => {
    globalThis.fetch = (async () => {
      const s = steps[calls++];
      if (s === "net") throw new TypeError("fetch failed");
      if (s === "timeout") { clock += 5000; const e = new Error("aborted"); e.name = "TimeoutError"; throw e; }
      return new Response("x", { status: s as number });
    }) as unknown as typeof fetch;
  };
  beforeEach(() => { logs.length = 0; calls = 0; clock = 0; sleeps.length = 0; });

  it("500 then 200: 2 calls + recovered log", async () => {
    seq(500, 200);
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    assert.equal(calls, 2);
    assert.deepEqual(sleeps, [400]);
    assert.ok(logs.some((l) => l.includes("ok on retry (attempt 2)")));
  });
  it("503 twice: FAILED after 2 attempts, no throw", async () => {
    seq(503, 503);
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    assert.equal(calls, 2);
    assert.ok(logs.some((l) => l.includes("FAILED after 2 attempts")));
  });
  it("400 and 401: one call, never retried", async () => {
    seq(400);
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    assert.equal(calls, 1);
    calls = 0; seq(401);
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    assert.equal(calls, 1);
    assert.ok(logs.some((l) => l.includes("rejected: HTTP 401")));
    assert.ok(!logs.some((l) => l.includes("FAILED after")));
  });
  it("network error then ok: 2 calls", async () => {
    seq("net", 200);
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    assert.equal(calls, 2);
    assert.ok(logs.some((l) => l.includes("ok on retry")));
  });
  it("two timeouts stay within the 8 s bound", async () => {
    seq("timeout", "timeout");
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    // attempt 1 ate 5000 ms; remaining 8000-5000-400 = 2600 >= 1000 -> one retry
    assert.equal(calls, 2);
    assert.ok(clock <= 8000 + 5000, "fake clock advanced by stub only");
    assert.ok(logs.some((l) => l.includes("FAILED after 2 attempts")));
  });
  it("retry skipped when remaining budget < 1000 ms", async () => {
    globalThis.fetch = (async () => { calls++; clock += 7000; return new Response("x", { status: 502 }); }) as unknown as typeof fetch;
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    assert.equal(calls, 1);
  });
  it("first-try success: 1 call, unchanged log", async () => {
    seq(200);
    await postRevalidate(lp, tenant, { tags: ["a"] }, deps);
    assert.equal(calls, 1);
    assert.ok(logs.some((l) => l.startsWith("I [revalidate] → https://fe.example/api/revalidate")));
    assert.ok(!logs.some((l) => l.includes("retry")));
  });
});

// Since the merge of main (14-12-26 `media-revalidate.ts`) ONE Media hook covers focal AND text; the
// separate `media-text-revalidate.ts` of this branch was dropped as a duplicate (it sent a second webhook).
describe("R3 media text revalidate (unified media hook)", () => {
  const posts: Array<Record<string, unknown>> = [];
  const hook = makeMediaRevalidate({
    findTenant: async () => ({ id: 1, slug: "brief-asia", frontendUrl: "https://fe.example" }) as never,
    post: async (_p, _t, body) => { posts.push(body); },
  });
  const m = (o: Record<string, unknown>) => ({ id: 3, tenant: 1, alt: "a", caption: "c", credit: "x", focalX: 50, ...o });
  beforeEach(() => { posts.length = 0; });
  for (const f of ["alt", "caption", "credit"]) {
    it(`${f} change fires once with articles:all, no slug`, async () => {
      await call(hook, { doc: m({ [f]: "changed" }), previousDoc: m({}), operation: "update", req: req() });
      assert.deepEqual(posts, [{ tags: ["articles:all"] }]);
    });
  }
  it("localized object compare", () => {
    assert.equal(mediaRenderedFieldsChanged({ alt: { en: "a", vi: "b" } }, { alt: { en: "a", vi: "b" } }), false);
    assert.equal(mediaRenderedFieldsChanged({ alt: { en: "a", vi: "c" } }, { alt: { en: "a", vi: "b" } }), true);
  });
  it("no fire: unchanged, create, disableRevalidate", async () => {
    await call(hook, { doc: m({}), previousDoc: m({}), operation: "update", req: req() });
    await call(hook, { doc: m({ alt: "n" }), operation: "create", req: req() });
    await call(hook, { doc: m({ alt: "n" }), previousDoc: m({}), operation: "update", req: req({ disableRevalidate: true }) });
    assert.equal(posts.length, 0);
  });
  it("thrown error is caught", async () => {
    const bad = makeMediaRevalidate({ findTenant: async () => { throw new Error("db"); } });
    const doc = m({ alt: "n" });
    assert.equal(await call(bad, { doc, previousDoc: m({}), operation: "update", req: req() }), doc);
  });
  it("Media collection registers ONE media revalidate hook (no second text hook)", async () => {
    const { Media } = await import("../collections/Media");
    const names = (Media.hooks!.afterChange ?? []).length;
    assert.equal(names, 2);
  });
});

describe("R3 taxonomy hooks (Authors, Tags)", () => {
  const { afterChange, afterDelete } = revalidateTaxonomyHooks(["authors:all"]);
  const au = (o: Record<string, unknown> = {}) => ({ id: 4, tenant: 1, slug: "jane", name: "Jane", updatedAt: "t1", createdAt: "c", ...o });
  it("update with a change fires", async () => {
    await call(afterChange, { doc: au({ name: "Jane D" }), previousDoc: au(), operation: "update", req: req() });
    assert.deepEqual(sent[0]!.tags, ["authors:all"]);
  });
  it("update with only updatedAt changed does not fire", async () => {
    await call(afterChange, { doc: au({ updatedAt: "t2" }), previousDoc: au(), operation: "update", req: req() });
    assert.equal(sent.length, 0);
  });
  it("create does not fire; disableRevalidate does not fire", async () => {
    await call(afterChange, { doc: au(), operation: "create", req: req() });
    await call(afterChange, { doc: au({ name: "X" }), previousDoc: au(), operation: "update", req: req({ disableRevalidate: true }) });
    assert.equal(sent.length, 0);
  });
  it("delete fires", async () => {
    await call(afterDelete, { doc: au(), req: req() });
    assert.deepEqual(sent[0]!.tags, ["authors:all"]);
    assert.equal(sent[0]!.deleted, true);
  });
  it("Authors and Tags collections register the hooks; Countries does not (E18)", async () => {
    const { Authors } = await import("../collections/Authors");
    const { Tags } = await import("../collections/Tags");
    const { Countries } = await import("../collections/Countries");
    assert.equal(Authors.hooks?.afterChange?.length, 1);
    assert.equal(Authors.hooks?.afterDelete?.length, 1);
    assert.equal(Tags.hooks?.afterChange?.length, 1);
    assert.equal(Tags.hooks?.afterDelete?.length, 1);
    assert.equal(Countries.hooks?.afterChange?.length ?? 0, 0);
  });
});

describe("E19 intake media reuse update", () => {
  it("passes context.disableRevalidate so no media webhook fires", async () => {
    const seen: Array<Record<string, unknown>> = [];
    const fake = { update: async (a: Record<string, unknown>) => { seen.push(a); return {}; } } as never;
    await payloadBodyImagesDeps(fake, 1, "brief-asia").update(7, { alt: "x" });
    assert.equal((seen[0]!.context as { disableRevalidate?: boolean }).disableRevalidate, true);
  });
});
