/**
 * logEngineConflict — single entry point for writing EngineConflictLog rows (the
 * per-field "engine write refused" audit). Every writer goes through here so the
 * stored values have ONE shape.
 *
 * Why (10-12-26): `engineValue` and `currentValue` are Payload `json` fields. Payload's
 * beforeChange step treats a STRING given to a json field as serialized JSON text and
 * runs `JSON.parse` on it (node_modules/payload/dist/fields/hooks/beforeChange/promise.js,
 * the `field.type === 'json'` branch); a plain string such as an article title or the old
 * `"[richtext]"` placeholder fails that parse, the json validator returns "invalid input"
 * and `payload.create` throws "The following field is invalid: Engine Value". The intake
 * refresh path wrote exactly such strings, so refreshing an engine article with ANY
 * locked field returned HTTP 500 and the refresh was lost. `conflictLogValue` below never
 * returns a string, so this class of failure cannot come back through this module.
 *
 * Like logActivity(), the write is best-effort: it never throws into the caller (an
 * audit row must not turn an accepted or refused engine write into a 500); a failure is
 * logged and swallowed.
 */

import type { Payload } from "payload";

/**
 * The one stored shape of `engineValue` and `currentValue`. Always a plain object, never a
 * bare string (see the header). Rich text is summarised, never copied: the article and its
 * versions already hold the full body, and Lexical documents can be large.
 */
export type ConflictLogValue =
  | { kind: "text"; text: string }
  | { kind: "number"; number: number }
  | { kind: "richtext"; topLevelNodes: number }
  | { kind: "empty" }
  | { kind: "other"; type: string };

/** Mirrors the `reason` select options of src/collections/EngineConflictLog.ts. */
export type EngineConflictReason = "locked" | "human_edited" | "version_mismatch";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Map any value an engine sent, or an article currently holds, to the stored shape. Pure, total. */
export function conflictLogValue(value: unknown): ConflictLogValue {
  if (value === undefined || value === null) return { kind: "empty" };
  if (typeof value === "string") return { kind: "text", text: value };
  if (typeof value === "number") return Number.isFinite(value) ? { kind: "number", number: value } : { kind: "other", type: "number" };
  if (isRecord(value) && isRecord(value.root) && Array.isArray(value.root.children)) {
    return { kind: "richtext", topLevelNodes: value.root.children.length };
  }
  return { kind: "other", type: Array.isArray(value) ? "array" : typeof value };
}

export interface EngineConflictInput {
  payload: Payload;
  tenantId: number | string;
  articleId: number | string;
  engineId: number | string;
  field: string;
  engineValue: unknown;
  currentValue: unknown;
  reason: EngineConflictReason;
}

export async function logEngineConflict(input: EngineConflictInput): Promise<void> {
  const { payload, tenantId, articleId, engineId, field, engineValue, currentValue, reason } = input;
  try {
    await payload.create({
      collection: "engineConflictLog",
      overrideAccess: true,
      data: {
        tenant: tenantId,
        article: articleId,
        engine: engineId,
        field,
        engineValue: conflictLogValue(engineValue),
        currentValue: conflictLogValue(currentValue),
        reason,
        // ids arrive as number|string from route handlers; Payload validates at runtime
      } as never,
    });
  } catch (err) {
    payload.logger.error(
      `[engine-conflict-log] failed to log ${reason} on article ${String(articleId)} field ${field}: ${(err as Error).message}`,
    );
  }
}
