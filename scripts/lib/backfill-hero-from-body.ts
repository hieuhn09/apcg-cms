/**
 * Hero-from-body backfill — PURE helpers + the injectable runner for
 * `scripts/audit/backfill-hero-from-body.ts`.
 * No Payload import here, so `tsx --test` runs it without a database.
 *
 * Problem (seen on worldarchidesign.com, 08-12-26): older imported articles have NO `heroImage`;
 * their photos live only as `upload` nodes in the Lexical body. The article page looks fine (the
 * reader falls back to the first body image), but listing cards read `heroImage` only and show a
 * grey placeholder. Fix the data once: set `heroImage` = the first body image.
 *
 * Rules per article (tenant-scoped, `heroImage` empty). The body images are tried in document order
 * (at most MAX_TRIES); the FIRST one that passes every check below is used. When none passes, the
 * outcome is the reason the first image failed:
 *   - no `upload` node pointing at `media` in the body      -> skip "no-body-image";
 *   - the media row is missing                              -> skip "media-missing";
 *   - the media belongs to another tenant                   -> skip "media-other-tenant";
 *   - the media is not an image / narrower than MIN_WIDTH    -> skip "media-not-image" / "media-too-small";
 *   - otherwise                                             -> "would-update" (dry run) / "updated" (--apply).
 * The write itself (transaction, row lock, gate and post-write check) is the caller's `write`
 * dependency; it reports "skip-hero-set" / "skip-draft-diverged" / "error" back through its result.
 */

export const MIN_HERO_WIDTH = 600;
/** Body images examined per article before giving up. */
export const MAX_TRIES = 5;

type Id = number | string;
export type LexNode = { type?: string; relationTo?: string; value?: unknown; children?: LexNode[]; [k: string]: unknown };

/** The Media id of an upload value at any depth (number, numeric string, or `{id}`). */
export function mediaIdOf(v: unknown): number | null {
  if (typeof v === "number" && Number.isSafeInteger(v)) return v;
  if (typeof v === "string" && /^\d+$/.test(v)) return Number(v);
  if (v && typeof v === "object") return mediaIdOf((v as { id?: unknown }).id);
  return null;
}

/** Every `upload` node pointing at `media`, in document order (depth-first), duplicates removed. */
export function bodyMediaIds(body: unknown): number[] {
  const root = (body as { root?: LexNode } | null | undefined)?.root;
  if (!root) return [];
  const out: number[] = [];
  const stack: LexNode[] = [root];
  while (stack.length) {
    const n = stack.shift()!;
    if (n.type === "upload" && (n.relationTo === undefined || n.relationTo === "media")) {
      const id = mediaIdOf(n.value);
      if (id != null && !out.includes(id)) out.push(id);
    }
    if (Array.isArray(n.children)) stack.unshift(...n.children);
  }
  return out;
}

/** First `upload` node (document order) whose relationTo is `media`; null when none. */
export function firstBodyMediaId(body: unknown): number | null {
  return bodyMediaIds(body)[0] ?? null;
}

export interface MediaInfo {
  id: Id;
  tenant: unknown;
  mimeType?: unknown;
  width?: unknown;
  height?: unknown;
  filename?: unknown;
}

export type Decision = "would-update" | "no-body-image" | "media-missing" | "media-other-tenant" | "media-not-image" | "media-too-small";

export function decide(tenantId: Id, mediaId: number | null, media: MediaInfo | null, minWidth = MIN_HERO_WIDTH): Decision {
  if (mediaId == null) return "no-body-image";
  if (!media) return "media-missing";
  if (String(mediaIdOf(media.tenant) ?? "") !== String(tenantId)) return "media-other-tenant";
  if (typeof media.mimeType === "string" && !media.mimeType.startsWith("image/")) return "media-not-image";
  if (typeof media.width === "number" && media.width < minWidth) return "media-too-small";
  return "would-update";
}

export interface Candidate {
  id: Id;
  slug: string;
  title: string;
  workflowStatus: string;
  body: unknown;
}

export type Outcome = Decision | "updated" | "skip-hero-set" | "skip-draft-diverged" | "error";

export interface Result {
  tenant: string;
  articleId: Id;
  slug: string;
  title: string;
  workflowStatus: string;
  mediaId: number | null;
  mediaFilename: string;
  mediaWidth: number | null;
  outcome: Outcome;
  detail: string;
}

export type WriteResult = { status: "updated" } | { status: "skip-hero-set" | "skip-draft-diverged" | "error"; detail: string };

export interface RunDeps {
  tenantId: (slug: string) => Promise<Id | null>;
  /** Articles of the tenant whose heroImage is empty (all pages). */
  candidates: (tenantId: Id) => Promise<Candidate[]>;
  media: (id: number) => Promise<MediaInfo | null>;
  /** Set heroImage on ONE article; only called with --apply. Must leave the row untouched on failure. */
  write: (tenantId: Id, articleId: Id, mediaId: number) => Promise<WriteResult>;
}

export interface RunOpts {
  apply: boolean;
  tenants: string[];
  limit?: number;
  minWidth?: number;
  /** Only `workflowStatus` values in this list (undefined = all). */
  statuses?: string[];
}

export async function runBackfill(deps: RunDeps, opts: RunOpts): Promise<Result[]> {
  const out: Result[] = [];
  let writes = 0;
  for (const slug of opts.tenants) {
    const tid = await deps.tenantId(slug);
    if (tid == null) throw new Error(`tenant not found: ${slug}`);
    const rows = await deps.candidates(tid);
    for (const a of rows) {
      if (opts.statuses && !opts.statuses.includes(a.workflowStatus)) continue;
      const ids = bodyMediaIds(a.body).slice(0, MAX_TRIES);
      let mediaId: number | null = ids[0] ?? null;
      let media: MediaInfo | null = null;
      let outcome: Outcome = "no-body-image";
      let detail = "";
      try {
        for (let i = 0; i < ids.length; i++) {
          const m = await deps.media(ids[i]!);
          const d = decide(tid, ids[i]!, m, opts.minWidth ?? MIN_HERO_WIDTH);
          if (i === 0) {
            outcome = d;
            media = m;
          }
          if (d === "would-update") {
            outcome = d;
            mediaId = ids[i]!;
            media = m;
            if (i > 0) detail = `body image #${i + 1} (earlier: too small / unusable)`;
            break;
          }
        }
        if (outcome === "would-update" && opts.apply) {
          if (opts.limit !== undefined && writes >= opts.limit) {
            detail = "limit reached";
          } else {
            writes++;
            const w = await deps.write(tid, a.id, mediaId!);
            outcome = w.status;
            if (w.status !== "updated") detail = w.detail;
          }
        }
      } catch (err) {
        outcome = "error";
        detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      }
      out.push({
        tenant: slug,
        articleId: a.id,
        slug: a.slug,
        title: a.title,
        workflowStatus: a.workflowStatus,
        mediaId,
        mediaFilename: typeof media?.filename === "string" ? media.filename : "",
        mediaWidth: typeof media?.width === "number" ? media.width : null,
        outcome,
        detail,
      });
    }
  }
  return out;
}

export function summarize(results: Result[]): Record<string, Record<string, number>> {
  const t: Record<string, Record<string, number>> = {};
  for (const r of results) {
    t[r.tenant] ??= {};
    t[r.tenant]![r.outcome] = (t[r.tenant]![r.outcome] ?? 0) + 1;
  }
  return t;
}

const cell = (v: unknown): string => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function resultCsv(results: Result[]): string {
  const head = ["tenant", "articleId", "slug", "title", "workflowStatus", "mediaId", "mediaFilename", "mediaWidth", "outcome", "detail"];
  const lines = results.map((r) => [r.tenant, r.articleId, r.slug, r.title, r.workflowStatus, r.mediaId, r.mediaFilename, r.mediaWidth, r.outcome, r.detail].map(cell).join(","));
  return [head.join(","), ...lines].join("\n") + "\n";
}
