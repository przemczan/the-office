import { mkdir, readdir, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { Injectable, Logger } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { OutputMask } from "../domain/output-mask.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import type { ProjectEnvironment } from "../domain/project-environment.js";
import type { Project } from "../domain/project.js";
import { Git } from "../ports/git.js";
import { ProjectRepository } from "../ports/project-repository.js";
import { DetachedCheckouts } from "./detached-checkouts.js";
import type { ExperimentCommand, ExperimentCommandEnd } from "./experiment-worktrees.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { runEnvironmentInstallOf, TaskRunEnvironments } from "./task-run-environments.js";
import { TaskBases } from "./task-bases.js";

/** One version of an Experiment's code, as its final check runs on it. */
export interface FinalCheckRun {
  /** A uuid of its own, never the Experiment's: it names the checkout and its run environment. */
  readonly id: string;
  readonly projectId: string;
  readonly experimentTitle: string;
  /** An absolute path on the workstation; null for none. */
  readonly dataFolder: string | null;
}

export interface FinalCheckCommand extends ExperimentCommand {
  /** Whether it is told where the data folder is, which the commands before the check are not. */
  readonly readsData: boolean;
}

/** The variable that names the data folder to the final check's command (spec §2.21). */
const DATA_VARIABLE = "OFFICE_FINAL_CHECK_DATA";

/** A run's id, which names its folder. */
const RUN_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Each final check run's own checkout (spec §2.21, "The final check"): a commit's files alone,
 * with no `.git`, in `<office-data>/final-checks/<run id>/`, and its commands, run in a run
 * environment of its own while the Project's is On, else on the host.
 *
 * Everything that could tell of the check stays inside `folder`, which its caller has refused to
 * every session: the output as it comes too, and the link by which the compose file, kept
 * elsewhere, names the data folder.
 */
@Injectable()
export class FinalCheckCheckouts {
  /** Holds every run's files. */
  readonly folder: string;
  private readonly logger = new Logger(FinalCheckCheckouts.name);
  private readonly checkouts: DetachedCheckouts;

  constructor(
    private readonly projects: ProjectRepository,
    taskBases: TaskBases,
    git: Git,
    private readonly commands: ProjectCommandRunner,
    private readonly runEnvironments: TaskRunEnvironments,
    officeData: OfficeDataDirectory,
  ) {
    this.folder = officeData.folder("final-checks");
    this.checkouts = new DetachedCheckouts(
      taskBases,
      git,
      commands,
      this.folder,
      "a final check's",
    );
  }

  /** Writes the files of `commit`, already in the repository, into the run's checkout. */
  async open(run: FinalCheckRun, commit: string): Promise<void> {
    const project = await this.projectOf(run);
    await mkdir(this.folder, { recursive: true });
    await this.checkouts.exportInto(project, project.baseBranch, commit, this.checkoutOf(run));
    if (run.dataFolder === null) return;
    const link = this.dataLinkOf(run);
    await rm(link, { force: true });
    await symlink(run.dataFolder, link);
  }

  /** Runs the command in the checkout with the Project's environment. */
  async run(run: FinalCheckRun, command: FinalCheckCommand): Promise<ExperimentCommandEnd> {
    const project = await this.projectOf(run);
    const isInRunEnvironment = project.runEnvironment === "on";
    const { commandLine, timeoutMs, signal } = command;
    // Inside, the link's path is where the folder is mounted; a link itself isn't walked by all.
    const data =
      isInRunEnvironment && run.dataFolder !== null ? this.dataLinkOf(run) : run.dataFolder;
    const environment = withData(project.environment, command.readsData ? data : null);
    const mask = OutputMask.of(environment);
    const folder = this.checkoutOf(run);
    const { outcome, exitCode, output } = isInRunEnvironment
      ? await this.runEnvironments.run(
          {
            taskId: run.id,
            experimentTitle: run.experimentTitle,
            projectId: project.id,
            worktree: folder,
            repositoryGitFolder: undefined,
            worktreeGitFolder: undefined,
            autocrlf: undefined,
            stageRunsFolder: undefined,
            readOnlyFolder: data ?? undefined,
            ...runEnvironmentInstallOf(project),
          },
          { commandLine, environment, mask, timeoutMs, signal, outputFile: this.outputOf(run) },
        )
      : await this.commands.finish({ commandLine, folder, environment, timeoutMs, signal });
    return { outcome, exitCode, output: mask.mask(output) };
  }

  /** Removes the checkout with its run environment; nothing when neither is there. */
  async remove(run: FinalCheckRun): Promise<void> {
    const folder = this.checkoutOf(run);
    try {
      await this.runEnvironments.remove(run.id);
    } finally {
      await this.checkouts.remove(folder);
      // The link alone goes, never the data folder it leads to.
      await rm(this.dataLinkOf(run), { force: true });
      await rm(this.outputOf(run), { force: true });
    }
  }

  /**
   * As The Office starts: removes what a run that was cut off left. Its run environment goes with
   * the run environments' own sweep, as its id is no open Task's and no Experiment's.
   *
   * Best effort, as a killed run environment may leave files only root can remove: they stay in
   * the refused `folder`, in no later run's way, as each has an id of its own.
   */
  async sweep(): Promise<void> {
    try {
      const left = await readdir(this.folder);
      const removals = await Promise.allSettled(
        left.map((name) => rm(join(this.folder, name), { recursive: true, force: true })),
      );
      const kept = removals.filter(({ status }) => status === "rejected").length;
      if (kept > 0) this.warnOfLeftovers(`${kept} of ${left.length}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.warnOfLeftovers("Some");
    }
  }

  /** Never says why: an Agent may read the log, and the error names the run's files. */
  private warnOfLeftovers(howMany: string): void {
    this.logger.warn(
      `${howMany} of the files the final checks left weren't removed; the next start of The Office tries again.`,
    );
  }

  private checkoutOf({ id }: FinalCheckRun): string {
    if (!RUN_ID.test(id)) throw new Error(`"${id}" can't name a final check's checkout.`);
    return join(this.folder, id);
  }

  private dataLinkOf(run: FinalCheckRun): string {
    return `${this.checkoutOf(run)}.data`;
  }

  private outputOf(run: FinalCheckRun): string {
    return `${this.checkoutOf(run)}.log`;
  }

  private async projectOf({ projectId }: FinalCheckRun): Promise<Project> {
    const project = await this.projects.find(projectId);
    if (!project) throw new ProjectNotFound(projectId);
    return project;
  }
}

/** The environment with the data folder named in it, over one the Project sets itself. */
function withData(environment: ProjectEnvironment, dataFolder: string | null): ProjectEnvironment {
  const set = environment.set.filter(({ name }) => name !== DATA_VARIABLE);
  if (dataFolder !== null) set.push({ name: DATA_VARIABLE, value: dataFolder, secret: false });
  return { ...environment, set };
}
