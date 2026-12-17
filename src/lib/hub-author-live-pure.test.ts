/**
 * Unit tests for ./hub-author-live-pure (APCGHub P5.4). Node's built-in runner, no DB,
 * no `@payload-config` (loads with an empty environment).
 *
 *   npm run test:hub-live
 */
import { describe, it, test } from "node:test";
import assert from "node:assert/strict";

import {
  DERIVED_LIVE_FIELD_KEYS,
  HUB_LIVE_EDITABLE_FLAGS,
  HUB_LIVE_FIELD_KEYS,
  HUB_LIVE_WIDE_FIELD_KEYS,
  HUB_LIVE_WIDE_FLAGS,
  isLiveBodyMediaNewTenant,
  isLiveMediaMetaTenant,
  isLiveWideTenant,
  liveBodyMediaNewTenants,
  liveDiffKeys,
  liveBaseOverlay,
  liveEditTenants,
  liveMediaMetaTenants,
  liveGateReason,
  liveLockedReason,
  livePostWriteCheck,
  liveValueEqual,
  liveWideTenants,
  parseLiveBody,
} from "./hub-author-live-pure";

type Doc = Record<string, unknown>;

const MAIN: Doc = { id: 7, origin: "manual", workflowStatus: "published", _status: "published", version: 4, engineDraftId: null, tenant: 1 };
const LATEST: Doc = { ...MAIN };
const gate = (main: Doc | null, latest: Doc | null, isHubAuthored = true) => liveGateReason({ main, latest, isHubAuthored });
const wideGate = (main: Doc | null, latest: Doc | null, isHubAuthored = false) => liveGateReason({ main, latest, isHubAuthored, wide: true });

const ACTOR = { email: "ed@example.invalid", role: "editor" };
const body = (fields: unknown, extra: Doc = {}) => ({ tenant: "gcv", expectedVersion: 4, actor: ACTOR, fields, ...extra });

test("live gate rejects when latest version differs from main with draft_diverged", () => {
  assert.equal(gate(MAIN, LATEST), null);
  assert.equal(gate(MAIN, { ...LATEST, version: 5 }), "draft_diverged");
  assert.equal(gate(MAIN, { ...LATEST, _status: "draft" }), "draft_diverged");
  assert.equal(gate(MAIN, { ...LATEST, _status: "draft", version: 5, workflowStatus: "draft" }), "draft_diverged");
  assert.equal(gate(MAIN, null), "draft_diverged");
  // draft_diverged wins over not_hub_authored (the order of D2)
  assert.equal(gate(MAIN, { ...LATEST, version: 5 }, false), "draft_diverged");
});

test("live gate rejects scheduled, hidden, archived, never-published draft, engine and CMS-hand-made articles", () => {
  assert.equal(gate({ ...MAIN, workflowStatus: "scheduled", _status: "draft" }, LATEST), "scheduled");
  assert.equal(gate(MAIN, { ...LATEST, workflowStatus: "scheduled", _status: "draft" }), "scheduled");
  assert.equal(gate({ ...MAIN, workflowStatus: "hidden" }, LATEST), "status");
  assert.equal(gate({ ...MAIN, workflowStatus: "archived" }, LATEST), "status");
  assert.equal(gate({ ...MAIN, workflowStatus: "draft", _status: "draft" }, { ...LATEST, workflowStatus: "draft", _status: "draft" }), "status");
  // workflowStatus published but Payload _status draft (an import row) ⇒ status
  assert.equal(gate({ ...MAIN, _status: "draft" }, LATEST), "status");
  assert.equal(gate({ ...MAIN, origin: "engine" }, LATEST), "origin");
  assert.equal(gate({ ...MAIN, origin: "import" }, LATEST), "origin");
  assert.equal(gate(null, LATEST), "origin");
  assert.equal(gate(MAIN, LATEST, false), "not_hub_authored"); // CMS hand-made (lastEngine null)
  assert.equal(gate({ ...MAIN, engineDraftId: "eng-1" }, LATEST), "not_hub_authored");
});

test("live body with slug key is rejected with slug_locked", () => {
  const locked = { ok: false, status: 422, body: { ok: false, status: "not_live_editable", reason: "slug_locked" } };
  assert.deepEqual(parseLiveBody(body({ slug: "new-slug" })), locked);
  assert.deepEqual(parseLiveBody(body({ slug: "same-as-stored", title: "T" })), locked);
  // slug wins over the media / flags keys (the media / flags locks moved after the tenant switch: liveLockedReason)
  assert.deepEqual(parseLiveBody(body({ heroImageId: 3, slug: "x", flags: { breaking: true } })), locked);
});

test("parseLiveBody no longer locks media or flags: heroImageId, leadImageCaption and the four wide flags parse", () => {
  const ok = parseLiveBody(body({ heroImageId: 3, leadImageCaption: " Cap ", flags: { breaking: true, aiAssisted: false, sponsored: true, affiliate: false } }));
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual([ok.value.heroImageId, ok.value.leadImageCaption], [3, "Cap"]);
    assert.deepEqual(ok.value.flags, { breaking: true, aiAssisted: false, sponsored: true, affiliate: false });
    assert.deepEqual(ok.value.present, ["heroImageId", "leadImageCaption", "flags"]);
  }
  const clear = parseLiveBody(body({ heroImageId: null, leadImageCaption: null }));
  assert.equal(clear.ok && clear.value.heroImageId === null && clear.value.leadImageCaption === null, true);
  // Value errors of the PATCH parser still apply to the media keys.
  const bad = parseLiveBody(body({ heroImageId: "x" }));
  assert.equal(!bad.ok && bad.status === 422 && (bad.body.fields as Doc).heroImageId !== undefined, true);
});

test("liveLockedReason locks media then flags unless the tenant is wide", () => {
  assert.equal(liveLockedReason({ title: "T" }, false), null);
  assert.equal(liveLockedReason({ heroImageId: 3 }, false), "media_locked");
  assert.equal(liveLockedReason({ heroImageId: null }, false), "media_locked");
  assert.equal(liveLockedReason({ leadImageCaption: null }, false), "media_locked");
  // media wins over flags (the P5.4 order)
  assert.equal(liveLockedReason({ heroImageId: 3, flags: { breaking: true } }, false), "media_locked");
  for (const f of ["breaking", "aiAssisted", "sponsored", "affiliate"]) {
    // present even with the stored value ⇒ locked
    assert.equal(liveLockedReason({ flags: { [f]: false } }, false), "flags_locked", f);
    assert.equal(liveLockedReason({ flags: { deepDive: true, [f]: true } }, false), "flags_locked", f);
    assert.equal(liveLockedReason({ flags: { [f]: true } }, true), null, f);
  }
  assert.equal(liveLockedReason({ flags: { deepDive: true, longHaul: false, pinnedToLatest: true, exclusive: false } }, false), null);
  assert.equal(liveLockedReason({ heroImageId: 3, leadImageCaption: "c" }, true), null);
  assert.equal(liveLockedReason({}, true), null);
  assert.deepEqual([...HUB_LIVE_WIDE_FIELD_KEYS], ["heroImageId", "leadImageCaption"]);
  assert.deepEqual([...HUB_LIVE_WIDE_FLAGS], ["breaking", "aiAssisted", "sponsored", "affiliate"]);
  assert.deepEqual([...HUB_LIVE_EDITABLE_FLAGS], ["deepDive", "longHaul", "pinnedToLatest", "exclusive"]);
});

test("wide live gate accepts engine and CMS hand-made articles and keeps every other reason", () => {
  // engine article, published, not hub-authored, with an engineDraftId ⇒ editable when wide
  const ENGINE = { ...MAIN, origin: "engine", engineDraftId: "content-engine:gcv:1" };
  assert.equal(wideGate(ENGINE, { ...ENGINE }), null);
  // CMS hand-made (lastEngine null ⇒ isHubAuthored false)
  assert.equal(wideGate(MAIN, LATEST), null);
  // hub-authored stays editable
  assert.equal(wideGate(MAIN, LATEST, true), null);
  // import is still refused (origin)
  assert.equal(wideGate({ ...MAIN, origin: "import" }, LATEST), "origin");
  assert.equal(wideGate(null, LATEST), "origin");
  // scheduled / status / draft_diverged still win, in the D2 order
  assert.equal(wideGate({ ...ENGINE, workflowStatus: "scheduled", _status: "draft" }, ENGINE), "scheduled");
  assert.equal(wideGate(ENGINE, { ...ENGINE, workflowStatus: "scheduled" }), "scheduled");
  assert.equal(wideGate({ ...ENGINE, workflowStatus: "hidden" }, ENGINE), "status");
  assert.equal(wideGate({ ...ENGINE, _status: "draft" }, ENGINE), "status");
  assert.equal(wideGate(ENGINE, { ...ENGINE, version: 5 }), "draft_diverged");
  assert.equal(wideGate(ENGINE, null), "draft_diverged");
  // not wide: unchanged P5.4 answers
  assert.equal(gate(ENGINE, { ...ENGINE }), "origin");
  assert.equal(liveGateReason({ main: ENGINE, latest: ENGINE, isHubAuthored: true, wide: false }), "origin");
  assert.equal(gate(MAIN, LATEST, false), "not_hub_authored");
});

test("liveWideTenants matches exact CMS slugs only and is read on every call", () => {
  const ok = (raw: string | undefined) => {
    const env: Record<string, string | undefined> = raw === undefined ? {} : { HUB_LIVE_EDIT_WIDE_TENANTS: raw };
    return isLiveWideTenant("world-travel-brief", liveWideTenants(env));
  };
  for (const raw of [undefined, "", " ", "wtb", "*", "WORLD-TRAVEL-BRIEF"]) assert.equal(ok(raw), false, String(raw));
  assert.equal(ok("gcv,,world-travel-brief"), true);
  assert.equal(ok("world-travel-brief ,gcv"), true);
  // the narrow switch does not turn the wide one on
  assert.deepEqual(liveWideTenants({ HUB_LIVE_EDIT_TENANTS: "gcv" }), []);
  const prev = process.env.HUB_LIVE_EDIT_WIDE_TENANTS;
  try {
    process.env.HUB_LIVE_EDIT_WIDE_TENANTS = "gcv";
    assert.deepEqual(liveWideTenants(), ["gcv"]);
    process.env.HUB_LIVE_EDIT_WIDE_TENANTS = "dtw";
    assert.deepEqual(liveWideTenants(), ["dtw"]);
    delete process.env.HUB_LIVE_EDIT_WIDE_TENANTS;
    assert.deepEqual(liveWideTenants(), []);
  } finally {
    if (prev === undefined) delete process.env.HUB_LIVE_EDIT_WIDE_TENANTS;
    else process.env.HUB_LIVE_EDIT_WIDE_TENANTS = prev;
  }
});

// published-body-images P3 / P2: the two new switches, same parsing and exact matching as the others.
const NEW_SWITCHES = [
  { name: "HUB_LIVE_BODY_MEDIA_NEW_TENANTS", read: liveBodyMediaNewTenants, is: isLiveBodyMediaNewTenant },
  { name: "HUB_LIVE_MEDIA_META_TENANTS", read: liveMediaMetaTenants, is: isLiveMediaMetaTenant },
] as const;

for (const sw of NEW_SWITCHES) {
  test(`${sw.name}: unset ⇒ [], CSV with spaces and empty items, exact case-sensitive match, read on every call`, () => {
    const ok = (raw: string | undefined) => {
      const env: Record<string, string | undefined> = raw === undefined ? {} : { [sw.name]: raw };
      return sw.is("world-travel-brief", sw.read(env));
    };
    assert.deepEqual(sw.read({}), []);
    assert.deepEqual(sw.read({ [sw.name]: "" }), []);
    assert.deepEqual(sw.read({ [sw.name]: " , ," }), []);
    for (const raw of [undefined, "", " ", "wtb", "*", "all", "WORLD-TRAVEL-BRIEF", "world travel brief", "world-travel-brief-x"]) {
      assert.equal(ok(raw), false, String(raw));
    }
    assert.equal(ok("gcv,,world-travel-brief"), true);
    assert.equal(ok("world-travel-brief ,gcv"), true);
    assert.equal(ok("  world-travel-brief  "), true);
    assert.deepEqual(sw.read({ [sw.name]: "gcv, ,dtw,," }), ["gcv", "dtw"]);
    // An inner space stays part of the item, so it never matches a slug.
    assert.deepEqual(sw.read({ [sw.name]: "a b,gcv" }), ["a b", "gcv"]);
    assert.equal(sw.is("a", sw.read({ [sw.name]: "a b" })), false);
    // The other switches never turn this one on.
    assert.deepEqual(sw.read({ HUB_LIVE_EDIT_TENANTS: "gcv", HUB_LIVE_EDIT_WIDE_TENANTS: "gcv" }), []);
    const prev = process.env[sw.name];
    try {
      process.env[sw.name] = "gcv";
      assert.deepEqual(sw.read(), ["gcv"]);
      process.env[sw.name] = "dtw";
      assert.deepEqual(sw.read(), ["dtw"]);
      delete process.env[sw.name];
      assert.deepEqual(sw.read(), []);
    } finally {
      if (prev === undefined) delete process.env[sw.name];
      else process.env[sw.name] = prev;
    }
  });
}

test("the two new switches are independent of each other", () => {
  assert.deepEqual(liveBodyMediaNewTenants({ HUB_LIVE_MEDIA_META_TENANTS: "gcv" }), []);
  assert.deepEqual(liveMediaMetaTenants({ HUB_LIVE_BODY_MEDIA_NEW_TENANTS: "gcv" }), []);
});

test("post-write full-field diff detects a slipped draft on a translation tenant where the version leg cannot", () => {
  const pre: Doc = {
    id: 9, title: { en: "Old", fr: "Ancien" }, dek: { en: "d" }, body: { en: { root: { type: "root", children: [] } }, fr: null },
    tags: [1, 2], pillar: 3, sponsor: null, version: 10, _status: "published", workflowStatus: "published", publishedAt: "2026-10-01T00:00:00.000Z", updatedAt: "a",
  };
  const latest = (v: number) => ({ _status: "published", version: v });
  // The live write changed `dek` (en) only; translations active, the nested update made version N+2.
  const postOk: Doc = { ...pre, dek: { en: "new dek" }, version: 12, updatedAt: "b" };
  assert.deepEqual(livePostWriteCheck({ pre, post: postOk, latest: latest(12), changedColumns: ["dek"], currentVersion: 10, translationsActive: true }), { ok: true });
  // CMS4-1 main case: a slipped non-draft write changed `title` (outside `changed`), _status still
  // published, version >= N+1 and = latest ⇒ ONLY the field leg sees it.
  const slipped: Doc = { ...postOk, title: { en: "Slipped draft title", fr: "Ancien" } };
  assert.deepEqual(livePostWriteCheck({ pre, post: slipped, latest: latest(12), changedColumns: ["dek"], currentVersion: 10, translationsActive: true }), { ok: false, leg: "fields", detail: ["title.en"] });
  // ADV3-1: the slipped write changed ONLY the fr title ⇒ caught (locale "all").
  const slippedFr: Doc = { ...postOk, title: { en: "Old", fr: "Glissé" } };
  assert.equal(livePostWriteCheck({ pre, post: slippedFr, latest: latest(12), changedColumns: ["dek"], currentVersion: 10, translationsActive: true }).ok, false);
  // A changed localized column is still compared on the OTHER locales.
  const titleEdit: Doc = { ...postOk, title: { en: "New", fr: "Ancien" } };
  assert.deepEqual(livePostWriteCheck({ pre, post: titleEdit, latest: latest(12), changedColumns: ["title", "dek"], currentVersion: 10, translationsActive: true }), { ok: true });
  assert.equal(livePostWriteCheck({ pre, post: { ...titleEdit, title: { en: "New", fr: "Autre" } }, latest: latest(12), changedColumns: ["title", "dek"], currentVersion: 10, translationsActive: true }).ok, false);
  // CMS4-2: a locale with body null on BOTH sides is equal (no false 409).
  assert.deepEqual(liveDiffKeys({ body: { en: null, fr: null } }, { body: { en: null, fr: null } }, []), []);
  assert.equal(liveValueEqual(null, undefined), true);
  assert.equal(liveValueEqual(null, { root: { type: "root" } }), false);
  // Status leg and the non-translation version leg.
  assert.deepEqual(livePostWriteCheck({ pre, post: { ...postOk, _status: "draft", version: 11 }, latest: latest(11), changedColumns: ["dek"], currentVersion: 10, translationsActive: false }), { ok: false, leg: "status", detail: ["_status"] });
  assert.equal(livePostWriteCheck({ pre, post: { ...postOk, version: 12 }, latest: latest(12), changedColumns: ["dek"], currentVersion: 10, translationsActive: false }).ok, false);
  assert.deepEqual(livePostWriteCheck({ pre, post: { ...postOk, version: 11 }, latest: latest(11), changedColumns: ["dek"], currentVersion: 10, translationsActive: false }), { ok: true });
  // A Hide that slipped in (workflowStatus archived kept by base-merge) ⇒ caught already by the field leg
  // (workflowStatus is compared there; only _status / publishedAt are left to the status leg).
  assert.deepEqual(livePostWriteCheck({ pre, post: { ...postOk, workflowStatus: "archived", version: 11 }, latest: latest(11), changedColumns: ["dek"], currentVersion: 10, translationsActive: false }), { ok: false, leg: "fields", detail: ["workflowStatus"] });
  // publishedAt moved ⇒ status leg (publishedAt is ignored by the field leg).
  assert.deepEqual(livePostWriteCheck({ pre, post: { ...postOk, publishedAt: "2026-10-02T00:00:00.000Z", version: 11 }, latest: latest(11), changedColumns: ["dek"], currentVersion: 10, translationsActive: false }), { ok: false, leg: "status", detail: ["publishedAt"] });
  // latest is a draft (Save-Draft after the write) ⇒ status leg.
  assert.deepEqual(livePostWriteCheck({ pre, post: { ...postOk, version: 11 }, latest: { _status: "draft", version: 12 }, changedColumns: ["dek"], currentVersion: 10, translationsActive: false }), { ok: false, leg: "status", detail: ["latest._status"] });
});

test("post scheduled then published by the cron is live-editable", () => {
  // The cron writes _status / workflowStatus / publishedAt only; scheduledFor stays set.
  const cronPublished = { ...MAIN, scheduledFor: "2026-10-01T10:00:00.000Z", publishedAt: "2026-10-01T10:00:00.000Z" };
  assert.equal(gate(cronPublished, { ...cronPublished }), null);
});

test("liveEditTenants matches exact CMS slugs only across the eight env vectors", () => {
  const ok = (raw: string | undefined) => {
    const env: Record<string, string | undefined> = raw === undefined ? {} : { HUB_LIVE_EDIT_TENANTS: raw };
    return liveEditTenants(env).includes("world-travel-brief");
  };
  assert.equal(ok(undefined), false);
  assert.equal(ok(""), false);
  assert.equal(ok(" "), false);
  assert.equal(ok("wtb"), false);
  assert.equal(ok("*"), false);
  assert.equal(ok("WORLD-TRAVEL-BRIEF"), false);
  assert.equal(ok("gcv,,world-travel-brief"), true);
  assert.equal(ok("world-travel-brief ,gcv"), true);
  assert.deepEqual(liveEditTenants({ HUB_LIVE_EDIT_TENANTS: "gcv,,world-travel-brief" }), ["gcv", "world-travel-brief"]);
  assert.deepEqual(liveEditTenants({ HUB_LIVE_EDIT_TENANTS: "a b,gcv" }), ["a b", "gcv"]);
  // Read on every call (no cache).
  const prev = process.env.HUB_LIVE_EDIT_TENANTS;
  try {
    process.env.HUB_LIVE_EDIT_TENANTS = "gcv";
    assert.deepEqual(liveEditTenants(), ["gcv"]);
    process.env.HUB_LIVE_EDIT_TENANTS = "dtw";
    assert.deepEqual(liveEditTenants(), ["dtw"]);
  } finally {
    if (prev === undefined) delete process.env.HUB_LIVE_EDIT_TENANTS;
    else process.env.HUB_LIVE_EDIT_TENANTS = prev;
  }
});

test("the four always-editable flags parse as before", () => {
  const ok = parseLiveBody(body({ flags: { deepDive: true, longHaul: false } }));
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.value.flags, { deepDive: true, longHaul: false });
});

test("parseLiveBody rejects tenant, actor, expectedVersion, fields and __proto__ keys inside fields with 400", () => {
  for (const k of ["tenant", "actor", "expectedVersion", "fields", "constructor", "x"]) {
    const r = parseLiveBody(body({ title: "T", [k]: "v" }));
    assert.equal(r.ok, false, k);
    if (!r.ok) {
      assert.equal(r.status, 400, k);
      assert.equal(r.body.field, `fields.${k}`, k);
      assert.equal(r.body.status, "bad_request", k);
    }
  }
  const proto = parseLiveBody(JSON.parse(`{"tenant":"gcv","expectedVersion":4,"actor":${JSON.stringify(ACTOR)},"fields":{"title":"T","__proto__":{"slug":"x"}}}`));
  assert.equal(proto.ok, false);
  if (!proto.ok) assert.deepEqual([proto.status, proto.body.field], [400, "fields.__proto__"]);
  // Outer structure: missing / extra keys ⇒ 400 field:<key>; fields not an object ⇒ 400.
  for (const k of ["tenant", "expectedVersion", "actor", "fields"]) {
    const raw: Doc = body({ title: "T" });
    delete raw[k];
    const r = parseLiveBody(raw);
    assert.equal(r.ok, false);
    if (!r.ok) assert.deepEqual([r.status, r.body.status, r.body.field], [400, "bad_request", k], k);
  }
  const extra = parseLiveBody(body({ title: "T" }, { slug: "x" }));
  assert.equal(!extra.ok && extra.status === 400 && extra.body.field === "slug", true);
  for (const f of [null, [], "x", 3]) {
    const r = parseLiveBody(body(f));
    assert.equal(!r.ok && r.status === 400 && r.body.field === "fields", true);
  }
  assert.equal(parseLiveBody(null).ok, false);
  assert.equal(parseLiveBody([]).ok, false);
  // A present but malformed actor ⇒ 422 invalid from the PATCH parser (bare keys).
  const badActor = parseLiveBody({ tenant: "gcv", expectedVersion: 4, actor: { email: "nope", role: "editor" }, fields: { title: "T" } });
  assert.equal(!badActor.ok && badActor.status === 422 && (badActor.body.fields as Doc)["actor.email"] === "format", true);
  // A value error keeps the PATCH map with the BARE key.
  const badTitle = parseLiveBody(body({ title: "" }));
  assert.equal(!badTitle.ok && badTitle.status === 422 && (badTitle.body.fields as Doc).title === "required", true);
  // Accepted: the flat value carries tenant / actor / expectedVersion and only field keys in `present`.
  const ok = parseLiveBody(body({ title: " T ", dek: null }));
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual([ok.value.tenant, ok.value.expectedVersion, ok.value.title, ok.value.dek, ok.value.present], ["gcv", 4, "T", null, ["title", "dek"]]);
});

describe("HUB_LIVE_FIELD_KEYS (D4)", () => {
  it("is HUB_DRAFT_FIELD_KEYS minus slug — exactly 19 keys (heroImageId / leadImageCaption parse; liveLockedReason locks them per tenant; heroFocal 10-11-26)", () => {
    assert.deepEqual([...HUB_LIVE_FIELD_KEYS], [...DERIVED_LIVE_FIELD_KEYS]);
    assert.equal(HUB_LIVE_FIELD_KEYS.length, 19);
    assert.equal((HUB_LIVE_FIELD_KEYS as readonly string[]).includes("slug"), false);
    // heroFocal sits right after the image keys (draft order) and is never media-locked.
    const keys = HUB_LIVE_FIELD_KEYS as readonly string[];
    assert.equal(keys.indexOf("heroFocal"), keys.indexOf("leadImageCaption") + 1);
    assert.equal((HUB_LIVE_WIDE_FIELD_KEYS as readonly string[]).includes("heroFocal"), false);
    assert.equal(liveLockedReason({ heroFocal: { x: 10, y: 20 } }, false), null);
  });
});

describe("liveBaseOverlay (snapshot-drift guard)", () => {
  // pre = main row (locale "all"); base = the latest version snapshot Payload merges a non-draft update over.
  const pre: Doc = { id: 7, version: 4, author: 9, tags: [4, 5], title: { en: "Main", fr: "Principal" }, body: { en: { root: { type: "root", children: [] } } }, deepDive: false, publishedAt: "2026-10-01T00:00:00.000Z" };

  it("no base or no difference ⇒ nothing to pin", () => {
    assert.deepEqual(liveBaseOverlay({ pre, base: null, data: {} }), { overlay: {}, keys: [] });
    assert.deepEqual(liveBaseOverlay({ pre, base: { ...pre, updatedAt: "x", version: 3, id: 99 }, data: {} }), { overlay: {}, keys: [] });
  });

  it("a plain field that drifted is pinned to main's value, null when main has none", () => {
    const r = liveBaseOverlay({ pre, base: { ...pre, author: 3, tags: [1], publishedAt: "2026-09-01T00:00:00.000Z", sponsor: "S" }, data: {} });
    assert.deepEqual(r.overlay, { author: 9, tags: [4, 5], publishedAt: "2026-10-01T00:00:00.000Z", sponsor: null });
    assert.deepEqual(r.keys, ["author", "tags", "publishedAt", "sponsor"]);
  });

  it("a key already in data (the edit's own column) is never touched", () => {
    assert.deepEqual(liveBaseOverlay({ pre, base: { ...pre, author: 3 }, data: { author: 11 } }).overlay, {});
  });

  it("a localized field drifted on en is pinned to main's en; a drift on another locale is left for D12", () => {
    const enDrift = liveBaseOverlay({ pre, base: { ...pre, title: { en: "Old", fr: "Principal" } }, data: {} });
    assert.deepEqual(enDrift.overlay, { title: "Main" });
    const frDrift = liveBaseOverlay({ pre, base: { ...pre, title: { en: "Main", fr: "Ancien" } }, data: {} });
    assert.deepEqual(frDrift.overlay, {});
    const bodyDrift = liveBaseOverlay({ pre, base: { ...pre, body: { en: { root: { type: "root", children: [{ type: "paragraph" }] } } } }, data: {} });
    assert.deepEqual(bodyDrift.overlay, { body: { root: { type: "root", children: [] } } });
  });

  it("never pins the keys the write itself recomputes", () => {
    const r = liveBaseOverlay({
      pre: { ...pre, translationStatus: [{ locale: "fr", state: "pending" }], lastEditedBy: 1, _status: "published", createdAt: "a", updatedAt: "b" },
      base: { ...pre, translationStatus: [], lastEditedBy: 2, _status: "draft", createdAt: "c", updatedAt: "d", version: 1 },
      data: {},
    });
    assert.deepEqual(r.overlay, {});
  });

  it("the overlay is not a changed column: livePostWriteCheck still compares it", () => {
    const pre2 = { ...pre, workflowStatus: "published" };
    const post = { ...pre2, author: 3 }; // the pin did not take effect
    const res = livePostWriteCheck({ pre: pre2, post: { ...post, workflowStatus: "published", _status: "published", version: 5 }, latest: { _status: "published", version: 5 }, changedColumns: ["title"], currentVersion: 4, translationsActive: false, localized: ["title", "body"] });
    assert.deepEqual(res, { ok: false, leg: "fields", detail: ["author"] });
  });
});
