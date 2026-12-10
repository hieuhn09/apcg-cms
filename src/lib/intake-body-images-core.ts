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
 * `bodyimg-<sha256>.<ext>` Media of the tenant (no fetch; only an EMPTY alt/credit is
 * filled, a non-empty value edited in /admin is kept), else validate the URL (https, no
 * userinfo, no explicit port other than 443, exact host list, no internal/private host),
 * fetch strictly (5 MB, jpeg/png/webp, sniff, 16 MP) and create the Media with
 * `{alt, credit, prefix: tenant slug}`. A returned filename that differs from the requested
 * one means Payload renamed it (`-N`): recorded as `renamed`, the id is still used.
 * Upload node ids are keyed on the INPUT index of the image (stable under partial failure).
 *
 * The whole step races BODY_IMAGES_HARD_DEADLINE_MS: past it the original body is returned
 * with every image dropped as `budget`; late completions only touch private state.
 */
import type { Payload } from "payload";
import { scopedFind, scopedUpdate } from "@/lib/scoped";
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
  type IntakeBodyImage,
} from "@/lib/intake-body-images";
import { bodyImageSlots, placeBodyImages } from "@/lib/intake-body-images-place";

type Id = number | string;
type Env = Record<string, string | undefined>;

export interface FoundBodyMedia {
  id: Id;
  alt?: string | null;
  credit?: string | null;
}

export interface BodyImagesDeps {
  /** Existing Media of the tenant whose filename is one of `names` (lowest id first). */
  find: (names: string[]) => Promise<FoundBodyMedia | null>;
  /** Fill an empty alt and/or credit of a reused Media (never overwrites a non-empty value). */
  update: (id: Id, data: { alt?: string; credit?: string }) => Promise<void>;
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
  | "error";

export interface BodyImagesSummary {
  received: number;
  slots: number;
  placed: number;
  created: number;
  reused: number;
  renamed: number;
  updated: number;
  dropped: Array<{ index: number; code: BodyImageCode; reason?: string }>;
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

async function runBodyImagesInner(a: RunBodyImagesArgs, hosts: string[], env: Env): Promise<BodyImagesResult> {
  const summary = emptySummary(a.images.length);
  try {
    const allowLocal = bodyImagesAllowLocal(env);
    const now = a.deps.now ?? Date.now;
    const k = bodyImageSlots(a.body, a.images.length);
    summary.slots = k;
    const outcomes: Array<Outcome | undefined> = new Array(a.images.length);
    if (k > 0) {
      const start = now();
      let nextIndex = 0;
      let running = 0;
      let successes = 0;
      await new Promise<void>((resolve) => {
        const pump = () => {
          while (nextIndex < a.images.length && running < BODY_IMAGES_CONCURRENCY && running + successes < k) {
            const remaining = BODY_IMAGES_BUDGET_MS - (now() - start);
            if (remaining <= 0) {
              for (; nextIndex < a.images.length; nextIndex++) outcomes[nextIndex] = { ok: false, code: "budget" };
              break;
            }
            const i = nextIndex++;
            running++;
            processOne(a.images[i]!, a.deps, hosts, allowLocal, Math.min(BODY_IMAGE_TIMEOUT_MS, remaining))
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
      if (o.created) summary.created++;
      else summary.reused++;
      if (o.renamed) summary.renamed++;
      if (o.updated) summary.updated++;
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
  // Human edits in /admin win: only an empty alt/credit is filled.
  const fill: { alt?: string; credit?: string } = {};
  if (!(found.alt ?? "").trim()) fill.alt = img.alt;
  if (!(found.credit ?? "").trim()) fill.credit = img.credit;
  if (fill.alt !== undefined || fill.credit !== undefined) {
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
      const d = r.docs[0] as { id: Id; alt?: string | null; credit?: string | null } | undefined;
      return d ? { id: d.id, alt: d.alt ?? null, credit: d.credit ?? null } : null;
    },
    update: async (id, data) => {
      // E19: inside intake; the article's own webhook refreshes the page. Without the flag every
      // reuse-fill would send a tenant-wide media text flush (media-text-revalidate).
      await scopedUpdate({ payload, collection: "media", tenantId, id, data, context: { disableRevalidate: true } });
    },
    upload: (img, o) =>
      uploadBodyImageMedia(
        payload,
        { tenantId, prefix: tenantSlug, url: img.url, alt: img.alt, credit: img.credit },
        { maxBytes: BODY_IMAGE_MAX_BYTES, allowedTypes: BODY_IMAGE_TYPES, timeoutMs: o.timeoutMs, sniff: true, allowLocal: o.allowLocal, filenameFor: o.filenameFor, maxPixels: () => BODY_IMAGE_MAX_PIXELS },
        fetchDeps,
      ),
  };
}

/**
 * Intake response field: counts + dropped reason codes only (no URLs, no free-text reason).
 * Only added to the response when the step ran (`summary` non-null).
 */
export interface BodyImagesResponse {
  placed: number;
  dropped: number;
  reasons: Partial<Record<BodyImageCode, number>>;
}

export function bodyImagesResponse(summary: BodyImagesSummary): BodyImagesResponse {
  const reasons: Partial<Record<BodyImageCode, number>> = {};
  for (const d of summary.dropped) reasons[d.code] = (reasons[d.code] ?? 0) + 1;
  return { placed: summary.placed, dropped: Math.max(0, summary.received - summary.placed), reasons };
}

/** Route entry point: never throws. */
export async function applyIntakeBodyImages(args: { payload: Payload; tenantId: Id; tenantSlug: string; body: unknown; images: IntakeBodyImage[] }): Promise<BodyImagesResult> {
  try {
    if (args.images.length > 0 && isBodyImagesTenant(args.tenantSlug) && bodyImagesUrlHosts().length === 0) {
      args.payload.logger.warn(`[body-images] tenant ${args.tenantSlug} is switched on but ENGINE_BODY_IMAGES_URL_HOSTS is empty: ${args.images.length} image(s) skipped (fail-closed)`);
    }
    return await runBodyImages({ tenantSlug: args.tenantSlug, body: args.body, images: args.images, deps: payloadBodyImagesDeps(args.payload, args.tenantId, args.tenantSlug) });
  } catch {
    return { body: args.body, summary: null };
  }
}
