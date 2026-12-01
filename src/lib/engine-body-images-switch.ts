/**
 * Engine intake body images (wad-multi-image P1): the ONLY reader of the feature's env
 * switches. Every value is read on each call (no cache), so the owner turns it on or off
 * with a Vercel env change + Redeploy and nothing else. Mirrors engine-hero-replace-switch.ts.
 *
 *   ENGINE_BODY_IMAGES_TENANTS      CSV of CMS tenant slugs, exact (case-sensitive) match.
 *                                   Unset / empty = OFF: `bodyImages` is ignored, nothing runs.
 *   ENGINE_BODY_IMAGES_URL_HOSTS    CSV of EXACT hostnames (case-insensitive, no wildcard) the
 *                                   image URLs may point at. Empty = fail-closed: no image is
 *                                   looked up or fetched (enforced in intake-body-images-core).
 *   ENGINE_BODY_IMAGES_ALLOW_LOCAL  "true" relaxes http + loopback/private addresses for the
 *                                   LOCAL probe only; ignored whenever VERCEL_ENV is set or
 *                                   NODE_ENV is "production".
 */
type Env = Record<string, string | undefined>;

function csv(raw: string | undefined): string[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

export function bodyImagesTenants(env: Env = process.env): string[] {
  return csv(env.ENGINE_BODY_IMAGES_TENANTS);
}

export function isBodyImagesTenant(slug: string, env: Env = process.env): boolean {
  return bodyImagesTenants(env).includes(slug);
}

export function bodyImagesUrlHosts(env: Env = process.env): string[] {
  return csv(env.ENGINE_BODY_IMAGES_URL_HOSTS).map((h) => h.toLowerCase());
}

export function bodyImagesAllowLocal(env: Env = process.env): boolean {
  if (env.ENGINE_BODY_IMAGES_ALLOW_LOCAL !== "true") return false;
  if (typeof env.VERCEL_ENV === "string" && env.VERCEL_ENV !== "") return false;
  if (env.NODE_ENV === "production") return false;
  return true;
}
