import type { FinalCheckRecord } from "../domain/final-check-run.js";
import type { FinalCheck } from "../domain/final-check.js";

/** The final checks, kept apart from the Experiments; no failure of it names what is kept. */
export abstract class FinalCheckRepository {
  abstract find(experimentId: string): Promise<FinalCheck | undefined>;
  /** What came of it stays. */
  abstract save(experimentId: string, finalCheck: FinalCheck): Promise<void>;
  /** With what came of it. */
  abstract remove(experimentId: string): Promise<void>;
  /** Every final check's data folder, as named. */
  abstract dataFolders(): Promise<readonly string[]>;
  /** What came of it so far; nothing when there is no final check. */
  abstract record(experimentId: string): Promise<FinalCheckRecord>;
  /** Writes only the parts given; nothing when there is no final check. */
  abstract saveRecord(experimentId: string, changes: Partial<FinalCheckRecord>): Promise<void>;
  /** The Experiments a user asked it for after they ended, the one asked first before the others. */
  abstract asked(): Promise<readonly string[]>;
  /**
   * Of every run that ended before `before`, of an Experiment that did too; what came of it stays.
   * One a user asked for and that isn't over is left alone.
   */
  abstract removeOutputsOfEnded(before: Date): Promise<void>;
  /** Drops every run that was cut off, with those beside it. */
  abstract dropUnfinished(): Promise<void>;
}
