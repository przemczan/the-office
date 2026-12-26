import type { FinalCheck } from "../domain/final-check.js";

/** The final checks, kept apart from the Experiments; no failure of it names what is kept. */
export abstract class FinalCheckRepository {
  abstract find(experimentId: string): Promise<FinalCheck | undefined>;
  abstract save(experimentId: string, finalCheck: FinalCheck): Promise<void>;
  abstract remove(experimentId: string): Promise<void>;
  /** Every final check's data folder, as named. */
  abstract dataFolders(): Promise<readonly string[]>;
}
