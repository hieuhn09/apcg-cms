/**
 * Backfill hero focal points from the content-engine CSV (plan package E2, content-engine
 * process/features/media-engine/active/hero-person-crop-p2-auto-focal_PLAN_27-11-26.md).
 *
 * OWNER-RUN. DRY-RUN by default: writes nothing without `--apply`.
 * For each CSV row WITH a focal: find the article of that tenant (engineDraftId, same lookup as
 * intake; fallback `cmsPostId` column if present), take its heroImage media, and
 *   - media focal is unset (50/50)          -> write focalX/focalY (`--apply`) / "would-update";
 *   - media focal already set (not 50/50)   -> SKIP, never overwrite a hand-set focal;
 *   - no hero / article not found           -> counted, nothing written.
 * Only `{focalX, focalY}` is written, through the Payload Local API (overrideAccess, fresh local
 * req, no file), values validated with parseHeroFocal / focalToColumns.
 *
 * Caches: the media focal revalidate hook fires only for tenants in HUB_FOCAL_TENANTS; for other
 * tenants reader caches pick the new focal up within ~60 s (ISR window).
 *
 * Database safety: local-db guard (`--confirm-host=<exact DB hostname>` for a non-local host;
 * `--apply` there also needs a TTY) + central-db name guard (non-local DB must be `/neondb`).
 * The database name is printed first.
 *
 *   npm run audit:apply-hero-focal -- --csv=./hero-focal.csv                               # dry run
 *   npm run audit:apply-hero-focal -- --csv=./hero-focal.csv --confirm-host=<host>          # dry run, prod
 *   npm run audit:apply-hero-focal -- --csv=./hero-focal.csv --confirm-host=<host> --apply [--tenants=wad,dtw] [--limit=20]
 *
 * Result CSV: `<input>.result-<timestamp>.csv` next to the input.
 */
import "../lib/env";
import fs from "node:fs";
import type { Payload } from "payload";
import { assertLocalOrConfirmed, LocalDbGuardError } from "../lib/local-db-guard";
import { assertCentralDbName, CentralDbNameError, databaseNameBanner } from "../lib/central-db-name-guard";
import { pFind } from "../lib/payload-loose";
import { parseFocalCsv, resultCsv, runFocalRows, summarize, type RunDeps } from "../lib/apply-hero-focal";

const TAG = "[apply-hero-focal]";
const USAGE =
  "Usage: npm run audit:apply-hero-focal -- --csv=<path> [--apply] [--tenants=<cms slugs csv>] [--limit=<n>] [--confirm-host=<exact DB hostname>]\n";

function usage(message?: string): never {
  if (message) console.error(`\n${message}\n`);
  console.error(USAGE);
  process.exit(message ? 1 : 0);
}

const argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h")) usage();
const val = (name: string): string | undefined => {
  const hits = argv.filter((a) => a.startsWith(`--${name}=`));
  if (hits.length > 1) usage(`Pass --${name} at most once.`);
  return hits[0]?.slice(name.length + 3);
};
const unknown = argv.filter((a) => a !== "--apply" && !/^--(csv|tenants|limit|confirm-host)=/.test(a));
if (unknown.length) usage(`Unknown argument(s): ${unknown.join(", ")}`);
const APPLY = argv.includes("--apply");
const CSV = val("csv");
if (!CSV) usage("--csv=<path> is required.");
const TENANTS = val("tenants")?.split(",").map((s) => s.trim()).filter(Boolean);
const limitRaw = val("limit");
const LIMIT = limitRaw === undefined ? undefined : Number(limitRaw);
if (LIMIT !== undefined && (!Number.isInteger(LIMIT) || LIMIT < 1)) usage("--limit must be a positive integer.");
const CONFIRM_HOST = val("confirm-host");

console.log(`${TAG} ${databaseNameBanner(process.env.DATABASE_URL)}`);
let target: ReturnType<typeof assertLocalOrConfirmed>;
try {
  target = assertLocalOrConfirmed(process.env.DATABASE_URL, CONFIRM_HOST, process.stdin.isTTY === true, APPLY);
  assertCentralDbName(process.env.DATABASE_URL, target);
} catch (err) {
  console.error(err instanceof LocalDbGuardError || err instanceof CentralDbNameError ? err.message : "database guard: refusing.");
  usage("Refusing to run.");
}
if (!target.local) process.env.PAYLOAD_DB_PUSH = "false";

type Doc = Record<string, unknown> & { id: number | string };

function depsFor(payload: Payload): RunDeps {
  const one = async (collection: string, where: Record<string, unknown>) =>
    ((await pFind(payload, collection, { where, limit: 1 })) as unknown as { docs: Doc[] }).docs[0] ?? null;
  return {
    tenantId: async (slug) => (await one("tenants", { slug: { equals: slug } }))?.id ?? null,
    findByDraftId: async (tid, d) => {
      const a = await one("articles", { and: [{ tenant: { equals: tid } }, { engineDraftId: { equals: d } }] });
      return a ? { id: a.id, heroImage: a.heroImage } : null;
    },
    findById: async (tid, id) => {
      const a = await one("articles", { and: [{ tenant: { equals: tid } }, { id: { equals: Number(id) } }] });
      return a ? { id: a.id, heroImage: a.heroImage } : null;
    },
    media: async (id) => {
      const m = (await payload.findByID({ collection: "media" as never, id, depth: 0, overrideAccess: true, disableErrors: true } as never)) as unknown as Doc | null;
      return m ? { id: m.id, tenant: m.tenant, focalX: m.focalX, focalY: m.focalY } : null;
    },
    updateMediaFocal: async (id, cols) => {
      const { focalLocalReq } = await import("@/lib/hub-hero-focal-core");
      const req = await focalLocalReq(payload);
      await payload.update({ collection: "media" as never, id, data: { focalX: cols.focalX, focalY: cols.focalY } as never, req, depth: 0, overrideAccess: true } as never);
    },
  };
}

async function main() {
  const parsed = parseFocalCsv(fs.readFileSync(CSV!, "utf8"));
  console.log(`${TAG} mode: ${APPLY ? "APPLY" : "DRY RUN (no writes)"}; rows ${parsed.rows.length}, bad rows ${parsed.bad.length}`);
  for (const b of parsed.bad.slice(0, 20)) console.log(`${TAG}   bad line ${b.line}: ${b.reason}`);

  const { getPayload } = await import("payload");
  const { default: payloadConfig } = await import("@payload-config");
  const payload = await getPayload({ config: payloadConfig });

  const results = await runFocalRows(parsed.rows, depsFor(payload), { apply: APPLY, tenants: TENANTS, limit: LIMIT });
  console.table(summarize(results));
  const out = `${CSV}.result-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`;
  fs.writeFileSync(out, resultCsv(results));
  console.log(`${TAG} result CSV: ${out}`);
  process.exit(results.some((r) => r.outcome === "error") ? 1 : 0);
}

main().catch((err) => {
  console.error(`${TAG} failed: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`);
  process.exit(1);
});
