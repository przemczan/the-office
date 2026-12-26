import type { ExperimentProblem } from "./experiment-problems.js";

/** A save or removal that breaks an Experiment's rules, with every reason. */
export class ExperimentRefused extends Error {
  constructor(
    readonly reasons: readonly string[],
    /** The reasons that are about a field of the set-up. */
    readonly problems: readonly ExperimentProblem[] = [],
  ) {
    super(reasons.join(" "));
    this.name = "ExperimentRefused";
  }
}

/** Throws ExperimentRefused with every one of the problems; nothing when there is none. */
export function refuseProblems(problems: readonly ExperimentProblem[]): void {
  if (problems.length === 0) return;
  throw new ExperimentRefused(
    problems.map(({ reason }) => reason),
    problems,
  );
}
