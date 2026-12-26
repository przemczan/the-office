import { Injectable } from "@nestjs/common";
import { ProjectNotFound } from "../../projects/index.js";
import type { ExperimentProject } from "../domain/experiment-problems.js";
import { startingPlan, type ExperimentStart } from "../domain/experiment-start.js";
import type { Experiment } from "../domain/experiment.js";
import type { ScoringPlan } from "../domain/scoring.js";
import { namedByCommands, whyAllLocked, type WhatMayChange } from "../domain/what-may-change.js";
import { ExperimentProjects } from "../ports/experiment-projects.js";

/** Which files an Experiment's tries may change (spec 2.21, "What may change"). */
@Injectable()
export class ChangeableFiles {
  constructor(private readonly projects: ExperimentProjects) {}

  async of(experiment: Experiment, { plan, commit }: ExperimentStart): Promise<WhatMayChange> {
    const project = await this.project(experiment);
    const files = commit === null ? [] : await this.projects.filesAt(project.id, commit);
    return whatMayChange(experiment, project, plan, files);
  }

  /** Why every file of the base branch that may change is locked; undefined when one isn't. */
  async whyAllLocked(experiment: Experiment): Promise<string | undefined> {
    const project = await this.project(experiment);
    const files = await this.projects.baseBranchFiles(project.id);
    const plan = startingPlan(experiment, project);
    return whyAllLocked(whatMayChange(experiment, project, plan, files), files);
  }

  private async project({ projectId }: Experiment): Promise<ExperimentProject> {
    const project = await this.projects.find(projectId);
    if (!project) throw new ProjectNotFound(projectId);
    return project;
  }
}

function whatMayChange(
  experiment: Experiment,
  project: ExperimentProject,
  plan: ScoringPlan,
  files: readonly string[],
): WhatMayChange {
  const commands = [
    ...plan.commandsBefore,
    plan.scoreCommand,
    ...plan.checks.flatMap(({ command }) => command ?? []),
  ];
  const named = namedByCommands(
    commands.map(({ commandLine }) => commandLine),
    files,
  );
  return {
    files: experiment.filesThatMayChange,
    locked: [...experiment.lockedFiles, ...project.installInputs, ...named.files],
    namedFolders: named.folders,
  };
}
