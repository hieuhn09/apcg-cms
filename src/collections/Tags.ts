import type { CollectionConfig } from "payload";
import { tenantManagedAccess } from "@/access/collections";
import { uniqueWithinTenant } from "@/hooks/unique-within-tenant";
import { revalidateTaxonomyHooks } from "@/hooks/revalidate";

// Review fix R3 (10-12-26): update/delete only (never create: engine intake find-or-creates per article).
const taxonomyRevalidate = revalidateTaxonomyHooks(["tags:all"]);

/**
 * Tags — per-tenant free taxonomy. Find-or-create by slug during engine intake,
 * scoped to the tenant. Slug unique within tenant.
 */
export const Tags: CollectionConfig = {
  slug: "tags",
  admin: { useAsTitle: "slug", defaultColumns: ["slug"], group: "Editorial" },
  access: tenantManagedAccess,
  hooks: {
    afterChange: [taxonomyRevalidate.afterChange],
    afterDelete: [taxonomyRevalidate.afterDelete],
  },
  fields: [
    {
      name: "slug",
      type: "text",
      required: true,
      index: true,
      hooks: { beforeValidate: [uniqueWithinTenant("slug")] },
    },
    { name: "title", type: "text", required: true, localized: true },
  ],
};
