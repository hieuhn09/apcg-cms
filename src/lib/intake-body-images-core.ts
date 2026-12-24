/**
 * Engine intake body images (wad-multi-image P1): orchestration of lookup / fetch / Media
 * create / placement. Every I/O goes through injectable `deps`, so the unit tests need no
 * DB or network. Nothing here ever throws: any failure drops that image (or, for an
 * unexpected error, all images) and the article is written exactly as without the field.
 *
 * Gate (all must hold, else NOTHING is called and `summary` is null ⇒ byte-identical):
 *   tenant slug in ENGINE_BODY_IMAGES_TENANTS, ≥1 valid image, ENGINE_BODY_IMAGES_URL_HOSTS
 *   non-empty (fail-closed here, because validateHeroFetchUrl lets any host through when
 *   its list is empty).
 *
 * Per image (array order, ≤ 3 in flight, k = every image received, max 7; since 07-12-26 none is trimmed: extra images go to the tail gallery, see intake-body-images-place.ts): reuse an existing
 * `bodyimg-<sha256>.<ext>` Media of the tenant (no fetch; only an EMPTY alt/credit/caption
 * is filled, a non-empty value edited in /admin is kept), else validate the URL (https, no
 * userinfo, no explicit port other than 443, exact host list, no internal/private host),
 * fetch strictly (5 MB, jpeg/png/webp, sniff, 16 MP) and create the Media with
 * `{alt, credit, prefix: tenant slug}` plus `caption` when the request sent one. A returned filename that differs from the requested
 * one means Payload renamed it (`-N`): recorded as `renamed`, the id is still used.
 * Upload node ids are keyed on the INPUT index of the image (stable under partial failure).
 *
 * The whole step races BODY_IMAGES_HARD_DEADLINE_MS: past it the original body is returned
 * with every image dropped as `budget`; late completions only touch private state.
 *
 * Marker mode (pr-inline-body-images P1, plan D3/D4; `buildIntakeBody`): when the Markdown
 * holds ≥ 1 valid `![](body-image:N)` line (`body-image-marker.ts`), `bodyImages` is not
 * empty, the tenant is switched on and the host list is not empty, each image named by a
 * marker (N = 1-based index into the RAW request array) is fetched/reused with the same core,
 * its line becomes `![](cms-media:<id>)` and the Markdown is converted by the hub's token
 * converter; a failed image removes its line, a marker whose item the parser dropped (or an
 * N outside the array) removes its line as `invalid_item`, an image no marker names is not
 * fetched (`trimmed`). After conversion every upload id in the tree must be the id of an
 * `ok` result of THIS request (created or reused). Every exit strips the markers first:
 * (a) deadline/budget ⇒ unresolved markers removed; (b) switch / host list closed ⇒ the old
 * rule below; (d) converter throw or id check failure ⇒ plain conversion + the old rule
 * with the ids already fetched (no refetch), `mode: "fallback"`. In marker mode the
 * `dropped[].index` is the RAW request index. Without a marker the old rule runs unchanged
 * (`mode: "auto"`). Logs carry counts and codes only, never a URL.
 */
import type { Payload } from "payload";
import { scopedFind, scopedUpdate } from "@/lib/scoped";
import { markdownToLexical } from "@/lib/markdown";
import { loadHubEditorConfig } from "@/lib/hub-article-markdown";
import { lexicalConverters } from "@/lib/hub-author-convert-core";
import { findMediaTokenLines, mediaTokenConverters, uploadIdsInTree } from "@/lib/hub-author-media-token";
import { scanIntakeMarkdown, type IntakeMarkdownScan } from "@/lib/body-image-marker";
import { validateHeroFetchUrl } from "@/lib/engine-hero-replace-pure";
import { uploadBodyImageMedia, type HeroUploadDeps, type HeroUploadResult } from "@/lib/engine-hero-upload";
import { bodyImagesAllowLocal, bodyImagesUrlHosts, isBodyImagesTenant } from "@/lib/engine-body-images-switch";
import {
  BODY_IMAGES_BUDGET_MS,
  BODY_IMAGES_CONCURRENCY,
  BODY_IMAGES_HARD_DEADLINE_MS,
  BODY_IMAGE_MAX_BYTES,
  BODY_IMAGE_MAX_PIXELS,
  BODY_IMAGE_TIMEOUT_MS,
  BODY_IMAGE_TYPES,
  bodyImageMediaName,
  bodyImageMediaNames,
  type IndexedIntakeBodyImage,
  type IntakeBodyImage,
} from "@/lib/intake-body-images";
import { bodyImageSlots, placeBodyImages } from "@/lib/intake-body-images-place";

type Id = number | string;
type Env = Record<string, string | undefined>;

export interface FoundBodyMedia {
  id: Id;
  alt?: string | null;
  credit?: string | null;
  caption?: string | null;
}

export interface BodyImagesDeps {
  /** Existing Media of the tenant whose filename is one of `names` (lowest id first). */
  find: (names: string[]) => Promise<FoundBodyMedia | null>;
  /** Fill an empty alt, credit and/or caption of a reused Media (never overwrites a non-empty value). */
  update: (id: Id, data: { alt?: string; credit?: string; caption?: string }) => Promise<void>;
  /** Strict fetch + Media create. */
  upload: (img: IntakeBodyImage, o: { timeoutMs: number; allowLocal: boolean; filenameFor: (ext: string) => string }) => Promise<HeroUploadResult>;
  now?: () => number;
}

export type BodyImageCode =
  | "invalid_url"
  | "invalid_hero_url"
  | "fetch_failed"
  | "hero_not_an_image"
  | "hero_too_large"
  | "upload_failed"
  | "budget"
  | "trimmed"
  | "invalid_item"
  | "error";

/** inline = placed at the markers; auto = the old placement rule (no marker); fallback = exit (d). */
export type BodyImagesMode = "inline" | "auto" | "fallback";

export interface BodyImagesSummary {
  received: number;
  slots: number;
  placed: number;
  created: number;
  reused: number;
  renamed: number;
  updated: number;
  dropped: Array<{ index: number; code: BodyImageCode; reason?: string }>;
  /** Set by `buildIntakeBody` (the intake route); absent on a bare `runBodyImages` result. */
  mode?: BodyImagesMode;
}

export interface BodyImagesResult {
  body: unknown;
  /** null ⇔ the step did not run (gate closed): caller adds nothing to the activity row. */
  summary: BodyImagesSummary | null;
}

export interface RunBodyImagesArgs {
  tenantSlug: string;
  body: unknown;
  images: IntakeBodyImage[];
  deps: BodyImagesDeps;
  env?: Env;
  /** Override of BODY_IMAGES_HARD_DEADLINE_MS (tests only). */
  deadlineMs?: number;
}

type Outcome = { ok: true; id: Id; created: boolean; renamed: boolean; updated: boolean } | { ok: false; code: BodyImageCode; reason?: string };

export async function runBodyImages(a: RunBodyImagesArgs): Promise<BodyImagesResult> {
  const env = a.env ?? process.env;
  const hosts = bodyImagesUrlHosts(env);
  if (!isBodyImagesTenant(a.tenantSlug, env) || a.images.length === 0 || hosts.length === 0) return { body: a.body, summary: null };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<BodyImagesResult>((resolve) => {
    timer = setTimeout(() => {
      const s = emptySummary(a.images.length);
      s.dropped = a.images.map((_, index) => ({ index, code: "budget" as const }));
      resolve({ body: a.body, summary: s });
    }, a.deadlineMs ?? BODY_IMAGES_HARD_DEADLINE_MS);
  });
  try {
    return await Promise.race([runBodyImagesInner(a, hosts, env), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

function emptySummary(received: number): BodyImagesSummary {
  return { received, slots: 0, placed: 0, created: 0, reused: 0, renamed: 0, updated: 0, dropped: [] };
}

/**
 * Fetch / reuse `list` in order (≤ 3 in flight, stop once k succeed, 12 s start budget) into
 * the caller-owned `outcomes` (same index; a hole = never started). Writing into the caller's
 * array lets a deadline read whatever finished in time.
 */
async function fetchInto(outcomes: Array<Outcome | undefined>, list: IntakeBodyImage[], deps: BodyImagesDeps, hosts: string[], allowLocal: boolean, k: number): Promise<void> {
  const now = deps.now ?? Date.now;
  const start = now();
  let nextIndex = 0;
  let running = 0;
  let successes = 0;
  await new Promise<void>((resolve) => {
    const pump = () => {
      while (nextIndex < list.length && running < BODY_IMAGES_CONCURRENCY && running + successes < k) {
        const remaining = BODY_IMAGES_BUDGET_MS - (now() - start);
        if (remaining <= 0) {
          for (; nextIndex < list.length; nextIndex++) outcomes[nextIndex] = { ok: false, code: "budget" };
          break;
        }
        const i = nextIndex++;
        running++;
        processOne(list[i]!, deps, hosts, allowLocal, Math.min(BODY_IMAGE_TIMEOUT_MS, remaining))
          .catch((err): Outcome => ({ ok: false, code: "error", reason: (err as Error)?.name ?? "error" }))
          .then((o) => {
            outcomes[i] = o;
            running--;
            if (o.ok) successes++;
            pump();
          });
      }
      if (running === 0) resolve();
    };
    pump();
  });
}

async function runBodyImagesInner(a: RunBodyImagesArgs, hosts: string[], env: Env): Promise<BodyImagesResult> {
  const summary = emptySummary(a.images.length);
  try {
    const allowLocal = bodyImagesAllowLocal(env);
    const k = bodyImageSlots(a.body, a.images.length);
    summary.slots = k;
    const outcomes: Array<Outcome | undefined> = new Array(a.images.length);
    if (k > 0) await fetchInto(outcomes, a.images, a.deps, hosts, allowLocal, k);
    const ids: Id[] = [];
    const keys: number[] = [];
    for (let index = 0; index < outcomes.length; index++) {
      const o = outcomes[index]; // holes = never started (body not a Lexical root): trimmed
      if (!o) {
        summary.dropped.push({ index, code: "trimmed" });
        continue;
      }
      if (!o.ok) {
        summary.dropped.push({ index, code: o.code, ...(o.reason ? { reason: o.reason } : {}) });
        continue;
      }
      ids.push(o.id);
      keys.push(index);
      countOk(summary, o);
    }
    if (ids.length === 0) return { body: a.body, summary };
    const placed = placeBodyImages(a.body, ids, keys);
    summary.placed = placed.placed;
    return { body: placed.body, summary };
  } catch (err) {
    summary.dropped = [{ index: -1, code: "error", reason: (err as Error)?.name ?? "error" }];
    return { body: a.body, summary };
  }
}

function countOk(summary: BodyImagesSummary, o: Extract<Outcome, { ok: true }>): void {
  if (o.created) summary.created++;
  else summary.reused++;
  if (o.renamed) summary.renamed++;
  if (o.updated) summary.updated++;
}

async function processOne(img: IntakeBodyImage, deps: BodyImagesDeps, hosts: string[], allowLocal: boolean, timeoutMs: number): Promise<Outcome> {
  const names = bodyImageMediaNames(img.url);
  const found = await deps.find(names);
  if (found) return reuse(found, img, deps);

  const check = validateHeroFetchUrl(img.url, { allowLocal, hosts });
  if (!check.ok) return { ok: false, code: "invalid_url", reason: check.reason };
  // Body images only: an explicit port other than 443 is refused (the hero check is not
  // changed). `new URL` already drops ":443" for https. Local probe (allowLocal) exempt.
  if (!allowLocal && check.url.port !== "" && check.url.port !== "443") return { ok: false, code: "invalid_url", reason: "port not allowed" };

  let requested = "";
  const res = await deps.upload(img, {
    timeoutMs,
    allowLocal,
    filenameFor: (ext) => (requested = bodyImageMediaName(img.url, ext)),
  });
  if (res.ok) return { ok: true, id: res.id, created: true, renamed: requested !== "" && res.filename !== requested, updated: false };
  if (res.code === "upload_failed") {
    // Race on the unique (tenant_id, filename): look the name up once more.
    const again = await deps.find(names);
    if (again) return reuse(again, img, deps);
  }
  return { ok: false, code: res.code, reason: res.reason };
}

async function reuse(found: FoundBodyMedia, img: IntakeBodyImage, deps: BodyImagesDeps): Promise<Outcome> {
  let updated = false;
  // Human edits in /admin win: only an empty alt/credit/caption is filled (a caption only when one was sent).
  const fill: { alt?: string; credit?: string; caption?: string } = {};
  if (!(found.alt ?? "").trim()) fill.alt = img.alt;
  if (!(found.credit ?? "").trim()) fill.credit = img.credit;
  if (img.caption !== undefined && !(found.caption ?? "").trim()) fill.caption = img.caption;
  if (fill.alt !== undefined || fill.credit !== undefined || fill.caption !== undefined) {
    try {
      await deps.update(found.id, fill);
      updated = true;
    } catch {
      // keep the old id; alt/credit stay as stored
    }
  }
  return { ok: true, id: found.id, created: false, renamed: false, updated };
}

/** Real deps over Payload (tenant-scoped). `fetchDeps` is for tests/probes only. */
export function payloadBodyImagesDeps(payload: Payload, tenantId: Id, tenantSlug: string, fetchDeps: HeroUploadDeps = {}): BodyImagesDeps {
  return {
    find: async (names) => {
      const r = await scopedFind({ payload, collection: "media", tenantId, where: { filename: { in: names } }, sort: "id", limit: 1, depth: 0 });
      const d = r.docs[0] as { id: Id; alt?: string | null; credit?: string | null; caption?: string | null } | undefined;
      return d ? { id: d.id, alt: d.alt ?? null, credit: d.credit ?? null, caption: d.caption ?? null } : null;
    },
    update: async (id, data) => {
      // No Media webhook here (E19): the intake's own article write right after posts `articles:all`.
      // Without the flag every reuse-fill would send a tenant-wide media flush (media-revalidate).
      await scopedUpdate({ payload, collection: "media", tenantId, id, data, context: { disableRevalidate: true } });
    },
    upload: (img, o) =>
      uploadBodyImageMedia(
        payload,
        { tenantId, prefix: tenantSlug, url: img.url, alt: img.alt, credit: img.credit, ...(img.caption !== undefined ? { caption: img.caption } : {}) },
        { maxBytes: BODY_IMAGE_MAX_BYTES, allowedTypes: BODY_IMAGE_TYPES, timeoutMs: o.timeoutMs, sniff: true, allowLocal: o.allowLocal, filenameFor: o.filenameFor, maxPixels: () => BODY_IMAGE_MAX_PIXELS },
        fetchDeps,
      ),
  };
}

/**
 * Intake response field: counts + dropped reason codes only (no URLs, no free-text reason).
 * Only added to the response when the step ran (`summary` non-null). `dropped` counts the
 * received (parsed) images that were not placed; `reasons` may also hold `invalid_item` for
 * a marker whose request item the parser dropped (that item is not in `received`).
 */
export interface BodyImagesResponse {
  placed: number;
  dropped: number;
  reasons: Partial<Record<BodyImageCode, number>>;
  mode?: BodyImagesMode;
}

export function bodyImagesResponse(summary: BodyImagesSummary): BodyImagesResponse {
  const reasons: Partial<Record<BodyImageCode, number>> = {};
  for (const d of summary.dropped) reasons[d.code] = (reasons[d.code] ?? 0) + 1;
  return { placed: summary.placed, dropped: Math.max(0, summary.received - summary.placed), reasons, ...(summary.mode ? { mode: summary.mode } : {}) };
}

// ── Request body: Markdown → Lexical + body images (create and refresh) ─────

export interface IntakeBodyConverters {
  /** Plain conversion (the old path, byte-identical): no marker, exit (b), fallback (d). */
  plain: (markdown: string) => Promise<unknown>;
  /** The marker path's synchronous token-aware converter; may reject (⇒ fallback). */
  inline: () => Promise<(markdown: string) => unknown>;
}

/**
 * The real converters: `markdownToLexical` for the plain path; for the marker path the
 * hub's `mediaTokenConverters(lexicalConverters(editorConfig))` (same wiring as
 * `hubBodyConverters`), with the editor config cached per server instance.
 */
export function intakeBodyConverters(payload: Payload): IntakeBodyConverters {
  return {
    plain: (markdown) => markdownToLexical(payload, markdown),
    inline: async () => mediaTokenConverters(lexicalConverters(await loadHubEditorConfig(payload.config))).toLexical,
  };
}

export interface IntakeBodyResult extends BodyImagesResult {
  /** The Markdown without markers, engine `cms-media:` lines or loose `body-image:` text (readMin reads this). */
  text: string;
}

export interface BuildIntakeBodyArgs {
  tenantSlug: string;
  markdown: string;
  images: IndexedIntakeBodyImage[];
  deps: BodyImagesDeps;
  converters: IntakeBodyConverters;
  env?: Env;
  /** Override of BODY_IMAGES_HARD_DEADLINE_MS (tests only). */
  deadlineMs?: number;
  warn?: (message: string) => void;
}

/**
 * Markdown → Lexical body plus body images. Throws only when the PLAIN conversion throws
 * (the route answers 500, as before); every image / marker problem is absorbed.
 */
export async function buildIntakeBody(a: BuildIntakeBodyArgs): Promise<IntakeBodyResult> {
  const env = a.env ?? process.env;
  const scan = scanIntakeMarkdown(a.markdown);
  const hosts = bodyImagesUrlHosts(env);
  if (scan.markers.length > 0 && a.images.length > 0 && hosts.length > 0 && isBodyImagesTenant(a.tenantSlug, env)) {
    return buildInline(a, scan, hosts, env);
  }
  // No marker, or exit (b): the markers are already out of `scan.text`; old rule unchanged.
  const lex = await a.converters.plain(scan.text);
  const r = await runBodyImages({ tenantSlug: a.tenantSlug, body: lex, images: a.images, deps: a.deps, env, deadlineMs: a.deadlineMs });
  return { body: r.body, summary: r.summary ? { ...r.summary, mode: "auto" } : null, text: scan.text };
}

/** Canonical decimal id (what `MEDIA_TOKEN_RE` accepts), or null. */
function tokenId(id: Id): string | null {
  const s = String(id);
  return /^[1-9][0-9]{0,15}$/.test(s) && Number.isSafeInteger(Number(s)) ? s : null;
}

async function buildInline(a: BuildIntakeBodyArgs, scan: IntakeMarkdownScan, hosts: string[], env: Env): Promise<IntakeBodyResult> {
  const summary: BodyImagesSummary = { ...emptySummary(a.images.length), mode: "inline" };
  const okFetched: Array<{ pos: number; id: Id }> = []; // parsed position ⇒ id, for the fallback
  let fail: string | null = null;
  let md = scan.text;
  try {
    // Marker key N ⇒ parsed position of raw index N-1.
    const posByRaw = new Map<number, number>();
    a.images.forEach((img, pos) => posByRaw.set(img.rawIndex, pos));
    const wanted: Array<{ pos: number; line: number }> = [];
    for (const m of scan.markers) {
      const n = /^[1-9][0-9]{0,8}$/.test(m.key) ? Number(m.key) : 0;
      const pos = n > 0 ? posByRaw.get(n - 1) : undefined;
      if (pos === undefined) summary.dropped.push({ index: n > 0 ? n - 1 : -1, code: "invalid_item" });
      else wanted.push({ pos, line: m.line });
    }
    const named = new Set(wanted.map((w) => w.pos));
    a.images.forEach((img, pos) => {
      if (!named.has(pos)) summary.dropped.push({ index: img.rawIndex, code: "trimmed" }); // no marker ⇒ not in the body
    });
    summary.slots = wanted.length;

    // Fetch / reuse in marker order, racing the hard deadline (exit (a)).
    const list = wanted.map((w) => a.images[w.pos]!);
    const outcomes: Array<Outcome | undefined> = new Array(list.length);
    let fetchError: string | null = null;
    if (list.length > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, a.deadlineMs ?? BODY_IMAGES_HARD_DEADLINE_MS);
      });
      try {
        const run = fetchInto(outcomes, list, a.deps, hosts, bodyImagesAllowLocal(env), list.length).catch((err: unknown) => {
          fetchError = (err as Error)?.name ?? "error";
        });
        await Promise.race([run, deadline]);
      } finally {
        clearTimeout(timer);
      }
    }
    const done = outcomes.slice(); // late completions after the deadline are ignored

    const replace = new Map<number, string>();
    const placedIds: string[] = [];
    const okIds = new Set<string>();
    wanted.forEach((w, i) => {
      const o = done[i];
      const index = list[i]!.rawIndex;
      if (!o) summary.dropped.push({ index, code: fetchError ? "error" : "budget", ...(fetchError ? { reason: fetchError } : {}) });
      else if (!o.ok) summary.dropped.push({ index, code: o.code, ...(o.reason ? { reason: o.reason } : {}) });
      else {
        countOk(summary, o);
        okIds.add(String(o.id));
        okFetched.push({ pos: w.pos, id: o.id });
        const t = tokenId(o.id);
        if (t === null) fail ??= "id";
        else {
          replace.set(w.line, `![](cms-media:${t})`);
          placedIds.push(t);
        }
      }
    });

    md = scan.render(replace);
    if (fail === null) {
      const tokens = findMediaTokenLines(md).map((t) => t.id);
      if (tokens.length !== placedIds.length || tokens.some((t, i) => t !== placedIds[i])) fail = "token";
    }
    if (fail === null) {
      let lex: unknown;
      try {
        lex = (await a.converters.inline())(md);
      } catch {
        fail = "convert";
      }
      if (fail === null && !uploadIdsInTree(lex).every((id) => okIds.has(id))) fail = "ids";
      if (fail === null) {
        summary.placed = placedIds.length;
        return { body: lex, summary, text: scan.text };
      }
    }
  } catch (err) {
    fail = (err as Error)?.name ?? "error";
  }

  // Exit (d): markers stripped, plain conversion, old rule with the ids already fetched.
  (a.warn ?? (() => {}))(`[body-images] tenant ${a.tenantSlug}: inline placement failed (${fail}); used the auto placement instead`);
  summary.mode = "fallback";
  const lex = await a.converters.plain(scan.text);
  if (okFetched.length === 0) return { body: lex, summary, text: scan.text };
  okFetched.sort((x, y) => x.pos - y.pos);
  try {
    const placed = placeBodyImages(lex, okFetched.map((f) => f.id), okFetched.map((f) => f.pos));
    summary.placed = placed.placed;
    return { body: placed.body, summary, text: scan.text };
  } catch (err) {
    summary.dropped.push({ index: -1, code: "error", reason: (err as Error)?.name ?? "error" });
    return { body: lex, summary, text: scan.text };
  }
}

/**
 * Route entry point (create and refresh). Throws only when the plain Markdown conversion
 * throws (500, as before the body-image step existed).
 */
export async function applyIntakeBody(args: {
  payload: Payload;
  tenantId: Id;
  tenantSlug: string;
  markdown: string;
  images: IndexedIntakeBodyImage[];
  converters?: IntakeBodyConverters;
}): Promise<IntakeBodyResult> {
  const { payload } = args;
  if (args.images.length > 0 && isBodyImagesTenant(args.tenantSlug) && bodyImagesUrlHosts().length === 0) {
    payload.logger.warn(`[body-images] tenant ${args.tenantSlug} is switched on but ENGINE_BODY_IMAGES_URL_HOSTS is empty: ${args.images.length} image(s) skipped (fail-closed)`);
  }
  return buildIntakeBody({
    tenantSlug: args.tenantSlug,
    markdown: args.markdown,
    images: args.images,
    deps: payloadBodyImagesDeps(payload, args.tenantId, args.tenantSlug),
    converters: args.converters ?? intakeBodyConverters(payload),
    warn: (m) => payload.logger.warn(m),
  });
}
