/** npm run test:engine-body-images — env switch for intake body images. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { bodyImagesAllowLocal, bodyImagesTenants, bodyImagesUrlHosts, isBodyImagesTenant } from "./engine-body-images-switch";

describe("engine-body-images-switch", () => {
  it("is OFF when unset, empty or whitespace", () => {
    assert.deepEqual(bodyImagesTenants({}), []);
    assert.deepEqual(bodyImagesTenants({ ENGINE_BODY_IMAGES_TENANTS: "" }), []);
    assert.deepEqual(bodyImagesTenants({ ENGINE_BODY_IMAGES_TENANTS: " , ,  " }), []);
    assert.equal(isBodyImagesTenant("wad", {}), false);
  });
  it("matches tenant slugs exactly (case-sensitive, no wildcard)", () => {
    const env = { ENGINE_BODY_IMAGES_TENANTS: " wad , gcv " };
    assert.equal(isBodyImagesTenant("wad", env), true);
    assert.equal(isBodyImagesTenant("gcv", env), true);
    assert.equal(isBodyImagesTenant("WAD", env), false);
    assert.equal(isBodyImagesTenant("wa", env), false);
    assert.equal(isBodyImagesTenant("wad", { ENGINE_BODY_IMAGES_TENANTS: "*" }), false);
  });
  it("lowercases exact host names; a wildcard entry is just a literal", () => {
    assert.deepEqual(bodyImagesUrlHosts({ ENGINE_BODY_IMAGES_URL_HOSTS: " ABC.Supabase.co ,*.supabase.co" }), ["abc.supabase.co", "*.supabase.co"]);
    assert.deepEqual(bodyImagesUrlHosts({}), []);
  });
  it("should ignore ENGINE_BODY_IMAGES_ALLOW_LOCAL when VERCEL_ENV is set or NODE_ENV is production", () => {
    assert.equal(bodyImagesAllowLocal({ ENGINE_BODY_IMAGES_ALLOW_LOCAL: "true" }), true);
    assert.equal(bodyImagesAllowLocal({ ENGINE_BODY_IMAGES_ALLOW_LOCAL: "1" }), false);
    assert.equal(bodyImagesAllowLocal({ ENGINE_BODY_IMAGES_ALLOW_LOCAL: "true", VERCEL_ENV: "preview" }), false);
    assert.equal(bodyImagesAllowLocal({ ENGINE_BODY_IMAGES_ALLOW_LOCAL: "true", NODE_ENV: "production" }), false);
    assert.equal(bodyImagesAllowLocal({}), false);
  });
});
