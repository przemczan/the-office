import type { ActivityBackgroundRun } from "../domain/activity.js";

/** The Shelf tools' background runs, which the Tool shelf keeps; the composition root binds it. */
export abstract class ActivityBackgroundRuns {
  /** Those running now. */
  abstract running(): Promise<readonly ActivityBackgroundRun[]>;
}
