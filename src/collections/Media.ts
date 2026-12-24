import type { CollectionConfig } from "payload";
import { tenantManagedAccess } from "@/access/collections";
import {
  prefixFromSelectedTenant,
  rememberSignedFilename,
  tenantKeyPrefix,
  verifyClientUpload,
} from "@/lib/upload-integrity";
import { mediaRevalidate } from "@/hooks/media-revalidate";

/**
 * Media — per-tenant uploads. The `tenant` field is added by the multi-tenant
 * plugin, so the admin only ever lists/edits media for the selected tenant and
 * the public API only serves a tenant its own media.
 *
 * Storage: one central R2 bucket (configured in payload.config via storage-s3).
 * Tenant isolation here is about WHO can manage media and WHICH tenant's media
 * the API lists — published image bytes are public by nature (served via CDN).
 * The migration copy-media script lays imported objects out under per-tenant key
 * prefixes; see docs/migration.
 *
 * alt + caption are localized (brief-asia's alt was not) so a tenant can ship
 * accessible, per-language image text.
 */
export const Media: CollectionConfig = {
  slug: "media",
  admin: { useAsTitle: "alt", group: "Editorial" },
  access: {
    ...tenantManagedAccess,
    /**
     * Image bytes are PUBLIC; write access stays tenant-scoped.
     *
     * This is structural, not a convenience. A reader's browser loads images
     * from `<img src>`, which cannot carry the tenant's Bearer read token — the
     * token only ever reaches the JSON API. With the tenant-scoped read here,
     * `/api/media/file/<name>?prefix=<tenant>` answered 403 to every anonymous
     * request, so the article JSON came back perfect and every image on the page
     * was broken. Verified against the live deploy before this change.
     *
     * Nothing is exposed that was not already public: these are the hero images
     * of published articles, served openly by each source site today. Upload,
     * update and delete remain restricted to the owning tenant's editors.
     */
    read: () => true,
  },
  hooks: {
    beforeChange: [rememberSignedFilename],
    // mediaRevalidate (14-12-26, was mediaFocalRevalidate): refresh the tenant's reader when a
    // rendered field (focal, caption, credit, alt) really changes; never throws (see the hook file).
    // It is also the hook review fix R3 of brief-asia-web plan article-isr-long-ttl_09-12-26 needs:
    // an alt/caption/credit edit sends {tags:["articles:all"]} with no slug (one webhook, not two).
    afterChange: [verifyClientUpload, mediaRevalidate],
  },
  upload: {
    mimeTypes: ["image/*"],
    imageSizes: [
      { name: "thumbnail", width: 400 },
      { name: "card", width: 800 },
      { name: "hero", width: 1600 },
    ],
  },
  fields: [
    { name: "alt", type: "text", required: true, localized: true, admin: { description: "Alt text — required (WCAG 2.1 AA)." } },
    { name: "caption", type: "text", localized: true },
    { name: "credit", type: "text", admin: { description: "Photographer / source credit." } },
    {
      // Declared here rather than left to storage-s3's field injection so the
      // column exists whether or not R2 env vars are present — the plugin is
      // env-gated in payload.config, and an env-dependent schema is how the
      // admin bundle drifts between environments.
      name: "prefix",
      type: "text",
      index: true,
      admin: { hidden: true, readOnly: true },
      defaultValue: prefixFromSelectedTenant,
      hooks: { beforeValidate: [tenantKeyPrefix] },
    },
  ],
};
