import type { ScoringRun, ScoringRunEnd } from "../domain/experiment-start.js";
import type { TryRun } from "../domain/experiment-try.js";

/** Which scoring a run is of: a try's own, or the best's beside it. */
export interface RunOfTry {
  readonly number: number;
  readonly ofBest: boolean;
}

/** The command runs of the Experiments' scorings, each score kept. */
export abstract class ScoringRunRepository {
  /** The runs of each Experiment's start, in order. */
  abstract of(
    experimentIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly ScoringRun[]>>;
  /** A try's runs, with the best's beside it, in order. */
  abstract ofTry(experimentId: string, number: number): Promise<readonly TryRun[]>;
  /** Undefined for a run that isn't the Experiment's; empty while it goes on. */
  abstract output(experimentId: string, runId: string): Promise<string | undefined>;
  /** One of the start's, unless `of` says which try's. */
  abstract add(experimentId: string, run: ScoringRun, of?: RunOfTry): Promise<void>;
  abstract end(runId: string, end: ScoringRunEnd & { readonly output: string }): Promise<void>;
  /** Of every Experiment that ended before `before`; what the runs scored stays. */
  abstract removeOutputsOfEnded(before: Date): Promise<void>;
  abstract removeOfTry(experimentId: string, number: number): Promise<void>;
  abstract removeAll(experimentId: string): Promise<void>;
}
