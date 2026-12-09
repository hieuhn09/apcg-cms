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
