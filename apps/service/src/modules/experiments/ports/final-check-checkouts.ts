import type { ScoringPlace } from "../domain/scoring.js";

/** One version of an Experiment's code, as its final check runs on it. */
export interface FinalCheckVersion {
  /** The run's own id, a uuid. */
  readonly id: string;
  readonly projectId: string;
  readonly experimentTitle: string;
  /** Null for none. */
  readonly dataFolder: string | null;
}

/** The checkouts final checks run in, one per run, out of every session's reach. */
export abstract class FinalCheckCheckouts {
  abstract open(version: FinalCheckVersion, commit: string): Promise<void>;
  /** Only the final check's own command is told where the data folder is. */
  abstract placeOf(version: FinalCheckVersion): ScoringPlace;
  /** With its run environment. */
  abstract remove(version: FinalCheckVersion): Promise<void>;
  /** As The Office starts: removes what a cut-off run left. */
  abstract sweep(): Promise<void>;
}
