/**
 * Pure placement of body images into a Lexical root (wad-multi-image P1, D-P1-6/D-P1-11).
 *
 * Only DIRECT children of the root are considered (the converter accepts `upload` nodes
 * only there). A "plain paragraph" is a `paragraph` node carrying some text.
 *
 * Rule (owner, 07-12-26): EVERY image received (max 7, minus fetch/validation/budget drops)
 * is used. With M plain paragraphs and S successful images, I = min(S, inlineImageCount(M))
 * images go inline (M <= 2 -> 0, M 3-4 -> 1, M 5-6 -> 2, M >= 7 -> M - 1, i.e. long bodies
 * spread every image evenly, at most one per gap between paragraphs): inline image i
 * (1..I) goes right AFTER plain paragraph round(i * M / (I + 1)) (clamped, bumped so indexes
 * never repeat), never before the first paragraph and never next to an existing upload.
 * All other images (array order, including an inline one skipped because of an adjacent
 * upload) are appended consecutively after the last root child: a tail gallery.
 * The input is never mutated; node ids are deterministic (keyed by input index) so a refresh
 * with the same inputs writes an identical body.
 */

type Node = Record<string, unknown>;

/** Intake schema cap on bodyImages (kept here as a defensive guard). */
const BODY_IMAGES_MAX = 7;

const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);

function hasText(n: unknown): boolean {
  if (!isNode(n)) return false;
  if (n.type === "text" && typeof n.text === "string" && n.text.trim() !== "") return true;
  return Array.isArray(n.children) && n.children.some(hasText);
}

function rootChildren(lex: unknown): Node[] | null {
  if (!isNode(lex) || !isNode(lex.root) || !Array.isArray(lex.root.children)) return null;
  return lex.root.children as Node[];
}

function withRootChildren(lex: unknown, children: unknown[]): unknown {
  const l = lex as Node;
  return { ...l, root: { ...(l.root as Node), children } };
}

/** Fixed 24-hex node id per image index (local copy of the hub's private helper). */
export const bodyImageNodeId = (i: number): string => (0x1000000 + i).toString(16).padStart(24, "0");

export function bodyImageUploadNode(i: number, mediaId: number | string): Node {
  return { type: "upload", version: 3, format: "", id: bodyImageNodeId(i), fields: null, relationTo: "media", value: mediaId };
}

export function isPlainParagraph(n: unknown): boolean {
  return isNode(n) && n.type === "paragraph" && hasText(n);
}

/** Number of plain paragraphs (M) at the root; 0 for anything that is not a Lexical root. */
export function countPlainParagraphs(lex: unknown): number {
  return (rootChildren(lex) ?? []).filter(isPlainParagraph).length;
}

/** How many images to fetch: all N (max 7) when the body is a Lexical root, else 0. */
export function bodyImageSlots(lex: unknown, n: number): number {
  return rootChildren(lex) ? Math.max(0, Math.min(n, BODY_IMAGES_MAX)) : 0;
}

/** Inline image cap for M plain paragraphs: M <= 2 -> 0, 3-4 -> 1, 5-6 -> 2, M >= 7 -> M - 1. */
export function inlineImageCount(m: number): number {
  if (m <= 2) return 0;
  if (m <= 6) return Math.floor((m - 1) / 2);
  return m - 1;
}

/** 1-based plain-paragraph positions after which images 1..k go. */
export function placementPositions(m: number, k: number): number[] {
  const out: number[] = [];
  let prev = 0;
  for (let i = 1; i <= k; i++) {
    let p = Math.min(m, Math.max(1, Math.round((i * m) / (k + 1))));
    if (p <= prev) p = prev + 1;
    if (p > m) break;
    out.push(p);
    prev = p;
  }
  return out;
}

export interface PlaceResult {
  body: unknown;
  placed: number;
}

/**
 * Insert one upload node per media id (array order kept). Returns a new tree.
 * `nodeKeys[i]` (default `i`) keys the node id of `mediaIds[i]`: the caller passes the INPUT
 * index of each image so a partial failure does not shift the ids of the others.
 */
export function placeBodyImages(lex: unknown, mediaIds: ReadonlyArray<number | string>, nodeKeys?: ReadonlyArray<number>): PlaceResult {
  const kids = rootChildren(lex);
  if (!kids || mediaIds.length === 0) return { body: lex, placed: 0 };
  const m = kids.filter(isPlainParagraph).length;
  const inline = Math.min(mediaIds.length, inlineImageCount(m));
  const after = new Map<number, number>(); // plain-paragraph ordinal -> image index
  placementPositions(m, inline).forEach((p, i) => after.set(p, i));
  const node = (i: number) => bodyImageUploadNode(nodeKeys?.[i] ?? i, mediaIds[i]!);

  const next: unknown[] = [];
  const used = new Set<number>();
  let ordinal = 0;
  kids.forEach((n, idx) => {
    next.push(n);
    if (!isPlainParagraph(n)) return;
    ordinal++;
    const i = after.get(ordinal);
    if (i === undefined) return;
    const following = kids[idx + 1];
    // Never adjacent to an upload already in the body (that image goes to the tail instead).
    if (isNode(following) && following.type === "upload") return;
    next.push(node(i));
    used.add(i);
  });
  // Tail gallery: every image not placed inline, array order, after the last root child.
  for (let i = 0; i < mediaIds.length; i++) if (!used.has(i)) next.push(node(i));
  return { body: withRootChildren(lex, next), placed: mediaIds.length };
}
