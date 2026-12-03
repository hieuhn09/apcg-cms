/**
 * Hero focal backfill — PURE helpers + the injectable runner for
 * `scripts/audit/apply-hero-focal.ts` (content-engine plan
 * process/features/media-engine/active/hero-person-crop-p2-auto-focal_PLAN_27-11-26.md, package E2).
 * No Payload import here, so `tsx --test` runs it without a database.
 *
 * Input CSV (produced by the content-engine backfill script, package E1):
 *   articleId,publication,engineDraftId,people,focalX,focalY,width,height
 * Optional extra column `cmsPostId` (the Central article id the engine stored after publish) is
 * used as a FALLBACK when the engineDraftId lookup finds nothing (see `findArticle`).
 *
 * Article lookup = the same one intake uses for idempotency (`src/app/api/engine/intake/route.ts`
 * step 4): `articles` where `tenant = <tenant id>` AND `engineDraftId equals <value>`, limit 1.
 * NOTE: as of 30-11-26 only some engine publishers send `engineDraftId` (gcv, wad, abb, aer, agr,
 * amb, asn, gtp, vowasia: `content-engine:<engineSlug>:<id>`); the dtw and briefasia intake clients
 * send none, so their Central rows have no engineDraftId and need `cmsPostId` to be found.
 */

import { HERO_FOCAL_MAX, HERO_FOCAL_MIN, isUnsetFocal, parseHeroFocal, focalToColumns } from "@/lib/hub-hero-focal-pure";

/** Engine publication slug → CMS tenant slug (only the ones that differ are mapped). */
export const ENGINE_TO_TENANT: Readonly<Record<string, string>> = {
  briefasia: "brief-asia",
  wtb: "world-travel-brief",
};

export function engineToTenantSlug(engineSlug: string): string {
  const s = engineSlug.trim().toLowerCase();
  return ENGINE_TO_TENANT[s] ?? s;
}

/** `content-engine:<engineSlug>:<articleId>` → engine slug, or null when the shape is wrong. */
export function engineSlugFromDraftId(draftId: string): string | null {
  const m = /^content-engine:([a-z0-9-]+):([^:\s]+)$/.exec(draftId.trim());
  return m ? m[1]! : null;
}

export interface FocalRow {
  line: number;
  articleId: string;
  publication: string;
  tenantSlug: string;
  engineDraftId: string;
  cmsPostId: string;
  people: string;
  /** null = the row carries no focal (empty columns). */
  focal: { x: number; y: number } | null;
}

export interface ParsedCsv {
  rows: FocalRow[];
  bad: { line: number; reason: string }[];
}

const REQUIRED_COLUMNS = ["articleId", "publication", "engineDraftId", "people", "focalX", "focalY", "width", "height"];

/** Minimal RFC4180-ish line splitter (quoted fields, doubled quotes). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function parseAxis(v: string): number | null | "bad" {
  if (v === "") return null;
  if (!/^\d{1,3}$/.test(v)) return "bad";
  const n = Number(v);
  return n >= HERO_FOCAL_MIN && n <= HERO_FOCAL_MAX ? n : "bad";
}

/**
 * Parse the whole CSV text. A missing required header throws (nothing can be trusted). Bad rows are
 * collected in `bad` and never applied: wrong column count, empty publication / both ids empty,
 * engineDraftId of the wrong shape or naming another publication, a half-empty focal pair, a
 * non-integer / out-of-range focal.
 */
export function parseFocalCsv(text: string): ParsedCsv {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const header = splitCsvLine(lines[0] ?? "");
  const missing = REQUIRED_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`CSV header is missing column(s): ${missing.join(", ")}`);
  const idx = (c: string) => header.indexOf(c);
  const rows: FocalRow[] = [];
  const bad: ParsedCsv["bad"] = [];
  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i]!;
    if (raw.trim() === "") continue;
    const line = i + 1;
    const cells = splitCsvLine(raw);
    if (cells.length !== header.length) { bad.push({ line, reason: "column_count" }); continue; }
    const get = (c: string) => (idx(c) >= 0 ? cells[idx(c)]! : "");
    const publication = get("publication").toLowerCase();
    const engineDraftId = get("engineDraftId");
    const cmsPostId = get("cmsPostId");
    if (!publication) { bad.push({ line, reason: "no_publication" }); continue; }
    if (!engineDraftId && !cmsPostId) { bad.push({ line, reason: "no_article_key" }); continue; }
    if (engineDraftId) {
      const s = engineSlugFromDraftId(engineDraftId);
      if (!s) { bad.push({ line, reason: "engine_draft_id_shape" }); continue; }
      if (s !== publication) { bad.push({ line, reason: "engine_draft_id_publication_mismatch" }); continue; }
    }
    if (cmsPostId && !/^\d+$/.test(cmsPostId)) { bad.push({ line, reason: "cms_post_id_shape" }); continue; }
    const x = parseAxis(get("focalX"));
    const y = parseAxis(get("focalY"));
    if (x === "bad" || y === "bad") { bad.push({ line, reason: "focal_value" }); continue; }
    if ((x === null) !== (y === null)) { bad.push({ line, reason: "focal_half_empty" }); continue; }
    let focal: FocalRow["focal"] = null;
    if (x !== null && y !== null) {
      const p = parseHeroFocal({ x, y });
      if (!p.ok || !p.value) { bad.push({ line, reason: "focal_value" }); continue; }
      focal = p.value;
    }
    rows.push({
      line,
      articleId: get("articleId"),
      publication,
      tenantSlug: engineToTenantSlug(publication),
      engineDraftId,
      cmsPostId,
      people: get("people"),
      focal,
    });
  }
  return { rows, bad };
}

export type Decision = "update" | "skip-already-set" | "skip-no-focal";

/** Never overwrite a hand-set focal: only an unset (50/50 or missing) media focal is written. */
export function decide(focal: FocalRow["focal"], mediaFocalX: unknown, mediaFocalY: unknown): Decision {
  if (!focal) return "skip-no-focal";
  const unset = isUnsetFocal(mediaFocalX, mediaFocalY) || (mediaFocalX == null && mediaFocalY == null);
  return unset ? "update" : "skip-already-set";
}

/* ── Runner (I/O injected) ───────────────────────────────────────────────── */

export type Outcome = "updated" | "would-update" | "skipped-already-set" | "skipped-no-focal" | "not-found" | "no-hero" | "skipped-tenant" | "error";

export interface RunDeps {
  /** CMS tenant slug → id, or null when the tenant does not exist. */
  tenantId(slug: string): Promise<number | string | null>;
  /** The article (main row) of this tenant; must apply the tenant filter itself. */
  findByDraftId(tenantId: number | string, engineDraftId: string): Promise<{ id: number | string; heroImage: unknown } | null>;
  findById(tenantId: number | string, id: string): Promise<{ id: number | string; heroImage: unknown } | null>;
  /** The media doc, or null when absent. */
  media(id: number | string): Promise<{ id: number | string; tenant: unknown; focalX: unknown; focalY: unknown } | null>;
  updateMediaFocal(id: number | string, cols: { focalX: number; focalY: number }): Promise<void>;
}

export interface RowResult {
  row: FocalRow;
  outcome: Outcome;
  articleCmsId?: string;
  mediaId?: string;
  before?: string;
  detail?: string;
}

export interface RunOptions {
  apply: boolean;
  tenants?: readonly string[];
  limit?: number;
}

const relId = (v: unknown): number | string | null => {
  const r = v !== null && typeof v === "object" ? (v as { id?: unknown }).id : v;
  return typeof r === "number" || typeof r === "string" ? r : null;
};

export async function runFocalRows(rows: FocalRow[], deps: RunDeps, opts: RunOptions): Promise<RowResult[]> {
  const out: RowResult[] = [];
  const tenantCache = new Map<string, number | string | null>();
  let considered = 0;
  for (const row of rows) {
    if (opts.tenants && opts.tenants.length && !opts.tenants.includes(row.tenantSlug)) { out.push({ row, outcome: "skipped-tenant" }); continue; }
    if (!row.focal) { out.push({ row, outcome: "skipped-no-focal" }); continue; }
    if (opts.limit !== undefined && considered >= opts.limit) break;
    considered++;
    try {
      if (!tenantCache.has(row.tenantSlug)) tenantCache.set(row.tenantSlug, await deps.tenantId(row.tenantSlug));
      const tid = tenantCache.get(row.tenantSlug);
      if (tid == null) { out.push({ row, outcome: "not-found", detail: "tenant" }); continue; }
      let article = row.engineDraftId ? await deps.findByDraftId(tid, row.engineDraftId) : null;
      if (!article && row.cmsPostId) article = await deps.findById(tid, row.cmsPostId);
      if (!article) { out.push({ row, outcome: "not-found", detail: "article" }); continue; }
      const heroId = relId(article.heroImage);
      if (heroId == null) { out.push({ row, outcome: "no-hero", articleCmsId: String(article.id) }); continue; }
      const media = await deps.media(heroId);
      if (!media) { out.push({ row, outcome: "no-hero", articleCmsId: String(article.id), detail: "media_missing" }); continue; }
      if (String(relId(media.tenant)) !== String(tid)) { out.push({ row, outcome: "error", articleCmsId: String(article.id), mediaId: String(heroId), detail: "media_tenant" }); continue; }
      const before = `${String(media.focalX)}/${String(media.focalY)}`;
      const d = decide(row.focal, media.focalX, media.focalY);
      if (d === "skip-already-set") { out.push({ row, outcome: "skipped-already-set", articleCmsId: String(article.id), mediaId: String(heroId), before }); continue; }
      const cols = focalToColumns(row.focal);
      if (opts.apply) {
        await deps.updateMediaFocal(heroId, cols);
        out.push({ row, outcome: "updated", articleCmsId: String(article.id), mediaId: String(heroId), before });
      } else {
        out.push({ row, outcome: "would-update", articleCmsId: String(article.id), mediaId: String(heroId), before });
      }
    } catch (err) {
      out.push({ row, outcome: "error", detail: err instanceof Error ? `${err.name}: ${err.message}` : String(err) });
    }
  }
  return out;
}

export function summarize(results: RowResult[]): Record<string, Record<Outcome, number>> {
  const blank = (): Record<Outcome, number> => ({ updated: 0, "would-update": 0, "skipped-already-set": 0, "skipped-no-focal": 0, "not-found": 0, "no-hero": 0, "skipped-tenant": 0, error: 0 });
  const s: Record<string, Record<Outcome, number>> = {};
  for (const r of results) (s[r.row.tenantSlug] ??= blank())[r.outcome]++;
  return s;
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function resultCsv(results: RowResult[]): string {
  const head = "line,articleId,publication,tenant,engineDraftId,cmsArticleId,mediaId,focalX,focalY,before,outcome,detail";
  const body = results.map((r) =>
    [String(r.row.line), r.row.articleId, r.row.publication, r.row.tenantSlug, r.row.engineDraftId, r.articleCmsId ?? "", r.mediaId ?? "",
      r.row.focal ? String(r.row.focal.x) : "", r.row.focal ? String(r.row.focal.y) : "", r.before ?? "", r.outcome, r.detail ?? ""].map(csvCell).join(","),
  );
  return [head, ...body].join("\n") + "\n";
}
