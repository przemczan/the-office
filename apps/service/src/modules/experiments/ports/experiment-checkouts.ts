import type { Experiment } from "../domain/experiment.js";
import type { ScoringPlace } from "../domain/scoring.js";

/** Each Experiment's own worktree, with its run environment (spec 5.5). */
export abstract class ExperimentCheckouts {
  /** Makes it anew at the freshly fetched base branch; answers the commit. */
  abstract openAtBase(experiment: Experiment): Promise<string>;
  /** Where its commands run. */
  abstract placeOf(experiment: Experiment): ScoringPlace;
  /** Removes it with its run environment; nothing when there is neither. */
  abstract remove(experiment: Experiment): Promise<void>;
}
