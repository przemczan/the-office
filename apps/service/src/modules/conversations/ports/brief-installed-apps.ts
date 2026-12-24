import type { BriefInstalledApp } from "../domain/brief.js";
import type { BriefWork } from "./brief-work.js";

/** What gives the Brief its Installed apps part; Installed apps, through the composition root. */
export interface BriefInstalledAppSource {
  /**
   * The Installed apps whoever fills the Role may see: those of `work`'s Projects, or of every
   * Project with undefined `work`, for a Thread on no work.
   */
  forPerson(roleKey: string, work: BriefWork | undefined): Promise<readonly BriefInstalledApp[]>;
}
