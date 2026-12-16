import type { CollectionConfig } from "payload";
import { isSystemAdmin } from "@/access/helpers";

/**
 * ApcgFeatured — the "APCG partner" tick, one row per ticked article.
 *
 * A row here means: show this article on asiapresscentre.com/partners, in the
 * "Featured in our coverage" grid. Nothing else reads this collection.
 *
 * WHY A SEPARATE COLLECTION, NOT A CHECKBOX COLUMN ON `articles` (16-12-26):
 * the owner asked for a tick that changes nothing about how the article shows
 * on its own title. A column on `articles` cannot promise that:
 *   - `articles` is versioned with drafts. Any write either bumps `version`
 *     (articleBookkeeping), which re-queues translations and moves the hub's
 *     optimistic lock, or has to be a system write that base-merges from the
 *     LATEST version and can publish a pending draft by accident (see the
 *     draft guard in cron/unpin-expired).
 *   - Every article write fires the reader revalidate webhook.
 *   - The public list route is in exclusion-select mode, so a new column
 *     would flow to every reader site.
 * A row in this table touches none of that: no article version, no draft, no
 * revalidation, no reader payload. Deleting the article sets `article` to
 * null (FK ON DELETE SET NULL); the feed skips such rows.
 *
 * Writes: the hub route `POST /api/hub/articles/{id}/apcg-partner` (hubWrite
 * token, overrideAccess) and system admins in /admin. Reads: the same hub
 * route (GET) and `GET /api/apcg/featured` (APCG_FEATURED_TOKEN). Global, not
 * tenant-scoped by the plugin; `tenant` is a plain relationship set from the
 * article so admins can filter the list.
 */
export const ApcgFeatured: CollectionConfig = {
  slug: "apcgFeatured",
  labels: { singular: "APCG partner article", plural: "APCG partner articles" },
  admin: {
    useAsTitle: "partnerName",
    defaultColumns: ["article", "partnerName", "tenant", "updatedAt"],
    group: "APCG",
    description:
      "Articles ticked as APCG partner coverage. They appear on asiapresscentre.com/partners (Featured in our coverage). The tick does not change the article or how it shows on its own site.",
  },
  access: {
    read: ({ req }) => isSystemAdmin(req),
    create: ({ req }) => isSystemAdmin(req),
    update: ({ req }) => isSystemAdmin(req),
    delete: ({ req }) => isSystemAdmin(req),
  },
  fields: [
    {
      // Not `required`: the FK is ON DELETE SET NULL (Payload's default for a
      // relationship), so a deleted article leaves a row with no article rather
      // than blocking the delete. The routes always set it; the feed skips nulls.
      name: "article",
      type: "relationship",
      relationTo: "articles",
      unique: true,
      index: true,
      admin: { description: "The ticked article. One row per article." },
    },
    {
      name: "tenant",
      type: "relationship",
      relationTo: "tenants",
      index: true,
      admin: { readOnly: true, description: "Title of the article (copied from it when ticked)." },
    },
    {
      name: "partnerName",
      type: "text",
      admin: { description: "Optional. Company or organisation shown under the headline, e.g. Petrie PR Singapore." },
    },
    {
      name: "addedBy",
      type: "text",
      admin: { readOnly: true, description: "Who ticked it in the hub (email)." },
    },
  ],
};
