/**
 * npm run test:engine-conflict-log — the one stored shape of EngineConflictLog
 * `engineValue` / `currentValue`, the best-effort writer, and the single-writer fence.
 * Fake Payload; no DB, no network. The real DB path is `npm run probe:engine-conflict-log`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Payload } from "payload";
import { json as payloadJsonValidate } from "payload/shared";
import { conflictLogValue, logEngineConflict } from "./engine-conflict-log";

/**
 * What Payload does with a `json` field value on create: its beforeChange step runs
 * `JSON.parse` on a STRING value and hands any parse error to the json validator as
 * `jsonError` (node_modules/payload/dist/fields/hooks/beforeChange/promise.js, the
 * `field.type === 'json'` branch); the validator itself is Payload's real one.
 */
function payloadAccepts(value: unknown): boolean {
  let jsonError: unknown;
  if (typeof value === "string") {
    try {
      JSON.parse(value);
    } catch (e) {
      jsonError = e;
    }
  }
  return payloadJsonValidate(value as never, { jsonError, required: false, req: { t: (k: string) => k } } as never) === true;
}

const lexical = (n: number) => ({ root: { type: "root", version: 1, children: Array.from({ length: n }, (_, i) => ({ type: "paragraph", version: 1, children: [{ type: "text", version: 1, text: `p${i}` }] })) } });

const SAMPLES: unknown[] = [
  "An article title",
  "[richtext]",
  "",
  "123",
  '"already quoted"',
  "Line one\nLine two",
  lexical(0),
  lexical(4),
  { root: { type: "root" } },
  0,
  7,
  -1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  null,
  undefined,
  true,
  ["a", "b"],
  { arbitrary: "object" },
  new Date("2026-12-10T00:00:00.000Z"),
];

describe("conflictLogValue — one shape", () => {
  it("should map text, numbers, rich text and empty values to their kinds", () => {
    assert.deepEqual(conflictLogValue("An article title"), { kind: "text", text: "An article title" });
    assert.deepEqual(conflictLogValue(""), { kind: "text", text: "" });
    assert.deepEqual(conflictLogValue(7), { kind: "number", number: 7 });
    assert.deepEqual(conflictLogValue(0), { kind: "number", number: 0 });
    assert.deepEqual(conflictLogValue(lexical(4)), { kind: "richtext", topLevelNodes: 4 });
    assert.deepEqual(conflictLogValue(lexical(0)), { kind: "richtext", topLevelNodes: 0 });
    assert.deepEqual(conflictLogValue(null), { kind: "empty" });
    assert.deepEqual(conflictLogValue(undefined), { kind: "empty" });
  });

  it("should keep a string that looks like JSON as text, never re-interpret it", () => {
    assert.deepEqual(conflictLogValue("123"), { kind: "text", text: "123" });
    assert.deepEqual(conflictLogValue('"already quoted"'), { kind: "text", text: '"already quoted"' });
  });

  it("should summarise rich text instead of copying the document", () => {
    const out = conflictLogValue(lexical(4));
    assert.equal(JSON.stringify(out).includes("p0"), false);
  });

  it("should type anything else without copying it", () => {
    assert.deepEqual(conflictLogValue(Number.NaN), { kind: "other", type: "number" });
    assert.deepEqual(conflictLogValue(Number.POSITIVE_INFINITY), { kind: "other", type: "number" });
    assert.deepEqual(conflictLogValue(true), { kind: "other", type: "boolean" });
    assert.deepEqual(conflictLogValue(["a", "b"]), { kind: "other", type: "array" });
    assert.deepEqual(conflictLogValue({ arbitrary: "object" }), { kind: "other", type: "object" });
    assert.deepEqual(conflictLogValue({ root: { type: "root" } }), { kind: "other", type: "object" });
    assert.deepEqual(conflictLogValue(new Date(0)), { kind: "other", type: "object" });
  });

  it("should always return a plain object that Payload's json field accepts and jsonb stores unchanged", () => {
    for (const sample of SAMPLES) {
      const out = conflictLogValue(sample);
      assert.equal(typeof out, "object", `sample ${String(sample)}`);
      assert.notEqual(out, null);
      assert.equal(Array.isArray(out), false);
      assert.equal(payloadAccepts(out), true, `Payload rejects ${JSON.stringify(out)}`);
      assert.deepEqual(JSON.parse(JSON.stringify(out)), out, `not JSON-stable: ${String(sample)}`);
    }
  });

  it("negative control: the values the route wrote before the fix are rejected by the same rule", () => {
    assert.equal(payloadAccepts("[richtext]"), false);
    assert.equal(payloadAccepts("An article title"), false);
    assert.equal(payloadAccepts(""), false, "an empty string is not JSON text either");
  });
});

interface CreateCall {
  collection: string;
  overrideAccess?: boolean;
  data: Record<string, unknown>;
}
function fakePayload(o: { throws?: boolean } = {}) {
  const calls: CreateCall[] = [];
  const errors: string[] = [];
  const payload = {
    create: async (args: CreateCall) => {
      calls.push(args);
      if (o.throws) throw new Error("The following field is invalid: Engine Value");
      return { id: 1 };
    },
    logger: { error: (m: string) => errors.push(m) },
  } as unknown as Payload;
  return { payload, calls, errors };
}

describe("logEngineConflict", () => {
  it("should write one row with both values in the stored shape", async () => {
    const { payload, calls, errors } = fakePayload();
    await logEngineConflict({ payload, tenantId: 3, articleId: 42, engineId: 9, field: "title", engineValue: "Engine title", currentValue: "Editor title", reason: "locked" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.collection, "engineConflictLog");
    assert.equal(calls[0]!.overrideAccess, true);
    assert.deepEqual(calls[0]!.data, {
      tenant: 3,
      article: 42,
      engine: 9,
      field: "title",
      engineValue: { kind: "text", text: "Engine title" },
      currentValue: { kind: "text", text: "Editor title" },
      reason: "locked",
    });
    assert.equal(errors.length, 0);
  });

  it("should shape a version mismatch as numbers and a locked body as rich text summaries", async () => {
    const { payload, calls } = fakePayload();
    await logEngineConflict({ payload, tenantId: 3, articleId: 42, engineId: 9, field: "version", engineValue: 5, currentValue: 7, reason: "version_mismatch" });
    await logEngineConflict({ payload, tenantId: 3, articleId: 42, engineId: 9, field: "body", engineValue: lexical(3), currentValue: lexical(2), reason: "locked" });
    assert.deepEqual([calls[0]!.data.engineValue, calls[0]!.data.currentValue], [{ kind: "number", number: 5 }, { kind: "number", number: 7 }]);
    assert.deepEqual([calls[1]!.data.engineValue, calls[1]!.data.currentValue], [{ kind: "richtext", topLevelNodes: 3 }, { kind: "richtext", topLevelNodes: 2 }]);
  });

  it("should never throw into the caller; the failure is logged once", async () => {
    const { payload, calls, errors } = fakePayload({ throws: true });
    await assert.doesNotReject(logEngineConflict({ payload, tenantId: 3, articleId: 42, engineId: 9, field: "dek", engineValue: "x", currentValue: undefined, reason: "locked" }));
    assert.equal(calls.length, 1);
    assert.equal(errors.length, 1);
    assert.match(errors[0]!, /locked on article 42 field dek: The following field is invalid: Engine Value/);
  });
});

describe("single writer fence", () => {
  it("should leave src/lib/engine-conflict-log.ts as the only file that writes collection engineConflictLog", () => {
    const root = process.cwd();
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) {
          if (name === "node_modules" || name === "migrations") continue;
          walk(full);
        } else if (/\.(ts|tsx|mjs|js)$/.test(name) && !name.endsWith(".test.ts")) {
          if (/collection:\s*["']engineConflictLog["']/.test(readFileSync(full, "utf8"))) hits.push(path.relative(root, full));
        }
      }
    };
    walk(path.join(root, "src"));
    walk(path.join(root, "scripts"));
    assert.deepEqual(hits, [path.join("src", "lib", "engine-conflict-log.ts")]);
  });
});
