/**
 * Engine intake author rule, create path only (owner decision 15-12-26: a press
 * release has no author).
 *
 *   - A non-empty `byline` is always matched or created as the tenant author, on
 *     every pillar (unchanged).
 *   - An empty `byline` is allowed ONLY for a press release filed under the
 *     press-release exception (`isEnginePressReleaseException`: `pressRelease:
 *     true` AND `pillarSlug` exactly one of the tenant's SINGLE_HOME_PILLARS).
 *     The article is then created with NO author: no author record is looked up
 *     or created. The Articles `author` validate (`articleAuthorValidate`)
 *     already makes the author optional for a single-home primary pillar.
 *   - Every other empty byline keeps the 400 `missing byline (required author)`.
 *
 * Refresh (`refreshExisting`) never reads the byline and never writes `author`.
 * Pure; the intake calls it after the pillar is resolved, where the 400 has
 * always been.
 */
import { isEnginePressReleaseException } from "@/lib/constants";

export const MISSING_BYLINE_REASON = "missing byline (required author)";

export type EngineIntakeAuthorStep =
  | { kind: "resolve"; byline: string }
  | { kind: "none" }
  | { kind: "refuse"; reason: typeof MISSING_BYLINE_REASON };

/**
 * What the intake create path does about the author. `byline` is the request
 * byline already trimmed ("" when absent, blank or not a string).
 */
export function engineIntakeAuthorStep(
  tenantSlug: string | undefined | null,
  body: { pillarSlug?: unknown; pressRelease?: unknown },
  byline: string,
): EngineIntakeAuthorStep {
  if (byline) return { kind: "resolve", byline };
  if (isEnginePressReleaseException(tenantSlug, body)) return { kind: "none" };
  return { kind: "refuse", reason: MISSING_BYLINE_REASON };
}
