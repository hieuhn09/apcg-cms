import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The "APCG partner" tick (16-12-26) as its own global collection (`apcgFeatured`).
 *
 * - NEW `apcg_featured`: one row per ticked article — `article_id` (unique,
 *   FK ON DELETE SET NULL), `tenant_id` (FK ON DELETE SET NULL), `partner_name`,
 *   `added_by`. See src/collections/ApcgFeatured.ts for why this is NOT a
 *   column on `articles`.
 * - `payload_locked_documents_rels` gains `apcg_featured_id`, as every added
 *   collection must (see the `video_media` precedent in 20260910).
 * - `articles` and `_articles_v` are NOT touched.
 *
 * ORDERING IS LOAD-BEARING: the table must exist before the FKs that reference
 * it, so FK + index statements live in a second `db.execute`. Do not merge the
 * two blocks. Idempotent throughout (IF NOT EXISTS /
 * `DO $$ ... EXCEPTION WHEN duplicate_object`).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE TABLE IF NOT EXISTS "apcg_featured" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"article_id" integer,
  	"tenant_id" integer,
  	"partner_name" varchar,
  	"added_by" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "apcg_featured_id" integer;`)

  // Split out on purpose — see the ORDERING note above.
  await db.execute(sql`
  DO $$ BEGIN
   ALTER TABLE "apcg_featured" ADD CONSTRAINT "apcg_featured_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN
   ALTER TABLE "apcg_featured" ADD CONSTRAINT "apcg_featured_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;

  DO $$ BEGIN
   ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_apcg_featured_fk" FOREIGN KEY ("apcg_featured_id") REFERENCES "public"."apcg_featured"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null; END $$;

  CREATE UNIQUE INDEX IF NOT EXISTS "apcg_featured_article_idx" ON "apcg_featured" USING btree ("article_id");
  CREATE INDEX IF NOT EXISTS "apcg_featured_tenant_idx" ON "apcg_featured" USING btree ("tenant_id");
  CREATE INDEX IF NOT EXISTS "apcg_featured_updated_at_idx" ON "apcg_featured" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "apcg_featured_created_at_idx" ON "apcg_featured" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_apcg_featured_id_idx" ON "payload_locked_documents_rels" USING btree ("apcg_featured_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP INDEX IF EXISTS "payload_locked_documents_rels_apcg_featured_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_apcg_featured_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN IF EXISTS "apcg_featured_id";

  DROP TABLE IF EXISTS "apcg_featured" CASCADE;`)
}
