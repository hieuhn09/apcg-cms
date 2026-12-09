/**
 * Backfill `heroImage` from the FIRST image in the article body, for articles that have none.
 *
 * Why: older imported articles (seen on worldarchidesign.com, 08-12-26: ~56 cards in WAD
 * "Home Inspiration" alone, on its last listing pages) carry their photos only as `upload` nodes
 * in the body. The article page falls back to the first body image, but listing cards read
 * `heroImage` only and render an empty grey box. Pure helpers + rules:
 * `scripts/lib/backfill-hero-from-body.ts`.
 *
 * OWNER-RUN. DRY-RUN by default: writes nothing without `--apply`. `--tenants` is REQUIRED
 * (CMS tenant slugs, e.g. `wad`, `brief-asia`).
 *
 * Each write mirrors the engine hero swap (`src/lib/engine-hero-replace-core.ts`): one transaction
 * under the hub article lock + `SELECT … FOR NO KEY UPDATE`; re-read inside it; skip when the
 * article already got a hero, or when its latest draft diverged from the live row (`heroGateReason`);
 * update `heroImage` ONLY with context `{ systemWrite, heroSwap, skipTranslationEnqueue,
 * disableRevalidate }` (no version bump, no `lastEditedBy`, no translation re-queue); post-write
 * check (`heroPostWriteCheck`: version/_status/workflowStatus/publishedAt and every other field
 * unchanged, latest version in step) — any mismatch ROLLS BACK that article. After commit, one
 * revalidate webhook per article (best-effort), so listing caches pick the hero up.
 * The Media rows are not touched: no upload, no new file.
 *
 * Database safety: local-db guard (`--confirm-host=<exact DB hostname>` for a non-local host;
 * `--apply` there also needs a TTY) + central-db name guard (non-local DB must be `/neondb`).
 *
 *   npm run audit:backfill-hero-from-body -- --tenants=wad                                       # dry run, local
 *   npm run audit:backfill-hero-from-body -- --tenants=wad --confirm-host=<host>                 # dry run, prod
 *   npm run audit:backfill-hero-from-body -- --tenants=wad --confirm-host=<host> --apply [--limit=5]
 *
 * Options: `--status=published` (only that workflowStatus; default all), `--min-width=<px>`
 * (default 600; narrower first images are skipped as `media-too-small`), `--out=<path>`.
 * Result CSV: `scripts/audit/out/backfill-hero-from-body-<timestamp>.csv` unless `--out`.
 */
import "../lib/env";
import fs from "node:fs";
import path from "node:path";
import type { Payload, PayloadRequest } from "payload";
import { assertLocalOrConfirmed, LocalDbGuardError } from "../lib/local-db-guard";
import { assertCentralDbName, CentralDbNameError, databaseNameBanner } from "../lib/central-db-name-guard";
import { pFind } from "../lib/payload-loose";
import { MIN_HERO_WIDTH, mediaIdOf, resultCsv, runBackfill, summarize, type Candidate, type RunDeps, type WriteResult } from "../lib/backfill-hero-from-body";

const TAG = "[backfill-hero-from-body]";
const USAGE =
  "Usage: npm run audit:backfill-hero-from-body -- --tenants=<cms slugs csv> [--apply] [--limit=<n>] [--status=<workflowStatus csv>] [--min-width=<px>] [--out=<path>] [--confirm-host=<exact DB hostname>]\n";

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
const unknown = argv.filter((a) => a !== "--apply" && !/^--(tenants|limit|status|min-width|out|confirm-host)=/.test(a));
if (unknown.length) usage(`Unknown argument(s): ${unknown.join(", ")}`);
const APPLY = argv.includes("--apply");
const csvList = (v: string | undefined) => v?.split(",").map((s) => s.trim()).filter(Boolean);
const TENANTS = csvList(val("tenants"));
if (!TENANTS?.length) usage("--tenants=<cms slugs csv> is required.");
const STATUSES = csvList(val("status"));
const posInt = (name: string): number | undefined => {
  const raw = val(name);
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) usage(`--${name} must be a positive integer.`);
  return n;
};
const LIMIT = posInt("limit");
const MIN_WIDTH = posInt("min-width") ?? MIN_HERO_WIDTH;
const OUT = val("out") ?? path.resolve(process.cwd(), `scripts/audit/out/backfill-hero-from-body-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`);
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
const str = (v: unknown): string => (typeof v === "string" ? v : v && typeof v === "object" && typeof (v as Doc).en === "string" ? ((v as Doc).en as string) : "");

async function readLatest(payload: Payload, id: number | string, req?: PayloadRequest): Promise<Doc | null> {
  return (await payload.findByID({ collection: "articles", id, draft: true, depth: 0, locale: "en" as never, overrideAccess: true, disableErrors: true, ...(req ? { req } : {}) } as never)) as unknown as Doc | null;
}

async function depsFor(payload: Payload): Promise<RunDeps> {
  const { withHubArticleLock } = await import("@/lib/hub-article-lock");
  const { defaultLockRow, readMainAll } = await import("@/lib/hub-author-live-core");
  const { heroGateReason, heroPostWriteCheck } = await import("@/lib/engine-hero-replace-pure");
  const { scopedUpdate } = await import("@/lib/scoped");
  const { revalidateAfterCommit } = await import("@/hooks/revalidate");

  return {
    tenantId: async (slug) => {
      const r = (await pFind(payload, "tenants", { where: { slug: { equals: slug } }, limit: 1 })) as unknown as { docs: Doc[] };
      return r.docs[0]?.id ?? null;
    },
    candidates: async (tid) => {
      const all: Candidate[] = [];
      for (let page = 1; ; page++) {
        const r = (await pFind(payload, "articles", {
          where: { and: [{ tenant: { equals: tid } }, { heroImage: { exists: false } }] },
          limit: 200,
          page,
          locale: "en",
          sort: "id",
        })) as unknown as { docs: Doc[]; hasNextPage?: boolean };
        for (const d of r.docs) all.push({ id: d.id, slug: str(d.slug), title: str(d.title), workflowStatus: str(d.workflowStatus), body: d.body });
        if (!r.hasNextPage) break;
      }
      return all;
    },
    media: async (id) => {
      const m = (await payload.findByID({ collection: "media" as never, id, depth: 0, overrideAccess: true, disableErrors: true } as never)) as unknown as Doc | null;
      return m ? { id: m.id, tenant: m.tenant, mimeType: m.mimeType, width: m.width, height: m.height, filename: m.filename } : null;
    },
    write: async (tid, articleId, mediaId): Promise<WriteResult> => {
      let outcome: WriteResult = { status: "error", detail: "lock returned no outcome" };
      let slug = "";
      const res = await withHubArticleLock({ tenantId: tid as number, articleId: Number(articleId) }, async (lk) => {
        const fail = (o: WriteResult) => {
          outcome = o;
          return { ok: false as const, value: new Response(null, { status: 409 }) };
        };
        await defaultLockRow(payload, articleId, lk.req);
        const main = await readMainAll(payload, articleId, lk.req);
        const latest = await readLatest(payload, articleId, lk.req);
        if (!main || String(mediaIdOf(main.tenant)) !== String(tid)) return fail({ status: "error", detail: "article not found in tenant" });
        if (mediaIdOf(main.heroImage) != null) return fail({ status: "skip-hero-set", detail: "hero set since the scan" });
        const gate = heroGateReason(main, latest);
        if (gate) return fail({ status: "skip-draft-diverged", detail: gate });
        try {
          await scopedUpdate({
            payload,
            collection: "articles" as never,
            tenantId: tid,
            id: articleId,
            data: { heroImage: mediaId },
            locale: "en",
            req: lk.req,
            depth: 0,
            context: { systemWrite: true, heroSwap: true, skipTranslationEnqueue: true, disableRevalidate: true },
          } as never);
        } catch (e) {
          return fail({ status: "error", detail: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
        }
        const post = await readMainAll(payload, articleId, lk.req);
        const latestAfter = await readLatest(payload, articleId, lk.req);
        const check = heroPostWriteCheck({ pre: main, post, latestAfter });
        if (!check.ok) return fail({ status: "error", detail: `post-write check ${check.reason}: ${check.detail.join("|")} (rolled back)` });
        if (mediaIdOf(post?.heroImage) !== mediaId) return fail({ status: "error", detail: "post-write hero mismatch (rolled back)" });
        slug = str(post?.slug);
        outcome = { status: "updated" };
        return { ok: true as const, value: new Response(null, { status: 200 }) };
      });
      // `outcome` is assigned inside the callback; read it through a cast so TS does not keep the
      // initializer's narrowed type.
      const final = outcome as WriteResult;
      if (final.status === "updated" && res.status !== 200) return { status: "error", detail: `lock returned ${res.status}` };
      if (final.status === "error" && final.detail === "lock returned no outcome") return { status: "error", detail: `lock returned ${res.status} (busy?)` };
      if (final.status === "updated") await revalidateAfterCommit(payload, tid, { tags: ["articles:all"], slug });
      return final;
    },
  };
}

async function main() {
  console.log(`${TAG} mode: ${APPLY ? "APPLY" : "DRY RUN (no writes)"}; tenants ${TENANTS!.join(",")}; status ${STATUSES?.join(",") ?? "all"}; min width ${MIN_WIDTH}${LIMIT ? `; limit ${LIMIT}` : ""}`);
  const { getPayload } = await import("payload");
  const { default: payloadConfig } = await import("@payload-config");
  const payload = await getPayload({ config: payloadConfig });

  const results = await runBackfill(await depsFor(payload), { apply: APPLY, tenants: TENANTS!, limit: LIMIT, minWidth: MIN_WIDTH, statuses: STATUSES });
  console.table(summarize(results));
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, resultCsv(results));
  console.log(`${TAG} result CSV: ${OUT}`);
  process.exit(results.some((r) => r.outcome === "error") ? 1 : 0);
}

main().catch((err) => {
  console.error(`${TAG} failed: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}`);
  process.exit(1);
});
