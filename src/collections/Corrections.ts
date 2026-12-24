import type { CollectionConfig } from "payload";
import { tenantManagedAccess } from "@/access/collections";
import { featureGatedAccess } from "@/access/features";
import { revalidateHooks } from "@/hooks/revalidate";

// Readers carry `corrections:all` on article / corrections / trust pages (brief-asia-web
// plan article-isr-long-ttl_09-12-26, owner decision D3a): a correction busts them.
const { afterChange, afterDelete } = revalidateHooks(["corrections:all"]);

/** Corrections — per-tenant, feature-gated (`corrections`). Public trust log. */
export const Corrections: CollectionConfig = {
  slug: "corrections",
  admin: { useAsTitle: "summary", defaultColumns: ["article", "summary", "correctionDate"], group: "Editorial" },
  access: featureGatedAccess("corrections", tenantManagedAccess),
  hooks: { afterChange: [afterChange], afterDelete: [afterDelete] },
  fields: [
    { name: "article", type: "relationship", relationTo: "articles", required: true },
    { name: "correctionDate", type: "date", defaultValue: () => new Date().toISOString() },
    { name: "summary", type: "text", required: true, localized: true },
    { name: "wasText", type: "textarea", localized: true },
    { name: "nowText", type: "textarea", localized: true },
    { name: "editor", type: "relationship", relationTo: "users" },
  ],
};
