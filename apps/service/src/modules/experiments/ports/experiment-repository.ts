import type { ExperimentStart } from "../domain/experiment-start.js";
import type { TriesProgress } from "../domain/experiment-try.js";
import type { Experiment, ExperimentState } from "../domain/experiment.js";

/** An Experiment as kept; of its final check, only that it has one and whether it has run. */
export interface KeptExperiment {
  readonly experiment: Experiment;
  readonly hasFinalCheck: boolean;
  /** Whether it ran to its end once the tries had ended, however it went. */
  readonly finalCheckHasRun: boolean;
  /** Its last start; undefined while it was never started. */
  readonly start: ExperimentStart | undefined;
  readonly progress: TriesProgress;
}

export abstract class ExperimentRepository {
  /** Every Project's, the one changed last first. */
  abstract list(): Promise<readonly KeptExperiment[]>;
  abstract find(id: string): Promise<KeptExperiment | undefined>;
  /** With a copy of the final check of `finalCheckOf`'s Experiment, without what came of it. */
  abstract add(experiment: Experiment, finalCheckOf?: string): Promise<void>;
  /** Its set-up and state; its start stays. */
  abstract save(experiment: Experiment): Promise<void>;
  /** Moves it to the state with this as its start; undefined drops the start it had. */
  abstract saveStart(
    id: string,
    state: ExperimentState,
    start: ExperimentStart | undefined,
  ): Promise<void>;
  /** Writes only the fields given, as a Stop and the running tries write at the same time. */
  abstract saveProgress(
    id: string,
    changes: Partial<Omit<TriesProgress, "tokensSpent">> & { readonly state?: ExperimentState },
  ): Promise<void>;
  /** Adds to the tokens it spent. */
  abstract addTokens(id: string, tokens: number): Promise<void>;
  /** With its final check, its tries and their runs. */
  abstract remove(id: string): Promise<void>;
}
