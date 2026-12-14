/**
 * Media afterChange revalidate (`src/hooks/media-revalidate.ts`, 14-12-26). Fake Payload,
 * injected tenant read and webhook post: no database, no network.
 *
 *   npm run test:media-revalidate
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ??= "postgres://media-revalidate-unit@127.0.0.1:1/no_db";
process.env.PAYLOAD_SECRET ??= "media-revalidate-placeholder";

type Doc = Record<string, unknown>;
const { makeMediaRevalidate, mediaRenderedFieldsChanged } = await import("./media-revalidate");

const PREV: Doc = { id: 100, tenant: 7, focalX: 50, focalY: 50, alt: "A bridge", caption: "Old caption", credit: "Photo: Old Co" };

async function run(a: { operation?: string; doc?: Doc; previousDoc?: Doc; context?: Doc; slug?: string | null; findThrows?: boolean; postThrows?: boolean }) {
  const posts: Doc[] = [];
  const warns: string[] = [];
  let tenantReads = 0;
  const h = makeMediaRevalidate({
    findTenant: async () => {
      tenantReads++;
      if (a.findThrows) throw new TypeError("db down");
      return a.slug === null ? null : ({ id: 7, slug: a.slug ?? "wad" } as never);
    },
    post: async (_p, t, body) => {
      if (a.postThrows) throw new Error("boom");
      posts.push({ tenant: t?.slug, ...body });
    },
  });
  const doc = a.doc ?? { ...PREV, credit: "Photo: Right Co" };
  const out = await h({
    doc,
    previousDoc: a.previousDoc ?? PREV,
    operation: (a.operation ?? "update") as never,
    req: { payload: { logger: { warn: (m: string) => warns.push(m) } }, context: a.context ?? {} } as never,
    collection: {} as never,
    context: {} as never,
    data: {} as never,
  } as never);
  return { out, doc, posts, tenantReads, warns };
}

describe("mediaRevalidate", () => {
  it("credit change ⇒ ONE articles:all webhook for the media's tenant (any tenant)", async () => {
    const r = await run({});
    assert.deepEqual(r.posts, [{ tenant: "wad", tags: ["articles:all"] }]);
    assert.equal(r.out, r.doc);
    const gcv = await run({ slug: "gcv" });
    assert.deepEqual(gcv.posts, [{ tenant: "gcv", tags: ["articles:all"] }]);
  });

  it("caption, alt and focal changes each fire too", async () => {
    for (const doc of [{ ...PREV, caption: "New caption" }, { ...PREV, caption: null }, { ...PREV, alt: "A tower" }, { ...PREV, focalX: 30 }, { ...PREV, focalY: 25 }]) {
      assert.equal((await run({ doc })).posts.length, 1, JSON.stringify(doc));
    }
  });

  it("no rendered change ⇒ no webhook and no tenant read", async () => {
    const same = await run({ doc: { ...PREV, filename: "renamed.jpg", updatedAt: "2026-12-14" } });
    assert.deepEqual([same.posts.length, same.tenantReads], [0, 0]);
    // null, undefined and "" are the same empty value
    const empties = await run({ previousDoc: { ...PREV, caption: null }, doc: { ...PREV, caption: "" } });
    assert.equal(empties.posts.length, 0);
  });

  it("disableRevalidate ⇒ no webhook; create ⇒ no webhook", async () => {
    const off = await run({ context: { disableRevalidate: true } });
    assert.deepEqual([off.posts.length, off.tenantReads], [0, 0]);
    assert.equal((await run({ operation: "create" })).posts.length, 0);
  });

  it("missing tenant ⇒ silent; failures are logged by name and never thrown", async () => {
    assert.equal((await run({ doc: { ...PREV, tenant: null, credit: "x" } })).posts.length, 0);
    assert.equal((await run({ slug: null })).posts.length, 0);
    const f = await run({ findThrows: true });
    assert.deepEqual([f.posts.length, f.out === f.doc], [0, true]);
    assert.deepEqual(f.warns, ["[revalidate] media webhook skipped: name=TypeError"]);
    const p = await run({ postThrows: true });
    assert.equal(p.out, p.doc);
    assert.equal(p.warns.length, 1);
  });

  it("mediaRenderedFieldsChanged is false without a previous doc", () => {
    assert.equal(mediaRenderedFieldsChanged({ credit: "x" }, null), false);
    assert.equal(mediaRenderedFieldsChanged({ alt: { en: "a" } }, { alt: { en: "b" } }), true);
  });
});
