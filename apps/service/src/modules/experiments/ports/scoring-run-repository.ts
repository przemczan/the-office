import type { ScoringRun, ScoringRunEnd } from "../domain/experiment-start.js";

/** The command runs of the Experiments' starts, each score kept. */
export abstract class ScoringRunRepository {
  /** The runs of each of the Experiments, in order. */
  abstract of(
    experimentIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly ScoringRun[]>>;
  /** Undefined for a run that isn't the Experiment's; empty while it goes on. */
  abstract output(experimentId: string, runId: string): Promise<string | undefined>;
  abstract add(experimentId: string, run: ScoringRun): Promise<void>;
  abstract end(runId: string, end: ScoringRunEnd & { readonly output: string }): Promise<void>;
  abstract removeAll(experimentId: string): Promise<void>;
}
