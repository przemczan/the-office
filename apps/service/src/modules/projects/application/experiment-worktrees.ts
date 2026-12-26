import { access } from "node:fs/promises";
import { join } from "node:path";
import { Injectable } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import type { CommandOutcome } from "../domain/command-run.js";
import { OutputMask } from "../domain/output-mask.js";
import { ProjectNotFound } from "../domain/project-not-found.js";
import type { Project } from "../domain/project.js";
import { Git, GitCommandFailed, type BranchChanges, type GitVariables } from "../ports/git.js";
import { ProjectRepository } from "../ports/project-repository.js";
import {
  installedFiles,
  removeNewSince,
  stillStands,
  type InstalledFiles,
} from "./installed-files.js";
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

export interface ExperimentSessionPlace {
  readonly projectName: string;
  readonly folder: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly useProjectSkills: boolean;
  readonly projectSkillsOff: readonly string[];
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

/** One of an Experiment's versions, with the one it started from. */
export interface ExperimentVersion {
  readonly startedFrom: string;
  readonly commit: string;
}

/** How a version stands to the base branch as it is now. */
export interface FitOnBase {
  readonly baseBranch: string;
  /** How many commits the base branch has that the Experiment didn't start from. */
  readonly newCommits: number;
  /** The files a merge of the two would conflict on; none while the change still fits. */
  readonly conflictedFiles: readonly string[];
}

/** Runs nothing: a run environment gives the worktree's files back after any command. */
const HAND_BACK: ExperimentCommand = { commandLine: ":", timeoutMs: 60_000 };

/** An Experiment's id, which names its folder. */
const EXPERIMENT_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Each Experiment's own worktree (spec §5.5, "An Experiment's worktree and refs"),
 * `<office-data>/worktrees/experiments/<experiment id>/` at no branch, and its commands, run where a
 * Task's checks run: in a run environment of its own while the Project's is On, else on the host.
 */
@Injectable()
export class ExperimentWorktrees {
  /**
   * By Experiment id, the ignored files as its install left them; none for an install that left
   * more than those. In memory only: after a restart nothing says what was touched since, so it
   * installs again.
   */
  private readonly installs = new Map<string, InstalledFiles>();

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
    const project = await this.projectOf(experiment);
    this.installs.delete(experiment.id);
    if (project.runEnvironment === "on" && (await this.isOpen(experiment))) {
      // A scoring cut off in it may have left files only its run environment can hand back, which
      // starts from the worktree's own files: so before they go. The removal says what is wrong.
      await this.setTo(experiment, "HEAD").catch(() => undefined);
    }
    return this.worktrees.addFreshAt(project, this.pathOf(experiment.id));
  }

  /** Where the session of its tries works, with the Project's environment and skills. */
  async sessionPlaceOf(experiment: ExperimentInProject): Promise<ExperimentSessionPlace> {
    const { folder, project, variables } = await this.placeOf(experiment);
    const { name: projectName, useProjectSkills, projectSkillsOff } = project;
    return { projectName, folder, environment: variables, useProjectSkills, projectSkillsOff };
  }

  /** Whether its worktree is there, as a restart may find it gone. */
  async isOpen(experiment: ExperimentInProject): Promise<boolean> {
    // Its `.git` file too: a folder git didn't make is no worktree.
    return exists(join(this.pathOf(experiment.id), ".git"));
  }

  /** Makes the worktree anew, detached at `commit`, without fetching, such as when it was lost. */
  async openAt(experiment: ExperimentInProject, commit: string): Promise<void> {
    const project = await this.projectOf(experiment);
    this.installs.delete(experiment.id);
    await this.worktrees.addAt(project, this.pathOf(experiment.id), commit);
  }

  /**
   * Records everything changed in the worktree as one commit on `parent`, whatever HEAD is, under
   * `refs/office/experiments/<experiment id>/<name>`, replacing what that named. The files stay as
   * they are, HEAD detached at the commit. Answers `parent`'s commit when nothing changed since.
   */
  async recordVersion(
    experiment: ExperimentInProject,
    { name, parent, message }: { name: string; parent: string; message: string },
  ): Promise<string> {
    const { folder, project, variables } = await this.placeOf(experiment);
    const base = await this.git.findCommit(project.path, parent);
    if (base === undefined) throw new Error(`The repository has no commit ${parent}.`);
    const tree = await this.git.stageOnto(folder, base, variables);
    let commit = base;
    if (tree !== undefined) {
      commit = await this.git.writeCommit(project.path, tree, [base], message, variables);
      await this.git.moveDetachedHead(folder, commit);
    }
    await this.git.setRef(project.path, `${this.versionsOf(experiment)}${name}`, commit);
    return commit;
  }

  /** The paths changed between two commits, both the old and the new path of a rename. */
  async changedPaths(
    experiment: ExperimentInProject,
    from: string,
    to: string,
  ): Promise<readonly string[]> {
    return this.git.pathsBetween((await this.projectOf(experiment)).path, from, to);
  }

  /** What changed between two commits, read from the repository, so it needs no worktree. */
  async changesBetween(
    experiment: ExperimentInProject,
    from: string,
    to: string,
  ): Promise<BranchChanges> {
    return this.git.changesBetween((await this.projectOf(experiment)).path, from, to);
  }

  /**
   * Remembers the ignored files as the install just left them, for `setTo` to tell by. Nothing when
   * it changed files git doesn't ignore, as `setTo` undoes those: the install runs again after it.
   */
  async rememberInstall(experiment: ExperimentInProject): Promise<void> {
    const { folder, variables } = await this.placeOf(experiment);
    this.installs.delete(experiment.id);
    if ((await this.git.uncommittedPathsUnder(folder, ".", variables)).length > 0) return;
    const ignored = await this.git.ignoredFiles(folder, variables);
    this.installs.set(experiment.id, await installedFiles(folder, ignored));
  }

  /**
   * Sets the worktree exactly to `commit`: tracked files reset, untracked ones removed, and so are
   * the ignored files that weren't there after the install. The install no longer stands when a
   * file it made was changed or removed since, or none is remembered: then every ignored file is
   * removed too, and the caller installs again.
   *
   * When that fails, once more after its run environment handed the files back, which a command cut
   * off with The Office never did. Whatever the failure, as git words a refused permission in the
   * workstation's language.
   */
  async setTo(
    experiment: ExperimentInProject,
    commit: string,
  ): Promise<{ readonly installStands: boolean }> {
    try {
      return await this.setBackTo(experiment, commit);
    } catch (error) {
      if (!(await this.handBack(experiment))) throw error;
      return this.setBackTo(experiment, commit);
    }
  }

  private async setBackTo(
    experiment: ExperimentInProject,
    commit: string,
  ): Promise<{ readonly installStands: boolean }> {
    const { folder, variables } = await this.placeOf(experiment);
    const installed = this.installs.get(experiment.id);
    await this.git.checkoutDetached(folder, commit, variables);
    await this.git.clean(folder, { ignoredToo: false }, variables);
    if (installed) {
      await removeNewSince(installed, folder, await this.git.ignoredFiles(folder, variables));
      // Again: a removed ignore file may have hidden others.
      await this.git.clean(folder, { ignoredToo: false }, variables);
      if (await stillStands(installed, folder)) return { installStands: true };
      this.installs.delete(experiment.id);
    }
    await this.git.clean(folder, { ignoredToo: true }, variables);
    return { installStands: false };
  }

  /** Whether its run environment gave the worktree's files back to The Office's user. */
  private async handBack(experiment: ExperimentInProject): Promise<boolean> {
    if ((await this.projectOf(experiment)).runEnvironment !== "on") return false;
    return (await this.run(experiment, HAND_BACK)).outcome === "passed";
  }

  /** Removes the refs of its versions, which outlive its worktree. */
  async removeVersions(experiment: ExperimentInProject): Promise<void> {
    const { path } = await this.projectOf(experiment);
    for (const { ref, commit } of await this.git.refsUnder(path, this.versionsOf(experiment))) {
      await this.git.removeRef(path, ref, commit);
    }
  }

  /** How the version fits the base branch, freshly fetched, or as last known when it can't be. */
  async fitOnBase(
    experiment: ExperimentInProject,
    { startedFrom, commit }: ExperimentVersion,
  ): Promise<FitOnBase> {
    const project = await this.projectOf(experiment);
    const base = await this.baseTipOf(project);
    const [{ count }, conflictedFiles] = await Promise.all([
      this.git.commitsNotIn(project.path, base, [startedFrom], 1),
      this.git.conflictsOf(project.path, base, commit),
    ]);
    return { baseBranch: project.baseBranch, newCommits: count, conflictedFiles };
  }

  /**
   * Keeps everything the version changed since the Experiment started, as one commit on the version
   * it started from, for the branch of the Task `taskId` to start with
   * (`Worktrees.startingChangeRefOf`). It outlives the Experiment's own versions.
   */
  async keepAsStartingChange(
    experiment: ExperimentInProject,
    { startedFrom, commit }: ExperimentVersion,
    { taskId, message }: { readonly taskId: string; readonly message: string },
  ): Promise<void> {
    const project = await this.projectOf(experiment);
    const variables = this.commands.variablesFor(project.environment);
    const change = await this.git.writeCommit(
      project.path,
      commit,
      [startedFrom],
      message,
      variables,
    );
    await this.git.createRef(project.path, this.worktrees.startingChangeRefOf(taskId), change);
  }

  /** Forgets it, as when the Task couldn't be made. */
  async dropStartingChange(experiment: ExperimentInProject, taskId: string): Promise<void> {
    const { path } = await this.projectOf(experiment);
    const ref = this.worktrees.startingChangeRefOf(taskId);
    const change = await this.git.findCommit(path, ref);
    if (change !== undefined) await this.git.removeRef(path, ref, change);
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

  /** Stops its run environment, its data kept, which starts again at its next command. */
  stopRunEnvironment({ id }: ExperimentInProject): Promise<void> {
    return this.runEnvironments.stop(id);
  }

  /** Removes it with its run environment; nothing when neither is there. */
  async remove(experiment: ExperimentInProject): Promise<void> {
    this.installs.delete(experiment.id);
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

  private async baseTipOf(project: Project): Promise<string> {
    try {
      const variables = this.commands.variablesFor(project.environment);
      return (await this.worktrees.freshBase(project, variables)).commit;
    } catch (error) {
      if (!(error instanceof GitCommandFailed)) throw error;
      const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
      if (!upstream) throw error;
      return this.git.commitOf(project.path, `refs/remotes/${upstream.remote}/${upstream.branch}`);
    }
  }

  private async placeOf(
    experiment: ExperimentInProject,
  ): Promise<{ folder: string; project: Project; variables: GitVariables }> {
    const project = await this.projectOf(experiment);
    return {
      folder: this.pathOf(experiment.id),
      project,
      variables: this.commands.variablesFor(project.environment),
    };
  }

  /** The prefix of its versions' refs, which `pathOf`'s check of the id keeps to its own. */
  private versionsOf({ id }: ExperimentInProject): string {
    this.pathOf(id);
    return `refs/office/experiments/${id}/`;
  }

  private pathOf(id: string): string {
    if (!EXPERIMENT_ID.test(id)) throw new Error(`"${id}" can't name an Experiment's worktree.`);
    return join(this.officeData.experimentWorktrees(), id);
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
