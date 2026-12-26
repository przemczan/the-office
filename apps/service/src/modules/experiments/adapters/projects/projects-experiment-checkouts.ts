import { Injectable } from "@nestjs/common";
import { ExperimentWorktrees } from "../../../projects/index.js";
import type { Experiment } from "../../domain/experiment.js";
import type { ScoringPlace } from "../../domain/scoring.js";
import {
  ExperimentCheckouts,
  type FitOnBase,
  type VersionChanges,
  type VersionSinceStart,
} from "../../ports/experiment-checkouts.js";

@Injectable()
export class ProjectsExperimentCheckouts extends ExperimentCheckouts {
  constructor(private readonly worktrees: ExperimentWorktrees) {
    super();
  }

  openAtBase(experiment: Experiment): Promise<string> {
    return this.worktrees.openAtBase(experiment);
  }

  openAt(experiment: Experiment, commit: string): Promise<void> {
    return this.worktrees.openAt(experiment, commit);
  }

  isOpen(experiment: Experiment): Promise<boolean> {
    return this.worktrees.isOpen(experiment);
  }

  setTo(experiment: Experiment, commit: string): Promise<{ readonly installStands: boolean }> {
    return this.worktrees.setTo(experiment, commit);
  }

  recordVersion(
    experiment: Experiment,
    version: { readonly name: string; readonly parent: string; readonly message: string },
  ): Promise<string> {
    return this.worktrees.recordVersion(experiment, version);
  }

  changedPaths(experiment: Experiment, from: string, to: string): Promise<readonly string[]> {
    return this.worktrees.changedPaths(experiment, from, to);
  }

  changesBetween(experiment: Experiment, from: string, to: string): Promise<VersionChanges> {
    return this.worktrees.changesBetween(experiment, from, to);
  }

  fitOnBase(experiment: Experiment, version: VersionSinceStart): Promise<FitOnBase> {
    return this.worktrees.fitOnBase(experiment, version);
  }

  keepAsStartingChange(
    experiment: Experiment,
    version: VersionSinceStart,
    task: { readonly taskId: string; readonly message: string },
  ): Promise<void> {
    return this.worktrees.keepAsStartingChange(experiment, version, task);
  }

  dropStartingChange(experiment: Experiment, taskId: string): Promise<void> {
    return this.worktrees.dropStartingChange(experiment, taskId);
  }

  placeOf(experiment: Experiment): ScoringPlace {
    return {
      run: ({ commandLine, timeoutMs, signal }) =>
        this.worktrees.run(experiment, { commandLine, timeoutMs, signal }),
      installed: () => this.worktrees.rememberInstall(experiment),
    };
  }

  freeRunEnvironment(experiment: Experiment): Promise<void> {
    return this.worktrees.stopRunEnvironment(experiment);
  }

  remove(experiment: Experiment): Promise<void> {
    return this.worktrees.remove(experiment);
  }

  removeVersions(experiment: Experiment): Promise<void> {
    return this.worktrees.removeVersions(experiment);
  }
}
