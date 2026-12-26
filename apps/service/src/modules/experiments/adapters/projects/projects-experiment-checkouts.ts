import { Injectable } from "@nestjs/common";
import { ExperimentWorktrees } from "../../../projects/index.js";
import type { Experiment } from "../../domain/experiment.js";
import type { ScoringPlace } from "../../domain/scoring.js";
import { ExperimentCheckouts } from "../../ports/experiment-checkouts.js";

@Injectable()
export class ProjectsExperimentCheckouts extends ExperimentCheckouts {
  constructor(private readonly worktrees: ExperimentWorktrees) {
    super();
  }

  openAtBase(experiment: Experiment): Promise<string> {
    return this.worktrees.openAtBase(experiment);
  }

  placeOf(experiment: Experiment): ScoringPlace {
    return { run: (command) => this.worktrees.run(experiment, command) };
  }

  remove(experiment: Experiment): Promise<void> {
    return this.worktrees.remove(experiment);
  }
}
