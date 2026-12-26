import type { RefusedSite, RefusedSiteEntry, SiteRefusals } from "../domain/refused-site.js";
import type { RecordPlace } from "../domain/tool-create.js";

/** The sites open tools were refused, in the tools' records (spec §2.19, "The record"). */
export abstract class RefusedSitesRepository {
  /**
   * Counts the refusal on the site's last entry after `joinedSince`, or adds one: under
   * `OTHER_SITES` once the tool has `REFUSED_SITES_AN_HOUR` after it. Whether it is a new one.
   */
  abstract refuse(refused: RefusedSite, joinedSince: Date): Promise<boolean>;
  /** The tool's entries, newest first, from after `after`. */
  abstract newest(
    toolId: string,
    after: RecordPlace | undefined,
    limit: number,
  ): Promise<readonly RefusedSiteEntry[]>;
  /** The sites refused since, by open pages and background runs together, the most refused first. */
  abstract refusedSince(toolId: string, since: Date): Promise<readonly SiteRefusals[]>;
  abstract deleteBefore(time: Date): Promise<void>;
}
