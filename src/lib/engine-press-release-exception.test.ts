/**
 * Engine press-release exception (PR lane, owner decision 14-12-26). Press
 * releases written by the content engine's PR lane default to the tenant's
 * Press Room. The engine may write that otherwise engine-blocked pillar ONLY
 * with `pressRelease: true` and ONLY when the pillar is exactly one of the
 * tenant's SINGLE_HOME_PILLARS; the single-home rules (intake step 3c) still
 * apply. Everything else stays blocked exactly as before. Pure; no DB, no
 * network.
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
  isHubBlockedPillar,
} from "./constants";
import { checkIntakeSingleHome } from "./single-home-pillars";

/** Mirror of the intake gate (route.ts step 3b): true ⇒ 422 "pillar not writable by engine". */
const gateRefuses = (tenant: string | null, body: Record<string, unknown>) =>
  isEngineBlockedPillar(tenant, String(body.pillarSlug ?? "")) &&
  !isEngineDailyBriefException(tenant, body) &&
  !isEnginePressReleaseException(tenant, body);

/** Steps 3b + 3c together: the reason the intake would answer 422 with, or null. */
const intakeReason = (tenant: string, body: Record<string, unknown>): string | null =>
  gateRefuses(tenant, body) ? "pillar not writable by engine" : checkIntakeSingleHome(tenant, body);

/** The four PR-lane titles: content-engine hub slug -> Central tenant slug. */
const PR_TENANTS = ["brief-asia", "gcv", "wad", "dtw"] as const;

/** The exact shape the content-engine intake clients send for a PR-lane article in the Press Room. */
const prBody = (tenant: string) => ({
  publicationId: tenant,
  engineDraftId: `content-engine:${tenant}:00000000-0000-4000-8000-000000000001`,
  title: "Company X opens a new plant in Da Nang",
  dek: "d",
  pillarSlug: "pressroom",
  pressRelease: true,
  body_markdown: "## A\n\nB",
  tags: [],
  byline: "Linh Tran",
  heroImageUrl: "https://example.com/a.jpg",
  sourceProvenance: { url: "https://example.com/release", name: "Company X" },
  publishedAt: "2026-12-14T00:00:00.000Z",
});

describe("isEnginePressReleaseException — allowed with the marker", () => {
  for (const tenant of PR_TENANTS) {
    it(`${tenant}: pressroom + pressRelease:true passes the gate and the single-home check`, () => {
      assert.equal(isEnginePressReleaseException(tenant, { pillarSlug: "pressroom", pressRelease: true }), true);
      assert.equal(intakeReason(tenant, prBody(tenant)), null);
    });
  }
  it("brief-asia: a `sections` entry equal to the primary is ignored (the resolver drops it too)", () => {
    assert.equal(intakeReason("brief-asia", { ...prBody("brief-asia"), sections: ["pressroom"] }), null);
  });
  it("hyphenated Press Rooms (gtp, vowasia, agr, amb, asn) follow their own slug", () => {
    for (const tenant of ["gtp", "vowasia", "agr", "amb", "asn"]) {
      assert.equal(gateRefuses(tenant, { pillarSlug: "press-room", pressRelease: true }), false, tenant);
      assert.equal(gateRefuses(tenant, { pillarSlug: "pressroom", pressRelease: true }), false, `${tenant} pressroom is not blocked at all`);
      assert.equal(isEnginePressReleaseException(tenant, { pillarSlug: "pressroom", pressRelease: true }), false, tenant);
    }
  });
});

describe("still 422 without the marker", () => {
  for (const tenant of PR_TENANTS) {
    it(`${tenant}: pressroom without pressRelease ⇒ blocked`, () => {
      const body: Record<string, unknown> = { ...prBody(tenant) };
      delete body.pressRelease;
      assert.equal(gateRefuses(tenant, body), true);
    });
  }
  it("only boolean true counts as the marker", () => {
    for (const pressRelease of [false, "true", 1, "1", "yes", null, undefined, {}, [true]]) {
      assert.equal(gateRefuses("wad", { pillarSlug: "pressroom", pressRelease }), true, String(pressRelease));
    }
  });
  it("a case/whitespace variant of the Press Room slug stays blocked even with the marker", () => {
    for (const pillarSlug of [" pressroom", "pressroom ", "PRESSROOM", "PressRoom"]) {
      assert.equal(gateRefuses("gcv", { pillarSlug, pressRelease: true }), true, JSON.stringify(pillarSlug));
    }
  });
});

describe("other blocked pillars stay blocked with the marker", () => {
  it("gcv exclusive ⇒ blocked", () => {
    assert.equal(gateRefuses("gcv", { pillarSlug: "exclusive", pressRelease: true }), true);
  });
  it("every engine-blocked pillar that is not the tenant's single-home pillar stays blocked", () => {
    for (const [tenant, list] of Object.entries(ENGINE_BLOCKED_PILLARS)) {
      const home = SINGLE_HOME_PILLARS[tenant] ?? [];
      for (const pillarSlug of list) {
        if (home.includes(pillarSlug)) continue;
        assert.equal(isEnginePressReleaseException(tenant, { pillarSlug, pressRelease: true }), false, `${tenant}/${pillarSlug}`);
        assert.equal(gateRefuses(tenant, { pillarSlug, pressRelease: true }), true, `${tenant}/${pillarSlug}`);
      }
    }
  });
  it("a tenant without a single-home pillar (aer) has no exception at all", () => {
    for (const pillarSlug of ENGINE_BLOCKED_PILLARS.aer ?? []) {
      assert.equal(gateRefuses("aer", { pillarSlug, pressRelease: true }), true, pillarSlug);
    }
    assert.equal(isEnginePressReleaseException("aer", { pillarSlug: "pressroom", pressRelease: true }), false);
  });
  it("another tenant's Press Room slug does not open this tenant (world-travel-brief has none)", () => {
    assert.equal(isEnginePressReleaseException("world-travel-brief", { pillarSlug: "pressroom", pressRelease: true }), false);
  });
  it("no tenant / no pillar ⇒ false", () => {
    assert.equal(isEnginePressReleaseException(null, { pillarSlug: "pressroom", pressRelease: true }), false);
    assert.equal(isEnginePressReleaseException(undefined, { pillarSlug: "pressroom", pressRelease: true }), false);
    assert.equal(isEnginePressReleaseException("wad", { pressRelease: true }), false);
    assert.equal(isEnginePressReleaseException("wad", { pillarSlug: 7, pressRelease: true }), false);
  });
});

describe("single-home rules still apply after the gate (step 3c)", () => {
  for (const tenant of PR_TENANTS) {
    it(`${tenant}: sub-section / secondary section with the marker ⇒ single-home 422`, () => {
      const base = prBody(tenant);
      assert.match(intakeReason(tenant, { ...base, subSectionSlug: "x" }) ?? "", /^pillar rule:/);
      assert.match(intakeReason(tenant, { ...base, subSectionSlugs: ["x"] }) ?? "", /^pillar rule:/);
      assert.match(intakeReason(tenant, { ...base, sections: ["pressroom", "markets"] }) ?? "", /^pillar rule:/);
      assert.match(intakeReason(tenant, { ...base, secondarySubSections: [{ pillarSlug: "pressroom", subSectionSlug: "x" }] }) ?? "", /^pillar rule:/);
    });
  }
});

describe("dtw follows its taxonomy", () => {
  it("dtw pressroom is single-home and engine-blocked, so the marker opens it exactly like the others", () => {
    assert.deepEqual(SINGLE_HOME_PILLARS.dtw, ["pressroom"]);
    assert.deepEqual(ENGINE_BLOCKED_PILLARS.dtw, ["pressroom"]);
    assert.equal(gateRefuses("dtw", { pillarSlug: "pressroom", pressRelease: true }), false);
    assert.equal(gateRefuses("dtw", { pillarSlug: "pressroom" }), true);
  });
});

describe("unchanged surroundings", () => {
  it("block and single-home tables untouched for the four PR titles", () => {
    assert.deepEqual(ENGINE_BLOCKED_PILLARS["brief-asia"], ["pressroom"]);
    assert.deepEqual(ENGINE_BLOCKED_PILLARS.gcv, ["exclusive", "pressroom"]);
    assert.deepEqual(ENGINE_BLOCKED_PILLARS.wad, ["pressroom"]);
    for (const t of PR_TENANTS) assert.deepEqual(SINGLE_HOME_PILLARS[t], ["pressroom"], t);
  });
  it("every single-home pillar is engine-blocked (so the exception only ever widens a block, never a free pillar)", () => {
    for (const [t, list] of Object.entries(SINGLE_HOME_PILLARS)) for (const s of list) assert.equal(isEngineBlockedPillar(t, s), true, `${t}/${s}`);
  });
  it("ordinary engine-writable pillars unaffected by the marker", () => {
    assert.equal(gateRefuses("wad", { pillarSlug: "architecture", pressRelease: true }), false);
    assert.equal(gateRefuses("wad", { pillarSlug: "architecture" }), false);
  });
  it("hub gate unchanged (the exception is intake-only)", () => {
    assert.equal(isHubBlockedPillar("gcv", "exclusive"), false);
    assert.equal(isHubBlockedPillar("wad", "pressroom"), false);
    assert.equal(isHubBlockedPillar("asn", "the-brief"), true);
  });
  it("intake route wires the exception into the blocked-pillar gate (before idempotency) and declares the field", () => {
    const src = readFileSync(path.join(process.cwd(), "src/app/api/engine/intake/route.ts"), "utf8");
    assert.match(
      src,
      /isEngineBlockedPillar\(tenant\.slug as string \| undefined, pillarSlugStr\) && !isEngineDailyBriefException\(tenant\.slug as string \| undefined, body\) && !isEnginePressReleaseException\(tenant\.slug as string \| undefined, body\)/,
    );
    assert.ok(src.indexOf("isEnginePressReleaseException(tenant.slug") < src.indexOf("checkIntakeSingleHome(tenant.slug"));
    assert.ok(src.indexOf("checkIntakeSingleHome(tenant.slug") < src.indexOf("// 4. Idempotency lookup"));
    assert.match(src, /\n\s+pressRelease\?: unknown;\n/);
  });
});
