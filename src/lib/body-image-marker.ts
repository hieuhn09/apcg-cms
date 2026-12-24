/**
 * Body-image markers in engine intake Markdown (pr-inline-body-images P1, plan D3/D4/§5.1).
 *
 * A marker is a whole line `![](body-image:<key>)` that stands alone: at the root, both
 * neighbouring lines strictly empty (or the start / end of the body), outside a ``` / ~~~
 * fence, lines split on "\n" only. For the intake the key is N, the 1-based index into the
 * request's RAW `bodyImages` array (the caller maps it; this module only reads the syntax).
 * The first line of a key wins; a later line with the same key is dropped.
 *
 * `scanIntakeMarkdown` also cleans what the engine may not send, on EVERY request (marker
 * mode or not; it only changes a body that holds `body-image:` or `cms-media:`):
 *   - every other `body-image:` text (marker-shaped line that is not valid, a duplicate,
 *     an inline image/link to the scheme, or the bare word) is removed;
 *   - every line matching `MEDIA_TOKEN_RE` (an existing-Media token, any alt) is removed,
 *     so only ids this request fetched or reused can become `cms-media:` tokens;
 *   - a line that held such text and is left blank is removed (it never turns into a
 *     paragraph break). Strictly empty lines are never removed.
 * Removing a line never changes the neighbours of a valid marker: those neighbours are
 * strictly empty lines, and empty lines are kept.
 *
 * Fence rule: the same CommonMark subset as `findMediaTokenLines`
 * (`hub-author-media-token.ts`, private `fenceOf` / `fenceStep`, copied below because they
 * are not exported). Fences are tracked on the CLEANED lines, i.e. on the lines of the
 * output, so a marker that is valid here is a standalone line outside a fence in
 * `render(...)` too. Pure: no I/O; every regex is anchored or bounded (linear time).
 */
import { MEDIA_TOKEN_RE } from "@/lib/hub-author-media-token";

/** THE marker regex (whole line, no `m` flag). Group 1 = the key. */
export const BODY_IMAGE_MARKER_RE = /^!\[\]\(body-image:([A-Za-z0-9_-]{1,64})\)$/;

const SCHEME = "body-image:";
/** Inline image / link syntax pointing at the scheme (bounded: linear on any input). */
const LOOSE_SYNTAX_RE = /!?\[[^\]\n]{0,200}\]\([ \t]*<?body-image:[^)\n]{0,200}\)/g;
/** The bare scheme plus the rest of the word. */
const LOOSE_TEXT_RE = /body-image:\S*/g;

const BLANK_RE = /^$/;
// ── copied from hub-author-media-token.ts (same fence rule as the cms-media scanner) ──
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const NON_DOT_RE = /[\r\u2028\u2029]/;

function fenceOf(l: string): { run: string; rest: string } | null {
  const m = FENCE_RE.exec(l);
  if (!m) return null;
  const rest = l.slice(m[0].length);
  return NON_DOT_RE.test(rest) ? null : { run: m[1]!, rest };
}

type Fence = { ch: string; len: number } | null;
function fenceStep(l: string, fence: Fence): Fence {
  const f = fenceOf(l);
  if (fence !== null) {
    if (f && f.run[0] === fence.ch && f.run.length >= fence.len && /^[ \t]*$/.test(f.rest)) return null;
    return fence;
  }
  if (f && !(f.run[0] === "`" && f.rest.includes("`"))) return { ch: f.run[0]!, len: f.run.length };
  return null;
}
// ── end of copy ──

/** One line with every `body-image:` text removed (inline image/link syntax first, then the bare scheme). */
export function stripLooseBodyImageText(line: string): string {
  if (!line.includes(SCHEME)) return line;
  return line.replace(LOOSE_SYNTAX_RE, "").replace(LOOSE_TEXT_RE, "");
}

export interface BodyImageMarker {
  /** 0-based line of the marker in the input. */
  line: number;
  key: string;
}

export interface IntakeMarkdownScan {
  /** The body with every marker line removed and every engine token / loose scheme text cleaned. */
  text: string;
  /** Valid markers, first occurrence of each key, in body order. */
  markers: BodyImageMarker[];
  /**
   * The cleaned body where the line of a valid marker becomes `replace.get(line)`
   * (no entry ⇒ the line is removed). `render(new Map())` === `text`.
   */
  render: (replace: ReadonlyMap<number, string>) => string;
}

export function scanIntakeMarkdown(md: string): IntakeMarkdownScan {
  if (!md.includes(SCHEME) && !md.includes("cms-media:")) return { text: md, markers: [], render: () => md };

  const lines = md.split("\n");
  const last = lines.length - 1;
  const out: Array<string | null> = new Array(lines.length); // null ⇒ removed
  const markers: BodyImageMarker[] = [];
  const markerLines = new Set<number>();
  const seen = new Set<string>();
  let fence: Fence = null;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    const m = BODY_IMAGE_MARKER_RE.exec(raw);
    if (m) {
      // A marker-shaped line is never a fence line, so it never changes the fence state.
      const standalone = fence === null && (i === 0 || BLANK_RE.test(lines[i - 1]!)) && (i === last || BLANK_RE.test(lines[i + 1]!));
      if (standalone && !seen.has(m[1]!)) {
        seen.add(m[1]!);
        markers.push({ line: i, key: m[1]! });
        markerLines.add(i);
      }
      out[i] = null;
      continue;
    }
    const cleaned = stripLooseBodyImageText(raw);
    if (MEDIA_TOKEN_RE.test(cleaned) || (cleaned !== raw && cleaned.trim() === "")) {
      out[i] = null;
      continue;
    }
    out[i] = cleaned;
    fence = fenceStep(cleaned, fence);
  }

  const render = (replace: ReadonlyMap<number, string>): string => {
    const kept: string[] = [];
    for (let i = 0; i < out.length; i++) {
      const l = out[i];
      if (typeof l === "string") kept.push(l);
      else if (markerLines.has(i) && replace.has(i)) kept.push(replace.get(i)!);
    }
    return kept.join("\n");
  };
  return { text: render(new Map()), markers, render };
}

/** The shared strip for every reader of engine Markdown that does not place images (readMin, translation). */
export function cleanIntakeMarkdown(md: string): string {
  return scanIntakeMarkdown(md).text;
}
