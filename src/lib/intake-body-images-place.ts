/**
 * Pure placement of body images into a Lexical root (wad-multi-image P1, D-P1-6/D-P1-11).
 *
 * Only DIRECT children of the root are considered (the converter accepts `upload` nodes
 * only there). A "plain paragraph" is a `paragraph` node carrying some text. With M plain
 * paragraphs and N images, k = min(N, floor(M / 2)); image i (1..k) goes right AFTER plain
 * paragraph round(i * M / (k + 1)) (clamped to [1, M], bumped so indexes never repeat), so
 * no image precedes the first paragraph, two images are never adjacent and there is at most
 * one image per two paragraphs. The input is never mutated; node ids are deterministic so a
 * refresh with the same inputs writes an identical body.
 */

type Node = Record<string, unknown>;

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

/** How many images can be placed: k = min(N, floor(M / 2)). */
export function bodyImageSlots(lex: unknown, n: number): number {
  return Math.max(0, Math.min(n, Math.floor(countPlainParagraphs(lex) / 2)));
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
  const k = Math.min(mediaIds.length, Math.floor(m / 2));
  if (k === 0) return { body: lex, placed: 0 };
  const after = new Map<number, number>(); // plain-paragraph ordinal -> image index
  placementPositions(m, k).forEach((p, i) => after.set(p, i));

  const next: unknown[] = [];
  let ordinal = 0;
  let placed = 0;
  kids.forEach((node, idx) => {
    next.push(node);
    if (!isPlainParagraph(node)) return;
    ordinal++;
    const i = after.get(ordinal);
    if (i === undefined) return;
    const following = kids[idx + 1];
    // Never adjacent to an upload already in the body.
    if (isNode(following) && following.type === "upload") return;
    next.push(bodyImageUploadNode(nodeKeys?.[i] ?? i, mediaIds[i]!));
    placed++;
  });
  return placed ? { body: withRootChildren(lex, next), placed } : { body: lex, placed: 0 };
}
