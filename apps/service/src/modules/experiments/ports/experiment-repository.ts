import type { ExperimentStart } from "../domain/experiment-start.js";
import type { Experiment, ExperimentState } from "../domain/experiment.js";

/** An Experiment as kept; of its final check, only that it has one. */
export interface KeptExperiment {
  readonly experiment: Experiment;
  readonly hasFinalCheck: boolean;
  /** Its last start; undefined while it was never started. */
  readonly start: ExperimentStart | undefined;
}

export abstract class ExperimentRepository {
  /** Every Project's, the one changed last first. */
  abstract list(): Promise<readonly KeptExperiment[]>;
  abstract find(id: string): Promise<KeptExperiment | undefined>;
  /** With a copy of the final check of `finalCheckOf`'s Experiment, when it has one. */
  abstract add(experiment: Experiment, finalCheckOf?: string): Promise<void>;
  /** Its set-up and state; its start stays. */
  abstract save(experiment: Experiment): Promise<void>;
  /** Moves it to the state with this as its start; undefined drops the start it had. */
  abstract saveStart(
    id: string,
    state: ExperimentState,
    start: ExperimentStart | undefined,
  ): Promise<void>;
  /** With its final check. */
  abstract remove(id: string): Promise<void>;
}
