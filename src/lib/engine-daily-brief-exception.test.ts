/**
 * Engine daily-brief exception (asn The Brief, owner decision D13, 02-12-26).
 * The engine may write the engine-blocked asn pillar `the-brief` ONLY with
 * contentType "daily-brief" + slug the-brief-YYYY-MM-DD + no sub-section.
 * Everything else stays blocked exactly as before. Pure; no DB, no network.
 *   npm run test:engine-brief
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  ENGINE_BLOCKED_PILLARS,
  ENGINE_DAILY_BRIEF_PILLARS,
  ENGINE_DAILY_BRIEF_SLUG_RE,
  isEngineBlockedPillar,
  isEngineDailyBriefException,
  isHubBlockedPillar,
} from "./constants";

const BRIEF = { pillarSlug: "the-brief", contentType: "daily-brief", slug: "the-brief-2026-12-02" } as const;

/** Mirror of the intake gate (route.ts step 3b): true ⇒ 422. */
const intakeRefuses = (tenant: string | null, body: Record<string, unknown>) =>
  isEngineBlockedPillar(tenant, String(body.pillarSlug ?? "")) && !isEngineDailyBriefException(tenant, body);

describe("isEngineDailyBriefException — positive", () => {
  it("asn the-brief + daily-brief + the-brief-YYYY-MM-DD + no sub-section ⇒ allowed", () => {
    assert.equal(isEngineDailyBriefException("asn", BRIEF), true);
    assert.equal(intakeRefuses("asn", BRIEF), false);
  });
  it("the exact engine payload shape is allowed", () => {
    const body = {
      publicationId: "asn",
      engineDraftId: "content-engine:asn:brief:the-brief-2026-12-02",
      title: "The Brief: Asia's economy, 2 December 2026",
      slug: "the-brief-2026-12-02",
      dek: "d",
      pillarSlug: "the-brief",
      body_markdown: "## A\n\nB",
      tags: [],
      byline: "Linh Tran",
      contentType: "daily-brief",
      heroImageUrl: "https://example.com/a.jpg",
      sourceProvenance: { url: "", name: "" },
      publishedAt: "2026-12-02T00:00:00.000Z",
    };
    assert.equal(intakeRefuses("asn", body), false);
  });
  it("empty / null sub-section fields count as absent", () => {
    assert.equal(isEngineDailyBriefException("asn", { ...BRIEF, subSectionSlug: "", subSectionSlugs: [], secondarySubSections: [] }), true);
    assert.equal(isEngineDailyBriefException("asn", { ...BRIEF, subSectionSlug: null, subSectionSlugs: ["", "  "] }), true);
  });
  it("pillar compare is case/whitespace-insensitive like the block itself", () => {
    assert.equal(isEngineDailyBriefException("asn", { ...BRIEF, pillarSlug: " The-Brief " }), true);
  });
});

describe("isEngineDailyBriefException — negative (stays 422)", () => {
  it("the-brief without contentType ⇒ blocked", () => {
    assert.equal(intakeRefuses("asn", { pillarSlug: BRIEF.pillarSlug, slug: BRIEF.slug }), true);
  });
  it("the-brief with contentType article / other / padded / wrong case ⇒ blocked", () => {
    for (const contentType of ["article", "brief", " daily-brief", "Daily-Brief", null, 1]) {
      assert.equal(intakeRefuses("asn", { ...BRIEF, contentType }), true, String(contentType));
    }
  });
  it("the-brief with a non-matching or missing slug ⇒ blocked", () => {
    for (const slug of [undefined, "", "the-brief", "the-brief-2026-12-2", "the-brief-2026-12-02-x", "x-the-brief-2026-12-02", "The-Brief-2026-12-02", "the-brief-20261202", "daily-brief-2026-12-02", " the-brief-2026-12-02"]) {
      assert.equal(intakeRefuses("asn", { ...BRIEF, slug }), true, String(slug));
    }
  });
  it("the-brief with any sub-section (week-ahead / weekend-read / other) ⇒ blocked", () => {
    assert.equal(intakeRefuses("asn", { ...BRIEF, subSectionSlug: "week-ahead" }), true);
    assert.equal(intakeRefuses("asn", { ...BRIEF, subSectionSlug: "weekend-read" }), true);
    assert.equal(intakeRefuses("asn", { ...BRIEF, subSectionSlugs: ["weekend-read"] }), true);
    assert.equal(intakeRefuses("asn", { ...BRIEF, subSectionSlugs: "week-ahead" }), true);
    assert.equal(intakeRefuses("asn", { ...BRIEF, secondarySubSections: [{ pillarSlug: "the-brief", subSectionSlug: "week-ahead" }] }), true);
  });
  it("other asn engine-blocked pillars stay blocked even with a full brief payload", () => {
    for (const pillarSlug of ["columns", "explainers", "press-room"]) {
      assert.equal(intakeRefuses("asn", { ...BRIEF, pillarSlug }), true, pillarSlug);
    }
  });
  it("other tenants: every engine-blocked pillar stays blocked with a full brief payload", () => {
    for (const [tenant, list] of Object.entries(ENGINE_BLOCKED_PILLARS)) {
      if (tenant === "asn") continue;
      for (const pillarSlug of list) {
        assert.equal(isEngineDailyBriefException(tenant, { ...BRIEF, pillarSlug }), false, `${tenant}/${pillarSlug}`);
        assert.equal(intakeRefuses(tenant, { ...BRIEF, pillarSlug }), true, `${tenant}/${pillarSlug}`);
      }
      assert.equal(isEngineDailyBriefException(tenant, BRIEF), false, `${tenant}/the-brief`);
    }
  });
  it("no tenant / no pillar ⇒ false", () => {
    assert.equal(isEngineDailyBriefException(null, BRIEF), false);
    assert.equal(isEngineDailyBriefException(undefined, BRIEF), false);
    assert.equal(isEngineDailyBriefException("asn", { ...BRIEF, pillarSlug: undefined }), false);
  });
});

describe("unchanged surroundings", () => {
  it("block list untouched: asn still lists the-brief, columns, explainers, press-room", () => {
    assert.deepEqual(ENGINE_BLOCKED_PILLARS.asn, ["the-brief", "columns", "explainers", "press-room"]);
    assert.equal(isEngineBlockedPillar("asn", "the-brief"), true);
  });
  it("exception table is exactly { asn: [the-brief] } and every entry is engine-blocked", () => {
    assert.deepEqual(ENGINE_DAILY_BRIEF_PILLARS, { asn: ["the-brief"] });
    for (const [t, list] of Object.entries(ENGINE_DAILY_BRIEF_PILLARS)) for (const s of list) assert.equal(isEngineBlockedPillar(t, s), true);
    assert.equal(ENGINE_DAILY_BRIEF_SLUG_RE.source, "^the-brief-\\d{4}-\\d{2}-\\d{2}$");
  });
  it("hub gate unchanged: asn the-brief still hub-blocked", () => {
    assert.equal(isHubBlockedPillar("asn", "the-brief"), true);
  });
  it("ordinary engine-writable asn pillar unaffected (no block, exception irrelevant)", () => {
    assert.equal(intakeRefuses("asn", { pillarSlug: "economies" }), false);
  });
  it("intake route wires the exception into the blocked-pillar gate (before idempotency) and stores contentType", () => {
    const src = readFileSync(path.join(process.cwd(), "src/app/api/engine/intake/route.ts"), "utf8");
    assert.match(src, /isEngineBlockedPillar\(tenant\.slug as string \| undefined, pillarSlugStr\) && !isEngineDailyBriefException\(tenant\.slug as string \| undefined, body\)/);
    assert.ok(src.indexOf("isEngineDailyBriefException(tenant.slug") < src.indexOf("// 4. Idempotency lookup"));
    assert.match(src, /const contentType = toContentTypeValue\(body\.contentType\) \?\? "article";/);
    assert.match(src, /\n\s+contentType,\n/);
  });
});
