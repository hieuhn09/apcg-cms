/**
 * APCG partner tick (16-12-26): body parser of the hub route, feed token check, feed
 * item shape. Pure; no database.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  APCG_FEED_DEFAULT_LIMIT,
  APCG_FEED_MAX_LIMIT,
  APCG_PARTNER_NAME_MAX,
  absoluteUrl,
  checkFeedToken,
  feedLimit,
  normalizePartnerName,
  parseApcgPartnerBody,
  toFeedItem,
} from "./apcg-featured";

const actor = { email: "e@x.test", role: "editor" };

describe("parseApcgPartnerBody", () => {
  it("accepts a tick with a name", () => {
    const r = parseApcgPartnerBody({ tenant: " gcv ", featured: true, partnerName: "  Petrie PR  Singapore ", actor });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.body.tenant, "gcv");
      assert.equal(r.body.featured, true);
      assert.equal(r.body.partnerName, "Petrie PR Singapore");
      assert.deepEqual(r.body.actor, actor);
    }
  });
  it("name is optional; blank means none", () => {
    for (const partnerName of [undefined, null, "", "   "]) {
      const r = parseApcgPartnerBody({ tenant: "wad", featured: true, ...(partnerName === undefined ? {} : { partnerName }), actor });
      assert.equal(r.ok, true);
      if (r.ok) assert.equal(r.body.partnerName, null);
    }
  });
  it("unticking drops the name", () => {
    const r = parseApcgPartnerBody({ tenant: "wad", featured: false, partnerName: "Snøhetta", actor });
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.body.partnerName, null);
  });
  it("refuses unknown keys, missing tenant, non-boolean featured, bad actor", () => {
    assert.equal(parseApcgPartnerBody({ tenant: "gcv", featured: true, actor, extra: 1 }).ok, false);
    assert.equal(parseApcgPartnerBody({ tenant: "", featured: true, actor }).ok, false);
    assert.equal(parseApcgPartnerBody({ featured: true, actor }).ok, false);
    assert.equal(parseApcgPartnerBody({ tenant: "gcv", featured: "yes", actor }).ok, false);
    assert.equal(parseApcgPartnerBody({ tenant: "gcv", featured: true }).ok, false);
    assert.equal(parseApcgPartnerBody({ tenant: "gcv", featured: true, actor: { email: "a@b.c" } }).ok, false);
    assert.equal(parseApcgPartnerBody({ tenant: "gcv", featured: true, actor: { ...actor, x: 1 } }).ok, false);
    assert.equal(parseApcgPartnerBody([]).ok, false);
    assert.equal(parseApcgPartnerBody(null).ok, false);
  });
  it("refuses a non-string or too long name", () => {
    assert.equal(parseApcgPartnerBody({ tenant: "gcv", featured: true, partnerName: 3, actor }).ok, false);
    assert.equal(
      parseApcgPartnerBody({ tenant: "gcv", featured: true, partnerName: "x".repeat(APCG_PARTNER_NAME_MAX + 1), actor }).ok,
      false,
    );
  });
});

describe("normalizePartnerName", () => {
  it("strips controls and bidi overrides, collapses whitespace", () => {
    const r = normalizePartnerName("GHC‮ Asia\n\tLtd\u0007");
    assert.deepEqual(r, { ok: true, value: "GHC Asia Ltd" });
  });
  it("max length counts the cleaned text", () => {
    assert.deepEqual(normalizePartnerName(` ${"a".repeat(APCG_PARTNER_NAME_MAX)} `), { ok: true, value: "a".repeat(APCG_PARTNER_NAME_MAX) });
  });
});

describe("checkFeedToken", () => {
  it("unset or blank env ⇒ unconfigured (fail closed)", () => {
    assert.equal(checkFeedToken("Bearer x", undefined), "unconfigured");
    assert.equal(checkFeedToken("Bearer x", "  "), "unconfigured");
  });
  it("needs the exact bearer", () => {
    assert.equal(checkFeedToken("Bearer s3cret", "s3cret"), "ok");
    assert.equal(checkFeedToken("Bearer s3cret2", "s3cret"), "unauthorized");
    assert.equal(checkFeedToken("s3cret", "s3cret"), "unauthorized");
    assert.equal(checkFeedToken(null, "s3cret"), "unauthorized");
  });
});

describe("feedLimit", () => {
  it("defaults, floors and caps", () => {
    assert.equal(feedLimit(null), APCG_FEED_DEFAULT_LIMIT);
    assert.equal(feedLimit("abc"), APCG_FEED_DEFAULT_LIMIT);
    assert.equal(feedLimit("0"), APCG_FEED_DEFAULT_LIMIT);
    assert.equal(feedLimit("8.7"), 8);
    assert.equal(feedLimit("100000"), APCG_FEED_MAX_LIMIT);
  });
});

describe("absoluteUrl", () => {
  it("keeps absolute http(s), resolves relative against the origin, refuses the rest", () => {
    assert.equal(absoluteUrl("https://img.example.com/a.jpg", "https://cms.example.com"), "https://img.example.com/a.jpg");
    assert.equal(absoluteUrl("/api/media/file/a.jpg", "https://cms.example.com"), "https://cms.example.com/api/media/file/a.jpg");
    assert.equal(absoluteUrl("javascript:alert(1)", "https://cms.example.com"), null);
    assert.equal(absoluteUrl("", "https://cms.example.com"), null);
    assert.equal(absoluteUrl(null, "https://cms.example.com"), null);
  });
});

describe("toFeedItem", () => {
  const origin = "https://cms.example.com";
  const article = {
    id: 42,
    title: "Soneva Secret Makes Privacy the Luxury",
    slug: "soneva-secret-maldives-privacy-luxury",
    publishedAt: "2026-12-14T03:00:00.000Z",
    pillar: { id: 1, slug: "stay" },
    tenant: { id: 3, slug: "gcv", name: "GlobalChicVoyage", domain: "globalchicvoyage.com" },
    heroImage: {
      id: 9,
      url: "/api/media/file/soneva.jpg",
      alt: "Overwater villas",
      width: 2400,
      height: 1600,
      sizes: { card: { url: "/api/media/file/soneva-800x533.jpg", width: 800, height: 533 } },
    },
    body: { secret: true },
  };
  it("shapes a card item and prefers the card rendition", () => {
    assert.deepEqual(toFeedItem(article, "Petrie PR Singapore", origin), {
      id: 42,
      title: "Soneva Secret Makes Privacy the Luxury",
      slug: "soneva-secret-maldives-privacy-luxury",
      publishedAt: "2026-12-14T03:00:00.000Z",
      pillarSlug: "stay",
      tenant: { slug: "gcv", name: "GlobalChicVoyage", domain: "globalchicvoyage.com" },
      partnerName: "Petrie PR Singapore",
      image: { url: "https://cms.example.com/api/media/file/soneva-800x533.jpg", alt: "Overwater villas", width: 800, height: 533 },
    });
  });
  it("falls back to the original image, or none", () => {
    const noCard = { ...article, heroImage: { ...article.heroImage, sizes: {} } };
    assert.equal(toFeedItem(noCard, null, origin)?.image?.url, "https://cms.example.com/api/media/file/soneva.jpg");
    assert.equal(toFeedItem({ ...article, heroImage: null }, null, origin)?.image, null);
  });
  it("null when a card could not render (no title, slug or tenant slug)", () => {
    assert.equal(toFeedItem({ ...article, title: "" }, null, origin), null);
    assert.equal(toFeedItem({ ...article, slug: undefined }, null, origin), null);
    assert.equal(toFeedItem({ ...article, tenant: 3 }, null, origin), null);
    assert.equal(toFeedItem(null, null, origin), null);
  });
});
