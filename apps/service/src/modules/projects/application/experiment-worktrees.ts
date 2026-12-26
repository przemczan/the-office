import { access } from "node:fs/promises";
import { join } from "node:path";
import { Injectable } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import type { CommandOutcome } from "../domain/command-run.js";
import { OutputMask } from "../domain/output-mask.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import type { Project } from "../domain/project.js";
import { Git } from "../ports/git.js";
import { ProjectRepository } from "../ports/project-repository.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { runEnvironmentInstallOf, TaskRunEnvironments } from "./task-run-environments.js";
import { Worktrees } from "./worktrees.js";

/** An Experiment, as its worktree and its commands need it. */
export interface ExperimentInProject {
  /** Its id, a uuid, which names its folder and its run environment. */
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
}

export interface ExperimentCommand {
  readonly commandLine: string;
  /** Counted from when the command starts, never from a wait for a run environment before it. */
  readonly timeoutMs: number;
  /** Stops the command, with everything it started, or its wait, with nothing run. */
  readonly signal?: AbortSignal;
}

export interface ExperimentCommandEnd {
  readonly outcome: CommandOutcome;
  /** Undefined when it never exited by itself. */
  readonly exitCode: number | undefined;
  /** Standard output and error together, the Project's Secret variables masked; a long one's end. */
  readonly output: string;
}

/** An Experiment's id, which names its folder. */
const EXPERIMENT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Each Experiment's own worktree (spec §5.5, "An Experiment's worktree and refs"),
 * `<office-data>/worktrees/experiments/<experiment id>/` at no branch, and its commands, run where a
 * Task's checks run: in a run environment of its own while the Project's is On, else on the host.
 */
@Injectable()
export class ExperimentWorktrees {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly worktrees: Worktrees,
    private readonly git: Git,
    private readonly commands: ProjectCommandRunner,
    private readonly runEnvironments: TaskRunEnvironments,
    private readonly officeData: OfficeDataDirectory,
  ) {}

  /** Makes it anew at the tip of the base branch, fetched first, and answers that commit. */
  async openAtBase(experiment: ExperimentInProject): Promise<string> {
    return this.worktrees.addFreshAt(await this.projectOf(experiment), this.pathOf(experiment.id));
  }

  /** Runs the command in it with the Project's environment. */
  async run(
    experiment: ExperimentInProject,
    { commandLine, timeoutMs, signal }: ExperimentCommand,
  ): Promise<ExperimentCommandEnd> {
    const project = await this.projectOf(experiment);
    const folder = this.pathOf(experiment.id);
    const { environment } = project;
    const mask = OutputMask.of(environment);
    const { outcome, exitCode, output } =
      project.runEnvironment === "on"
        ? await this.runEnvironments.run(
            {
              taskId: experiment.id,
              experimentTitle: experiment.title,
              projectId: project.id,
              worktree: folder,
              ...(await this.git.worktreeGitOf(folder)),
              stageRunsFolder: undefined,
              ...runEnvironmentInstallOf(project),
            },
            { commandLine, environment, mask, timeoutMs, signal },
          )
        : await this.commands.finish({ commandLine, folder, environment, timeoutMs, signal });
    return { outcome, exitCode, output: mask.mask(output) };
  }

  /** Removes it with its run environment; nothing when neither is there. */
  async remove(experiment: ExperimentInProject): Promise<void> {
    try {
      await this.runEnvironments.remove(experiment.id);
    } finally {
      // The worktree goes even when the container runtime fails, as nothing sweeps it later.
      await this.removeWorktree(experiment);
    }
  }

  private async removeWorktree(experiment: ExperimentInProject): Promise<void> {
    const path = this.pathOf(experiment.id);
    if (!(await exists(path))) return;
    const project = await this.projectOf(experiment);
    await this.git.removeWorktree(
      project.path,
      path,
      this.commands.variablesFor(project.environment),
    );
  }

  private pathOf(id: string): string {
    if (!EXPERIMENT_ID.test(id)) throw new Error(`"${id}" can't name an Experiment's worktree.`);
    return join(this.officeData.folder("worktrees"), "experiments", id);
  }

  private async projectOf({ projectId }: ExperimentInProject): Promise<Project> {
    const project = await this.projects.find(projectId);
    if (!project) throw new ProjectNotFound(projectId);
    return project;
  }
}

function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}
