/**
 * Engine intake author rule (owner decision 15-12-26: a press release has no
 * author). On the create path a press release filed under the press-release
 * exception (`pressRelease: true` + the tenant's single-home Press Room) may
 * come with an empty byline and is then created with NO author; a non-empty
 * byline is matched or created as today; every other empty byline stays 400.
 * Pure; no DB, no network. The real Payload save path is the Articles `author`
 * validate (`articleAuthorValidate`, covered in src/hooks/single-home-pillar.test.ts).
 *   npm run test:engine-press
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  ENGINE_BLOCKED_PILLARS,
  SINGLE_HOME_PILLARS,
  isEngineBlockedPillar,
  isEngineDailyBriefException,
  isEnginePressReleaseException,
  normalizeEngineBlockedSlug,
} from "./constants";
import { checkIntakeSingleHome } from "./single-home-pillars";
import { MISSING_BYLINE_REASON, engineIntakeAuthorStep } from "./engine-intake-author";

type Body = Record<string, unknown>;
type Outcome =
  | { status: 422; reason: string }
  | { status: 400; reason: string }
  | { status: 201; author: string | null; resolveCalls: string[] };

/** The intake's byline parse (route.ts step 3): trimmed string, "" when absent / blank / not a string. */
const parseByline = (b: unknown): string => (typeof b === "string" && b.trim().length > 0 ? b.trim() : "");

/**
 * Mirror of the intake CREATE path, in route order: gate 3b (engine-blocked
 * pillar, two carve-outs) → 3c (single-home) → author step → create. The fake
 * `resolveOrCreateAuthor` records every call, so "no author record is looked up
 * or created" is checked, not assumed.
 */
function intakeCreate(tenant: string, body: Body): Outcome {
  const pillarSlug = String(body.pillarSlug ?? "");
  if (isEngineBlockedPillar(tenant, pillarSlug) && !isEngineDailyBriefException(tenant, body) && !isEnginePressReleaseException(tenant, body)) {
    return { status: 422, reason: `pillar not writable by engine: ${normalizeEngineBlockedSlug(pillarSlug)}` };
  }
  const singleHome = checkIntakeSingleHome(tenant, body);
  if (singleHome) return { status: 422, reason: singleHome };
  const resolveCalls: string[] = [];
  const resolveOrCreateAuthor = (name: string) => {
    resolveCalls.push(name);
    return `author:${name}`;
  };
  const step = engineIntakeAuthorStep(tenant, body, parseByline(body.byline));
  if (step.kind === "refuse") return { status: 400, reason: step.reason };
  const author = step.kind === "resolve" ? resolveOrCreateAuthor(step.byline) : null;
  return { status: 201, author, resolveCalls };
}

/** The four PR-lane titles (Central tenant slugs). */
const PR_TENANTS = ["brief-asia", "gcv", "wad", "dtw"] as const;

/** The shape the content-engine intake clients send for a PR-lane article, without a byline. */
const prBody = (tenant: string, pillarSlug = "pressroom"): Body => ({
  publicationId: tenant,
  engineDraftId: `content-engine:${tenant}:00000000-0000-4000-8000-000000000002`,
  title: "Company X opens a new plant in Da Nang",
  dek: "d",
  pillarSlug,
  pressRelease: true,
  body_markdown: "## A\n\nB",
  tags: [],
  sourceProvenance: { url: "https://example.com/release", name: "Company X" },
  publishedAt: "2026-12-15T00:00:00.000Z",
});

describe("press release with an empty byline ⇒ 201, no author", () => {
  for (const tenant of PR_TENANTS) {
    it(`${tenant}: byline absent ⇒ 201, author none, no author lookup/create`, () => {
      assert.deepEqual(intakeCreate(tenant, prBody(tenant)), { status: 201, author: null, resolveCalls: [] });
    });
  }
  it("empty, blank and non-string bylines all count as empty", () => {
    for (const byline of ["", "   ", "\n\t", null, 7, {}, [], false]) {
      assert.deepEqual(intakeCreate("wad", { ...prBody("wad"), byline }), { status: 201, author: null, resolveCalls: [] }, JSON.stringify(byline));
    }
  });
  it("hyphenated Press Rooms (gtp, vowasia, agr, amb, asn) follow their own slug", () => {
    for (const tenant of ["gtp", "vowasia", "agr", "amb", "asn"]) {
      assert.deepEqual(intakeCreate(tenant, prBody(tenant, "press-room")), { status: 201, author: null, resolveCalls: [] }, tenant);
    }
  });
  it("engineIntakeAuthorStep answers `none` exactly when the press-release exception holds", () => {
    for (const [tenant, homes] of Object.entries(SINGLE_HOME_PILLARS)) {
      for (const pillarSlug of homes) {
        assert.deepEqual(engineIntakeAuthorStep(tenant, { pillarSlug, pressRelease: true }, ""), { kind: "none" }, `${tenant}/${pillarSlug}`);
        assert.equal(isEnginePressReleaseException(tenant, { pillarSlug, pressRelease: true }), true, `${tenant}/${pillarSlug}`);
      }
    }
  });
});

describe("press release WITH a byline ⇒ author matched or created as today", () => {
  for (const tenant of PR_TENANTS) {
    it(`${tenant}: byline "Linh Tran" ⇒ 201, resolveOrCreateAuthor("Linh Tran") once`, () => {
      assert.deepEqual(intakeCreate(tenant, { ...prBody(tenant), byline: "Linh Tran" }), {
        status: 201,
        author: "author:Linh Tran",
        resolveCalls: ["Linh Tran"],
      });
    });
  }
  it("the byline is trimmed before the lookup (unchanged parse)", () => {
    assert.deepEqual(intakeCreate("gcv", { ...prBody("gcv"), byline: "  Linh Tran \n" }).status, 201);
    assert.deepEqual((intakeCreate("gcv", { ...prBody("gcv"), byline: "  Linh Tran \n" }) as { resolveCalls: string[] }).resolveCalls, ["Linh Tran"]);
  });
  it("engineIntakeAuthorStep: non-empty byline ⇒ `resolve` on every pillar, marker or not", () => {
    assert.deepEqual(engineIntakeAuthorStep("wad", { pillarSlug: "pressroom", pressRelease: true }, "Linh Tran"), { kind: "resolve", byline: "Linh Tran" });
    assert.deepEqual(engineIntakeAuthorStep("wad", { pillarSlug: "architecture" }, "Linh Tran"), { kind: "resolve", byline: "Linh Tran" });
    assert.deepEqual(engineIntakeAuthorStep(null, {}, "Linh Tran"), { kind: "resolve", byline: "Linh Tran" });
  });
});

describe("every other empty byline still 400 `missing byline (required author)`", () => {
  const BAD = { status: 400, reason: "missing byline (required author)" };
  it("the reason text is unchanged", () => {
    assert.equal(MISSING_BYLINE_REASON, "missing byline (required author)");
  });
  it("ordinary pillars (no marker) ⇒ 400", () => {
    assert.deepEqual(intakeCreate("wad", { pillarSlug: "architecture" }), BAD);
    assert.deepEqual(intakeCreate("gcv", { pillarSlug: "travel", byline: "  " }), BAD);
    assert.deepEqual(intakeCreate("dtw", { pillarSlug: "ai", byline: "" }), BAD);
    assert.deepEqual(intakeCreate("brief-asia", { pillarSlug: "asia" }), BAD);
    assert.deepEqual(intakeCreate("world-travel-brief", { pillarSlug: "destinations" }), BAD);
  });
  it("an ordinary pillar WITH pressRelease:true ⇒ still 400 (the marker only matters for the Press Room)", () => {
    assert.deepEqual(intakeCreate("wad", { pillarSlug: "architecture", pressRelease: true }), BAD);
    assert.deepEqual(intakeCreate("gtp", { pillarSlug: "events-awards", pressRelease: true }), BAD);
    // world-travel-brief has no single-home pillar: its `pressroom` slug is an ordinary pillar here.
    assert.deepEqual(intakeCreate("world-travel-brief", { pillarSlug: "pressroom", pressRelease: true }), BAD);
  });
  it("the asn daily brief (the other carve-out) still needs a byline", () => {
    assert.deepEqual(intakeCreate("asn", { pillarSlug: "the-brief", contentType: "daily-brief", slug: "the-brief-2026-12-15" }), BAD);
  });
  it("engineIntakeAuthorStep refuses when the exception does not hold", () => {
    const refuse = { kind: "refuse", reason: MISSING_BYLINE_REASON };
    for (const pressRelease of [undefined, false, "true", 1, null, [true]]) {
      assert.deepEqual(engineIntakeAuthorStep("wad", { pillarSlug: "pressroom", pressRelease }, ""), refuse, String(pressRelease));
    }
    assert.deepEqual(engineIntakeAuthorStep(null, { pillarSlug: "pressroom", pressRelease: true }, ""), refuse);
    assert.deepEqual(engineIntakeAuthorStep("wad", { pressRelease: true }, ""), refuse);
    assert.deepEqual(engineIntakeAuthorStep("gcv", { pillarSlug: " pressroom", pressRelease: true }, ""), refuse);
  });
});

describe("a press release whose pillar is not single-home keeps the existing 422", () => {
  it("gcv exclusive + marker + no byline ⇒ 422 pillar not writable (never reaches the author step)", () => {
    assert.deepEqual(intakeCreate("gcv", { pillarSlug: "exclusive", pressRelease: true }), { status: 422, reason: "pillar not writable by engine: exclusive" });
  });
  it("every engine-blocked, non-single-home pillar ⇒ 422 with the marker and no byline", () => {
    for (const [tenant, list] of Object.entries(ENGINE_BLOCKED_PILLARS)) {
      const home = SINGLE_HOME_PILLARS[tenant] ?? [];
      for (const pillarSlug of list) {
        if (home.includes(pillarSlug)) continue;
        assert.deepEqual(intakeCreate(tenant, { pillarSlug, pressRelease: true }), { status: 422, reason: `pillar not writable by engine: ${pillarSlug}` }, `${tenant}/${pillarSlug}`);
      }
    }
  });
  it("a case/whitespace variant of the Press Room slug ⇒ 422, not 201", () => {
    assert.deepEqual(intakeCreate("wad", { pillarSlug: " PRESSROOM ", pressRelease: true }), { status: 422, reason: "pillar not writable by engine: pressroom" });
  });
  it("the Press Room WITHOUT the marker ⇒ 422 (unchanged), byline or not", () => {
    for (const tenant of PR_TENANTS) {
      const body: Body = { ...prBody(tenant) };
      delete body.pressRelease;
      assert.deepEqual(intakeCreate(tenant, body), { status: 422, reason: "pillar not writable by engine: pressroom" }, tenant);
      assert.deepEqual(intakeCreate(tenant, { ...body, byline: "Linh Tran" }), { status: 422, reason: "pillar not writable by engine: pressroom" }, tenant);
    }
  });
  it("single-home rules still win over the author step (sub-section ⇒ 422 pillar rule)", () => {
    const r = intakeCreate("gcv", { ...prBody("gcv"), subSectionSlug: "x" });
    assert.equal(r.status, 422);
    assert.match((r as { reason: string }).reason, /^pillar rule:/);
  });
});

describe("intake route wiring", () => {
  const src = readFileSync(path.join(process.cwd(), "src/app/api/engine/intake/route.ts"), "utf8");
  const refreshStart = src.indexOf("async function refreshExisting(");
  const refreshEnd = src.indexOf("// ── Taxonomy resolution", refreshStart);
  const refresh = src.slice(refreshStart, refreshEnd);
  const create = src.slice(src.indexOf("// 5. CREATE path"), refreshStart);

  it("the create path uses engineIntakeAuthorStep with the request body, and no hardcoded byline 400 remains", () => {
    assert.match(create, /engineIntakeAuthorStep\(tenant\.slug as string \| undefined, body, byline\)/);
    assert.match(create, /if \(authorStep\.kind === "refuse"\) return json\(\{ ok: false, status: "bad_request", reason: authorStep\.reason \}, 400\);/);
    assert.doesNotMatch(src, /if \(!byline\) return json/);
  });
  it("resolveOrCreateAuthor runs only for `resolve`; otherwise author is undefined", () => {
    assert.match(
      create,
      /const authorId = authorStep\.kind === "resolve" \? await resolveOrCreateAuthor\(payload, tenant\.id, authorStep\.byline, tenant\.timezone as string \| undefined\) : undefined;/,
    );
    assert.equal(create.match(/resolveOrCreateAuthor\(/g)?.length, 1);
    assert.match(create, /\n\s+author: authorId,\n/);
  });
  it("the author step runs after the gates and the pillar lookup, before any hero work (same place as the old 400)", () => {
    assert.ok(src.indexOf("checkIntakeSingleHome(tenant.slug") < src.indexOf("engineIntakeAuthorStep(tenant.slug"));
    assert.ok(src.indexOf("unknown pillar: ${pillarSlugStr}") < src.indexOf("engineIntakeAuthorStep(tenant.slug"));
    assert.ok(src.indexOf("engineIntakeAuthorStep(tenant.slug") < src.indexOf("uploadHeroLenient(payload"));
  });
  it("refresh (re-send) never reads the byline and never writes author", () => {
    assert.ok(refreshStart > 0 && refreshEnd > refreshStart);
    assert.doesNotMatch(refresh, /byline/);
    assert.doesNotMatch(refresh, /\bauthor\b/);
    assert.doesNotMatch(refresh, /resolveOrCreateAuthor|engineIntakeAuthorStep/);
  });
});
