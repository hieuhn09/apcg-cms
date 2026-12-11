/**
 * Pure parsing for the optional engine intake field `bodyImages` (wad-multi-image P1).
 * Malformed items are dropped one by one (never a 400); duplicate URLs keep the first;
 * at most BODY_IMAGES_MAX items are kept.
 */
import { createHash } from "node:crypto";

export const BODY_IMAGES_MAX = 7;
export const BODY_IMAGE_URL_MAX = 2048;
export const BODY_IMAGE_CREDIT_MAX = 300;
export const BODY_IMAGE_ALT_MAX = 200;
/** Byte cap per body image (the engine stores ≤ 1600 px JPEG, ≈ 0.3-0.6 MB). */
export const BODY_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const BODY_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** Total wall-clock budget for all body images, and the per-image ceiling. */
export const BODY_IMAGES_BUDGET_MS = 12_000;
export const BODY_IMAGE_TIMEOUT_MS = 6_000;
export const BODY_IMAGES_CONCURRENCY = 3;
/**
 * Hard wall-clock ceiling for the WHOLE body-image step (lookup, fetch, R2 + sharp Media
 * create, reuse update). The 12 s budget above only gates the START of an image; this one
 * bounds every await, so a hung dep cannot push the intake request to its 60 s maxDuration.
 * When it fires the article is written without body images (every image `budget`).
 */
export const BODY_IMAGES_HARD_DEADLINE_MS = 20_000;
/** Pixel cap per body image, any type (the hero keeps its 50 MP JPEG/PNG cap). */
export const BODY_IMAGE_MAX_PIXELS = 16_000_000;

export interface IntakeBodyImage {
  url: string;
  credit: string;
  alt: string;
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t !== "" && t.length <= max ? t : null;
}

/** A kept item plus its index in the request's RAW `bodyImages` array (a marker `body-image:N` names rawIndex N-1). */
export interface IndexedIntakeBodyImage extends IntakeBodyImage {
  rawIndex: number;
}

export function parseIntakeBodyImages(value: unknown): IntakeBodyImage[] {
  return parseIntakeBodyImagesIndexed(value).map(({ url, credit, alt }) => ({ url, credit, alt }));
}

/** Same rules as `parseIntakeBodyImages`; each kept item also carries its raw index. */
export function parseIntakeBodyImagesIndexed(value: unknown): IndexedIntakeBodyImage[] {
  if (!Array.isArray(value)) return [];
  const out: IndexedIntakeBodyImage[] = [];
  const seen = new Set<string>();
  for (let rawIndex = 0; rawIndex < value.length; rawIndex++) {
    const item: unknown = value[rawIndex];
    if (out.length >= BODY_IMAGES_MAX) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const url = str(o.url, BODY_IMAGE_URL_MAX);
    const credit = str(o.credit, BODY_IMAGE_CREDIT_MAX);
    const alt = str(o.alt, BODY_IMAGE_ALT_MAX);
    if (!url || !credit || !alt) continue;
    let proto: string;
    try {
      proto = new URL(url).protocol;
    } catch {
      continue;
    }
    if (proto !== "https:" && proto !== "http:") continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({ url, credit, alt, rawIndex });
  }
  return out;
}

/** 32 hex chars of sha256 over the trimmed URL. */
export function bodyImageHash(url: string): string {
  return createHash("sha256").update(url.trim()).digest("hex").slice(0, 32);
}

/** Deterministic Media filename for one URL + sniffed extension (`jpeg`, never `jpg`). */
export function bodyImageMediaName(url: string, ext: string): string {
  return `bodyimg-${bodyImageHash(url)}.${ext}`;
}

/** The three candidate names (one per allowed type) used for the reuse lookup. */
export function bodyImageMediaNames(url: string): string[] {
  return BODY_IMAGE_TYPES.map((t) => bodyImageMediaName(url, t.split("/")[1]!));
}
