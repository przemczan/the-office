import type { Experiment } from "../domain/experiment.js";

/** An Experiment as kept; of its final check, only that it has one. */
export interface KeptExperiment {
  readonly experiment: Experiment;
  readonly hasFinalCheck: boolean;
}

export abstract class ExperimentRepository {
  /** Every Project's, the one changed last first. */
  abstract list(): Promise<readonly KeptExperiment[]>;
  abstract find(id: string): Promise<KeptExperiment | undefined>;
  /** With a copy of the final check of `finalCheckOf`'s Experiment, when it has one. */
  abstract add(experiment: Experiment, finalCheckOf?: string): Promise<void>;
  abstract save(experiment: Experiment): Promise<void>;
  /** With its final check. */
  abstract remove(id: string): Promise<void>;
}
