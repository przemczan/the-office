import { createHash, randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { Injectable, Logger } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import { currentOperatingSystem } from "../../../platform/os/current-operating-system.js";
import type { CommandRun } from "../domain/command-run.js";
import { isCommandSet, type Project } from "../domain/project.js";
import type { ProjectEnvironment } from "../domain/project-environment.js";
import { mergedBase, mergeMessage } from "../domain/resolve.js";
import {
  existingBranchUnusable,
  type ExistingBranchKind,
  type FreshBase,
} from "../domain/task-base.js";
import {
  Git,
  GitCommandFailed,
  NO_BRANCH_CHANGES,
  type BranchChanges,
  type GitVariables,
  type Head,
  type Upstream,
  type WorktreeCheckout,
} from "../ports/git.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { ensureScreenshotsFolder } from "./screenshots-folder.js";
import { TaskCommandRunner, type CommandPlace } from "./task-command-runner.js";
import type { CommandWait } from "./task-run-environments.js";
import { TaskBases } from "./task-bases.js";

/** Short, as every worktree path holds it; a UUID fits. */
const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
const PUBLISHED_FROM_PREFIX = "refs/office/published-from/";
const PUBLISHED_FROM_BASE_PREFIX = "refs/office/published-from-base/";
const PUBLISHED_PREFIX = "refs/office/published/";
const MOVED_TO_PREFIX = "refs/office/moved-to/";
const LANDED_PREFIX = "refs/office/landed/";
const BRANCH_TIP_PREFIX = "refs/office/branch-tip/";
const STARTED_FROM_PREFIX = "refs/office/started-from/";
const STARTING_CHANGE_PREFIX = "refs/office/starting-change/";
/** A throwaway worktree's folder starts with it, which no Task id does. */
const THROWAWAY_PREFIX = "_";
const INSTALL_RECORD = "office-install";
/**
 * Beside a held Task's worktree while a Publish a branch Task holds its branch: the branch The
 * Office detached it from, which it checks out there again once that Task ends.
 */
const HELD_BRANCH_RECORD = "office-held-branch";
/** Changed when installs change how they run, so worktrees installed the old way install again. */
const INSTALL_RECORD_VERSION = 1;
const INSTALL_TIMEOUT_MS = 30 * 60_000;

/** The commit a new worktree starts at. */
export interface BaseBranch {
  readonly commit: string;
  /** Where it was fetched from, or undefined when the base branch tracks no remote branch. */
  readonly fetchedFrom: Upstream | undefined;
}

export interface TaskWorktree {
  readonly path: string;
  readonly branch: string;
}

/** Where a Task's branch is checked out, if anywhere. */
export interface BranchCheckout {
  /** The branch the Task's worktree holds (`Worktrees.branchOf`). */
  readonly branch: string;
  /**
   * The folder of the worktree that has it checked out, the user's own checkout among them;
   * undefined when none has.
   */
  readonly checkedOutIn: string | undefined;
  /** Whether that folder is the Task's own worktree. */
  readonly inTasksOwnWorktree: boolean;
}

export interface InstallOptions {
  /** The environment to install with, when not the Project's own. */
  readonly environment?: ProjectEnvironment;
  /** Stops the install when aborted. */
  readonly signal?: AbortSignal;
}

/** How a Task's install is stopped, and told of a wait for its run environment. */
export interface TaskInstallOptions {
  /** Stops the install, or its wait, when aborted. */
  readonly signal?: AbortSignal;
  readonly wait?: CommandWait;
  /** The log its output is appended to as it runs (`TaskCommand.liveLogFile`). */
  readonly liveLogFile?: string;
}

/** Whether a worktree's install ran, and how it went. */
export type Installation =
  { readonly kind: "up-to-date" } | { readonly kind: "ran"; readonly run: CommandRun };

/**
 * What a Task's commits changed, and where its worktree is while it has one, so the user can open
 * it in their editor.
 */
export interface TaskChanges extends BranchChanges {
  /** Undefined before the worktree is made and after Publish removes it. */
  readonly worktreePath: string | undefined;
}

/** A throwaway worktree of the base branch or a Task's branch, such as the environment check's. */
export interface ThrowawayWorktree {
  readonly path: string;
  readonly base: BaseBranch;
}

/**
 * The Projects' worktrees under the Office data directory (spec §5.5): one per Task at a stable
 * path, so a resumed session finds it where it left it, with the Project's dependencies installed
 * in it; and throwaway ones, which never share a path with a Task's.
 */
@Injectable()
export class Worktrees {
  private readonly logger = new Logger(Worktrees.name);
  private readonly operatingSystem = currentOperatingSystem();
  /** The throwaway worktrees added and not yet removed, which no other add removes. */
  private readonly throwawaysInUse = new Set<string>();
  /**
   * Per worktree path, one making it at a time and one install at a time, apart so a read that
   * opens the worktree never waits for an install there.
   */
  private readonly adding = new KeyedLocks();
  private readonly installing = new KeyedLocks();

  constructor(
    private readonly git: Git,
    private readonly commands: ProjectCommandRunner,
    private readonly taskCommands: TaskCommandRunner,
    private readonly officeData: OfficeDataDirectory,
    private readonly taskBases: TaskBases,
  ) {}

  /**
   * Makes `path` a detached worktree of the freshly fetched base branch, replacing whatever is
   * there, and answers its commit.
   */
  async addFreshAt(project: Project, path: string): Promise<string> {
    this.refuseTooLong(path);
    const variables = this.variablesOf(project);
    const { commit } = await this.freshBase(project, variables);
    await this.addAt(project, path, commit);
    return commit;
  }

  /** Makes `path` a detached worktree at `commit`, replacing whatever is there; fetches nothing. */
  async addAt(project: Project, path: string, commit: string): Promise<void> {
    this.refuseTooLong(path);
    const variables = this.variablesOf(project);
    await mkdir(dirname(path), { recursive: true });
    await this.git.removeWorktree(project.path, path, variables);
    await this.git.addWorktree(
      project.path,
      { path, checkout: { kind: "detached", startPoint: commit } },
      variables,
    );
  }

  /** `<office-data>/worktrees/<project>/<task>`. */
  pathOf(project: Project, taskId: string): string {
    if (!TASK_ID.test(taskId)) throw new Error(`"${taskId}" can't name a Task's worktree.`);
    return join(this.projectFolder(project), taskId);
  }

  /** Whether the Task's worktree folder is there. */
  async exists(project: Project, taskId: string): Promise<boolean> {
    return exists(this.pathOf(project, taskId));
  }

  /** The Tasks whose worktree folder is there in the Project, by id; throwaway ones left out. */
  async tasksWithWorktrees(project: Project): Promise<readonly string[]> {
    const entries = await readdir(this.projectFolder(project), { withFileTypes: true }).catch(
      () => [],
    );
    return entries
      .filter((entry) => entry.isDirectory() && TASK_ID.test(entry.name))
      .map(({ name }) => name);
  }

  /**
   * The branch the Task's worktree holds: `office/<task>`, or a Publishing Task's Initiative's
   * branch (`TaskBases.branchOfTask`).
   */
  branchOf(project: Project, taskId: string): Promise<string> {
    return this.taskBases.branchOfTask(project, taskId);
  }

  /**
   * Where the Task's branch is checked out: in its own worktree, in another, in the user's
   * checkout, or nowhere. Asked before a Conflict resolution Task is made for the Task's pull
   * request, as its worktree can hold the branch only while nothing else has it.
   */
  async checkoutOf(project: Project, taskId: string): Promise<BranchCheckout> {
    const branch = await this.branchOf(project, taskId);
    const checkedOutIn = await this.git.worktreeOf(project.path, branch);
    const inTasksOwnWorktree =
      checkedOutIn !== undefined && (await this.taskOfWorktree(project, checkedOutIn)) === taskId;
    return { branch, checkedOutIn, inTasksOwnWorktree };
  }

  /**
   * The Task whose worktree is at `worktreePath`, by this Project's worktree paths; undefined for
   * any other folder, such as the user's own checkout or a throwaway worktree.
   */
  async taskOfWorktree(project: Project, worktreePath: string): Promise<string | undefined> {
    const [folder, path] = await Promise.all([
      realPathOf(this.projectFolder(project)),
      realPathOf(worktreePath),
    ]);
    if (dirname(path) !== folder) return undefined;
    const name = basename(path);
    return TASK_ID.test(name) ? name : undefined;
  }

  /**
   * The Office's own ref of where the Task's branch forked from the base when it was published,
   * which its changes are read from after that (the user's answer of 2026-10-26).
   */
  publishedFromRefOf(taskId: string): string {
    return `${PUBLISHED_FROM_PREFIX}${taskId}`;
  }

  /**
   * For a Task published into its Initiative's branch, which `publishedFromRefOf` then names the
   * old tip of: the base branch's commit it took in, the second point its changes are read from.
   */
  publishedFromBaseRefOf(taskId: string): string {
    return `${PUBLISHED_FROM_BASE_PREFIX}${taskId}`;
  }

  /**
   * For a Publishing Task, the tip of the Initiative's branch its Publish published, which its
   * changes are read up to after that (spec §2.3, "A Publishing Task's Publish").
   */
  publishedRefOf(taskId: string): string {
    return `${PUBLISHED_PREFIX}${taskId}`;
  }

  /**
   * For a Publishing Task, the commit a fix Task's Publish into the Initiative's branch moved its
   * worktree to; for a Task whose branch a Publish a branch Task published, the commit its
   * worktree was given back at once that Task ended. The before-Stage check takes either as a
   * move along its base.
   */
  movedToRefOf(taskId: string): string {
    return `${MOVED_TO_PREFIX}${taskId}`;
  }

  /**
   * The commit a Publish by merge landed the Task as, on the base branch or its Initiative's
   * branch, which its issue's Done comment names.
   */
  landedRefOf(taskId: string): string {
    return `${LANDED_PREFIX}${taskId}`;
  }

  /**
   * The tip of the Task's branch when it was deleted (spec §5.5, "Deleting merged branches"), which
   * its changes are read up to after that.
   */
  branchTipRefOf(taskId: string): string {
    return `${BRANCH_TIP_PREFIX}${taskId}`;
  }

  /**
   * Where the Task's new branch was made (`startPointOn`), its base's tip for a Routine's Task,
   * whose next run counts what changed from it (spec §2.20, "What a run knows of the last one"). A
   * base taken in later, a Start over's too, doesn't move it.
   */
  startedFromRefOf(taskId: string): string {
    return `${STARTED_FROM_PREFIX}${taskId}`;
  }

  /**
   * The change the branch of a Task made from an Experiment's try starts with, whenever it is made
   * anew (spec §2.21, "A Task from a try"): one commit on the version the Experiment started from.
   */
  startingChangeRefOf(taskId: string): string {
    return `${STARTING_CHANGE_PREFIX}${taskId}`;
  }

  /** Where the Task's branch started; undefined before it did, or for one made before it was kept. */
  startedFromOf(project: Project, taskId: string): Promise<string | undefined> {
    return this.git.findCommit(project.path, this.startedFromRefOf(taskId));
  }

  /** Whether `commit` is in the history the Task's branch started from. */
  async startedAfter(project: Project, taskId: string, commit: string): Promise<boolean> {
    const [from, known] = await Promise.all([
      this.startedFromOf(project, taskId),
      this.git.findCommit(project.path, commit),
    ]);
    return (
      from !== undefined &&
      known !== undefined &&
      (await this.git.contains(project.path, from, known))
    );
  }

  /** The commit a Publish by merge landed the Task as; undefined when none did. */
  landedOf(project: Project, taskId: string): Promise<string | undefined> {
    return this.git.findCommit(project.path, this.landedRefOf(taskId));
  }

  /**
   * Where The Office last moved the Task's worktree to (`movedToRefOf`): a fix Task's Publish, a
   * Publishing Task's, or the end of a Publish a branch Task, a held Task's; undefined when none did.
   */
  async movedToOf(project: Project, taskId: string): Promise<string | undefined> {
    return this.git.findCommit(project.path, this.movedToRefOf(taskId));
  }

  /**
   * The Task's worktree on its branch, with dependencies installed where the Task's commands run
   * (TaskCommandRunner). The first time, the branch starts at the freshly fetched base (`add`);
   * after that the worktree is as the Task left it.
   */
  async prepare(
    project: Project,
    taskId: string,
    { signal, wait, liveLogFile }: TaskInstallOptions = {},
  ): Promise<{ readonly worktree: TaskWorktree; readonly installation: Installation }> {
    const worktree = await this.open(project, taskId);
    const place = await this.taskCommands.placeOf(project, taskId, worktree.path);
    const installation = await this.installOnce(
      project,
      worktree.path,
      place,
      project.environment,
      () =>
        this.taskCommands.run(project, taskId, worktree.path, {
          commandLine: project.installCommand,
          timeoutMs: INSTALL_TIMEOUT_MS,
          signal,
          wait,
          liveLogFile,
        }),
    );
    return { worktree, installation };
  }

  /** Starts the Task's run environment on its worktree, made first if it isn't there, without installing. */
  async startRunEnvironment(project: Project, taskId: string): Promise<readonly string[]> {
    const worktree = await this.open(project, taskId);
    return this.taskCommands.startRunEnvironment(project, taskId, worktree.path);
  }

  /**
   * The Task's worktree on its branch, without installing: enough to read it, as planning does.
   * The first time, the branch starts at the freshly fetched base (`add`). Its screenshots folder
   * is made each time, so a worktree made before it, or one whose folder was removed, has it too.
   */
  async open(project: Project, taskId: string): Promise<TaskWorktree> {
    const worktree = {
      path: this.pathOf(project, taskId),
      branch: await this.branchOf(project, taskId),
    };
    await this.adding.run(worktree.path, async () => {
      if (!(await exists(worktree.path))) await this.add(project, taskId, worktree);
    });
    await ensureScreenshotsFolder(worktree.path);
    return worktree;
  }

  /**
   * Where the Task's branch starts when it is made anew on `base`: at `base`, or, for a Task with a
   * starting change (`startingChangeRefOf`), at that change with `base` merged in. When the two
   * conflict it starts at the change alone, for its first Agent Stage to resolve.
   */
  async startPointOn(project: Project, taskId: string, base: FreshBase): Promise<string> {
    const change = await this.git.findCommit(project.path, this.startingChangeRefOf(taskId));
    if (change === undefined || (await this.git.contains(project.path, base.commit, change))) {
      return base.commit;
    }
    if (await this.git.contains(project.path, change, base.commit)) return change;
    const tree = await this.git.mergedTree(project.path, change, base.commit);
    if (tree === undefined) return change;
    return this.git.writeCommit(
      project.path,
      tree,
      [change, base.commit],
      mergeMessage(base.name, await this.branchOf(project, taskId)),
      this.variablesOf(project),
    );
  }

  /**
   * The commit the base branch's upstream names once fetched, or the local base branch's when it
   * tracks no remote branch (spec §9).
   */
  async freshBase(project: Project, variables: GitVariables): Promise<BaseBranch> {
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    if (!upstream) {
      return {
        commit: await this.git.commitOf(project.path, project.baseBranch),
        fetchedFrom: undefined,
      };
    }
    return {
      commit: await this.git.fetch(project.path, upstream, variables),
      fetchedFrom: upstream,
    };
  }

  /**
   * What the Task's branch takes in, in order, each freshly fetched: its Initiative's branch, when
   * its Initiative has a Pipeline, then the base branch (spec §2.3, "The Task's branch keeps up
   * with the base"). Throws InitiativeBranchUnusable when the Initiative's branch is gone or has
   * diverged from its remote's. A Conflict resolution Task's branch takes in the base branch alone,
   * the base of the pull request it resolves.
   */
  async freshBases(
    project: Project,
    taskId: string,
    variables: GitVariables,
  ): Promise<readonly FreshBase[]> {
    const taskBase = await this.taskBases.of(project, taskId);
    // A Publish a branch Task's source takes in nothing: what it publishes is the source as it is.
    if (taskBase.kind === "publish-branch") return [];
    const existing =
      taskBase.kind === "existing-branch"
        ? await this.taskBases.freshExistingBranch(
            project,
            taskBase.branch,
            variables,
            taskBase.origin,
          )
        : undefined;
    const existingBranch = existing && {
      commit: existing.commit,
      name: mergedBase(existing.branch, existing.remote),
    };
    // A Target branch the user picked stands in for the base branch, which it needn't take in.
    if (existingBranch && taskBase.kind === "existing-branch" && taskBase.origin === "chosen") {
      return [existingBranch];
    }
    const base = await this.freshBase(project, variables);
    const baseBranch: FreshBase = {
      commit: base.commit,
      name: mergedBase(project.baseBranch, base.fetchedFrom),
    };
    return existingBranch ? [existingBranch, baseBranch] : [baseBranch];
  }

  /**
   * Runs the install command in the worktree on the host, as the environment check does, unless
   * the command, the install inputs and the environment are what they were at its last install
   * there that passed.
   */
  async install(
    project: Project,
    worktreePath: string,
    { environment = project.environment, signal }: InstallOptions = {},
  ): Promise<Installation> {
    return this.installOnce(project, worktreePath, { kind: "host" }, environment, () =>
      this.commands.run({
        commandLine: project.installCommand,
        folder: worktreePath,
        environment,
        timeoutMs: INSTALL_TIMEOUT_MS,
        signal,
      }),
    );
  }

  /**
   * Commits every change in the Task's worktree to its branch, as a Stage ends. Returns the new
   * commit, or undefined when the Stage changed nothing.
   */
  async commit(project: Project, taskId: string, message: string): Promise<string | undefined> {
    const path = this.pathOf(project, taskId);
    // An Agent may have removed the folder's own `.gitignore`; no commit may hold its screenshots.
    await ensureScreenshotsFolder(path);
    return this.git.commit(path, message, this.variablesOf(project));
  }

  /** The uncommitted paths under `folder` of the Task's worktree at `worktreePath`. */
  async uncommittedPathsUnder(
    project: Project,
    worktreePath: string,
    folder: string,
  ): Promise<readonly string[]> {
    return this.git.uncommittedPathsUnder(worktreePath, folder, this.variablesOf(project));
  }

  /**
   * Commits only `folder` of the Task's worktree at `worktreePath` to its branch, everything else
   * in it left out and as it was. Returns the new commit, or undefined when it was as committed.
   */
  async commitFolder(
    project: Project,
    worktreePath: string,
    folder: string,
    message: string,
  ): Promise<string | undefined> {
    return this.git.commitFolder(worktreePath, folder, message, this.variablesOf(project));
  }

  /**
   * Puts only `folder` of the Task's worktree at `worktreePath` back as HEAD has it, its untracked
   * files removed; everything else in it stays as it was. Returns the paths put back.
   */
  async restoreFolder(
    project: Project,
    worktreePath: string,
    folder: string,
  ): Promise<readonly string[]> {
    return this.git.restoreFolder(worktreePath, folder, this.variablesOf(project));
  }

  /**
   * The Project whose Task's worktree `worktreePath` names by its place,
   * `<office-data>/worktrees/<project>/<task>`; undefined for any other path.
   */
  projectIdOfWorktree(worktreePath: string): string | undefined {
    const parts = relative(this.officeData.folder("worktrees"), worktreePath).split(sep);
    if (parts.length !== 2 || parts[0] === "" || parts[0] === "..") return undefined;
    return TASK_ID.test(parts[1] ?? "") ? parts[0] : undefined;
  }

  /** The paths one of the Task's commits changed against its first parent. */
  async committedPaths(
    project: Project,
    taskId: string,
    commit: string,
  ): Promise<readonly string[]> {
    return this.git.committedPaths(this.pathOf(project, taskId), commit);
  }

  /**
   * Where the Task's worktree is: the after-Stage check compares it with where it was. A worktree
   * Publish removed is made again from the Task's branch first, as for a Stage after Publish.
   */
  async head(project: Project, taskId: string): Promise<Head> {
    return this.git.head((await this.open(project, taskId)).path);
  }

  /**
   * A few lines of what the Task's commits changed since its branch left the base branch, for a
   * Brief; undefined while they change nothing. Once its worktree is gone, as after a Publish, they
   * are read from its branch.
   */
  async changesSoFar(project: Project, taskId: string): Promise<string | undefined> {
    const path = this.pathOf(project, taskId);
    const worktreeExists = await exists(path);
    const revision = worktreeExists ? "HEAD" : await this.changedRevisionOf(project, taskId);
    if (revision === undefined) return undefined;
    const summary = await this.git.diffSummary(
      worktreeExists ? path : project.path,
      await this.changeBases(project, taskId),
      revision,
      await this.publishedFrom(project, taskId),
    );
    return summary === "" ? undefined : summary;
  }

  /**
   * What the Task's changes are read up to: its branch, or, for a Publishing Task or a Publish a
   * branch Task once published, the tip it published, as the branch may move on after that. Once
   * its branch is deleted, the tip kept then.
   */
  private async changedRevisionOf(project: Project, taskId: string): Promise<string | undefined> {
    const branch = await this.branchOf(project, taskId);
    const taskBase = await this.taskBases.of(project, taskId);
    if (taskBase.kind === "publishing-task" || taskBase.kind === "publish-branch") {
      const [publishedFrom, published] = await Promise.all([
        this.git.findCommit(project.path, this.publishedFromRefOf(taskId)),
        this.git.findCommit(project.path, this.publishedRefOf(taskId)),
      ]);
      if (publishedFrom !== undefined && published !== undefined) {
        return this.publishedRefOf(taskId);
      }
    }
    if (await this.git.hasBranch(project.path, branch)) return branch;
    const tip = this.branchTipRefOf(taskId);
    return (await this.git.findCommit(project.path, tip)) === undefined ? undefined : tip;
  }

  /**
   * What the Task's commits changed since its branch left the base branch, read from the
   * repository, so it is there with or without the worktree; nothing before the Task has a branch.
   * Once published, since where the published branch forked, so it stays after the base takes it.
   * With where the worktree is, while it is there.
   */
  async changes(project: Project, taskId: string): Promise<TaskChanges> {
    const path = this.pathOf(project, taskId);
    const [changes, worktreeExists] = await Promise.all([
      this.changedRevisionOf(project, taskId).then(async (revision) =>
        revision === undefined
          ? NO_BRANCH_CHANGES
          : this.git.branchChanges(
              project.path,
              await this.changeBases(project, taskId),
              revision,
              await this.publishedFrom(project, taskId),
            ),
      ),
      exists(path),
    ]);
    return { ...changes, worktreePath: worktreeExists ? path : undefined };
  }

  /**
   * What the Task's changes are read from, without fetching: its Initiative's branch as last known
   * here, then the base branch as its upstream has it when it tracks one (spec §9). One gone from
   * here leaves the base branch alone. A Publish a branch Task's are read from its target branch,
   * the remote's copy when there is one (spec §2.3.4, "A Publish a branch Task's Publish").
   */
  async changeBases(project: Project, taskId: string): Promise<readonly string[]> {
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    const baseBranch = upstream
      ? `refs/remotes/${upstream.remote}/${upstream.branch}`
      : `refs/heads/${project.baseBranch}`;
    const taskBase = await this.taskBases.of(project, taskId);
    if (taskBase.kind === "publish-branch") {
      const target = await this.targetRefOf(project, taskBase.target);
      return [target ?? baseBranch];
    }
    if (taskBase.kind !== "existing-branch") return [baseBranch];
    const existing = await this.taskBases.knownInitiativeBranch(project, taskBase.branch);
    if (existing === undefined) return [baseBranch];
    return taskBase.origin === "chosen" ? [existing] : [existing, baseBranch];
  }

  /**
   * A Publish a branch Task's target branch as a ref: the base branch's remote's copy when there is
   * one, else the local branch; undefined when neither is here.
   */
  private async targetRefOf(project: Project, target: string): Promise<string | undefined> {
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    const refs = [
      ...(upstream ? [`refs/remotes/${upstream.remote}/${target}`] : []),
      `refs/heads/${target}`,
    ];
    for (const ref of refs) {
      if ((await this.git.findCommit(project.path, ref)) !== undefined) return ref;
    }
    return undefined;
  }

  /**
   * Where the Task's branch forked from its bases when it was published, in the order of
   * `changeBases`; undefined before.
   */
  private async publishedFrom(
    project: Project,
    taskId: string,
  ): Promise<readonly string[] | undefined> {
    const [from, fromBase] = await Promise.all([
      this.git.findCommit(project.path, this.publishedFromRefOf(taskId)),
      this.git.findCommit(project.path, this.publishedFromBaseRefOf(taskId)),
    ]);
    if (from === undefined) return undefined;
    return fromBase === undefined ? [from] : [from, fromBase];
  }

  /**
   * Reverts what a test run changed in tracked files, keeping untracked and ignored ones. Returns
   * the reverted paths.
   */
  async restore(project: Project, taskId: string): Promise<readonly string[]> {
    return this.git.restore(this.pathOf(project, taskId), this.variablesOf(project));
  }

  /**
   * The Task's worktree's untracked files that aren't ignored, which the next commit would add,
   * relative to it with "/" between folders.
   */
  async untracked(project: Project, taskId: string): Promise<readonly string[]> {
    return this.git.untracked(this.pathOf(project, taskId), this.variablesOf(project));
  }

  /** Drops an interrupted Stage's uncommitted edits. Returns the dropped paths. */
  async discard(project: Project, taskId: string): Promise<readonly string[]> {
    return this.git.discard(this.pathOf(project, taskId), this.variablesOf(project));
  }

  /**
   * Gives a held Task's worktree back the branch a Publish a branch Task published, once that Task
   * has ended and its own worktree is gone: checks the branch out there again, its uncommitted
   * edits carried over, and keeps where the branch now is as where The Office moved the worktree
   * to (`movedToRefOf`), so the Task's next Stage takes the commits the Publish a branch Task's
   * Stages made (spec §5.5). Answers why the worktree stays detached, as when the checkout would
   * clash with its edits or the branch is still checked out elsewhere; undefined once it holds its
   * branch, or when The Office never detached it. Safe to ask again, as before a Resume.
   */
  async reattachHeldWorktree(project: Project, heldTaskId: string): Promise<string | undefined> {
    const path = this.pathOf(project, heldTaskId);
    if (!(await exists(path))) return undefined;
    const record = await this.git.worktreeRecordPath(path, HELD_BRANCH_RECORD);
    // Asked on every way back of a held Task: most never were detached, so no lock is waited for.
    if (!(await exists(record))) return undefined;
    const variables = this.variablesOf(project);
    return this.git.exclusively(project.path, async () => {
      const branch = await readFile(record, "utf8").catch(() => undefined);
      if (branch === undefined) return undefined;
      const head = await this.git.head(path);
      if (head.branch !== undefined) {
        await rm(record, { force: true });
        return undefined;
      }
      const tip = await this.git.findCommit(project.path, `refs/heads/${branch}`);
      if (tip === undefined) {
        return `The Task's worktree stays detached at ${head.commit}: its branch ${branch} is gone from ${project.name}.`;
      }
      const checkedOutIn = await this.git.worktreeOf(project.path, branch);
      if (checkedOutIn !== undefined) {
        return `The Task's worktree stays detached at ${head.commit}: its branch ${branch} is checked out in ${checkedOutIn}.`;
      }
      try {
        await this.git.checkoutKeepingChanges(path, branch, variables);
      } catch (error) {
        if (!(error instanceof GitCommandFailed)) throw error;
        return `The Task's worktree stays detached at ${head.commit}: checking out ${branch} there would overwrite its uncommitted edits. Commit, move or drop them in ${path}, then try again. git said: ${error.detail}`;
      }
      if (tip !== head.commit)
        await this.git.setRef(project.path, this.movedToRefOf(heldTaskId), tip);
      await rm(record, { force: true });
      return undefined;
    });
  }

  /**
   * As a Publish a branch Task ends: removes its worktree, its source branch staying at its last
   * commit (spec §5.5), then gives the held Task's worktree back that branch when it was one's
   * (`reattachHeldWorktree`), answering why it stays detached. Nothing for any other Task.
   */
  async releaseSourceBranch(project: Project, taskId: string): Promise<string | undefined> {
    const taskBase = await this.taskBases.of(project, taskId);
    if (taskBase.kind !== "publish-branch") return undefined;
    if (await this.exists(project, taskId)) await this.remove(project, taskId);
    const heldTaskId = this.taskBases.taskOfBranch(taskBase.source);
    return heldTaskId === undefined ? undefined : this.reattachHeldWorktree(project, heldTaskId);
  }

  /** Removes the Task's worktree with whatever it holds; its branch stays. */
  async remove(project: Project, taskId: string): Promise<void> {
    await this.git.removeWorktree(
      project.path,
      this.pathOf(project, taskId),
      this.variablesOf(project),
    );
  }

  /**
   * A detached worktree of the freshly fetched base branch at a path of its own. The Project's
   * earlier throwaway worktrees no longer in use go first: one a running process kept from being
   * removed would otherwise stay for good.
   */
  async addThrowaway(
    project: Project,
    environment: ProjectEnvironment,
  ): Promise<ThrowawayWorktree> {
    const variables = this.commands.variablesFor(environment);
    await this.removeThrowaways(project, variables);
    return this.addThrowawayAt(project, await this.freshBase(project, variables), variables);
  }

  /**
   * A detached worktree of the head of the Task's branch (`branchOf`), as committed, at a path of
   * its own; once the branch is deleted, at the tip kept then. Nothing is fetched.
   */
  async addThrowawayOfTask(
    project: Project,
    taskId: string,
    environment: ProjectEnvironment,
  ): Promise<ThrowawayWorktree> {
    const variables = this.commands.variablesFor(environment);
    await this.removeThrowaways(project, variables);
    const commit = await this.taskBranchTip(project, taskId);
    if (commit === undefined) throw new Error(`The Task has no branch in ${project.name} yet.`);
    return this.addThrowawayAt(project, { commit, fetchedFrom: undefined }, variables);
  }

  /**
   * The head of the Task's branch (`branchOf`) in the Project's repository, as committed; once the
   * branch is deleted, the tip kept then. Undefined when the repository has neither, as for a Task
   * not started yet or one of another Project.
   */
  async taskBranchTip(project: Project, taskId: string): Promise<string | undefined> {
    const branch = await this.branchOf(project, taskId);
    return (
      (await this.git.findCommit(project.path, `refs/heads/${branch}`)) ??
      (await this.git.findCommit(project.path, this.branchTipRefOf(taskId)))
    );
  }

  async removeThrowaway(
    project: Project,
    path: string,
    environment: ProjectEnvironment,
  ): Promise<void> {
    try {
      await this.git.removeWorktree(project.path, path, this.commands.variablesFor(environment));
    } finally {
      this.throwawaysInUse.delete(path);
    }
  }

  private async addThrowawayAt(
    project: Project,
    base: BaseBranch,
    variables: GitVariables,
  ): Promise<ThrowawayWorktree> {
    const path = join(
      this.projectFolder(project),
      `${THROWAWAY_PREFIX}${randomBytes(4).toString("hex")}`,
    );
    this.refuseTooLong(path);
    this.throwawaysInUse.add(path);
    try {
      await mkdir(dirname(path), { recursive: true });
      await this.git.addWorktree(
        project.path,
        { path, checkout: { kind: "detached", startPoint: base.commit } },
        variables,
      );
    } catch (error) {
      this.throwawaysInUse.delete(path);
      throw error;
    }
    return { path, base };
  }

  private async removeThrowaways(project: Project, variables: GitVariables): Promise<void> {
    const folder = this.projectFolder(project);
    const names = await readdir(folder).catch(() => []);
    for (const name of names.filter((each) => each.startsWith(THROWAWAY_PREFIX))) {
      // Another check's, still running: a Task's and the base branch's may run at once.
      if (this.throwawaysInUse.has(join(folder, name))) continue;
      await this.git.removeWorktree(project.path, join(folder, name), variables).catch((error) => {
        this.logger.warn(`A throwaway worktree stays at ${join(folder, name)}: ${String(error)}`);
      });
    }
  }

  /**
   * Runs `install` unless the worktree's record says the same install passed there last: the same
   * command, install inputs and environment, in the same place. A Project whose install command
   * isn't set has nothing to install; the record holds the command, so setting it installs next.
   */
  private async installOnce(
    project: Project,
    worktreePath: string,
    place: CommandPlace,
    environment: ProjectEnvironment,
    install: () => Promise<CommandRun>,
  ): Promise<Installation> {
    if (!isCommandSet(project.installCommand)) return { kind: "up-to-date" };
    // One at a time: a second caller reads the record the first wrote, rather than installing too.
    return this.installing.run(worktreePath, async () => {
      const record = await this.git.worktreeRecordPath(worktreePath, INSTALL_RECORD);
      const fingerprint = await installFingerprint(project, worktreePath, environment, place);
      if ((await readFile(record, "utf8").catch(() => undefined)) === fingerprint) {
        return { kind: "up-to-date" };
      }
      const run = await install();
      if (run.outcome === "passed") await writeFile(record, fingerprint);
      return { kind: "ran", run };
    });
  }

  /** Git on a Project runs with the Project's variables, as its hooks and filters run its tools. */
  private variablesOf(project: Project): GitVariables {
    return this.commands.variablesFor(project.environment);
  }

  private projectFolder(project: Project): string {
    return join(this.officeData.folder("worktrees"), project.id);
  }

  private refuseTooLong(path: string): void {
    const tooLong = this.operatingSystem.paths.lengthProblem(path, "directory");
    if (tooLong) throw new Error(`The worktree can't be made at ${path}. ${tooLong}`);
  }

  /**
   * Makes the Task's worktree. A new branch starts at the freshly fetched Initiative's branch for
   * a Task of an Initiative with a Pipeline, which refuses one that is gone (spec §5.5), and at
   * the freshly fetched base branch otherwise, with its starting change if it has one.
   */
  private async add(project: Project, taskId: string, worktree: TaskWorktree): Promise<void> {
    this.refuseTooLong(worktree.path);
    const variables = this.variablesOf(project);
    const taskBase = await this.taskBases.of(project, taskId);
    if (taskBase.kind === "publishing-task" || taskBase.kind === "pull-request") {
      const kind = taskBase.kind === "publishing-task" ? "initiative" : "pull-request";
      await this.addOnExistingBranch(project, worktree, kind, variables);
      return;
    }
    if (taskBase.kind === "publish-branch") {
      await this.addOnExistingBranch(project, worktree, "source", variables, {
        heldTaskId: this.taskBases.taskOfBranch(taskBase.source),
      });
      return;
    }
    // A branch left from a worktree removed earlier is checked out as it is.
    const checkout: WorktreeCheckout = (await this.git.hasBranch(project.path, worktree.branch))
      ? { kind: "branch", branch: worktree.branch }
      : {
          kind: "new-branch",
          branch: worktree.branch,
          startPoint: await this.startPointOf(project, taskId, variables),
        };
    if (checkout.kind === "new-branch") {
      await this.git.setRef(project.path, this.startedFromRefOf(taskId), checkout.startPoint);
    }
    await mkdir(dirname(worktree.path), { recursive: true });
    await this.git.addWorktree(project.path, { path: worktree.path, checkout }, variables);
  }

  /**
   * Makes a worktree on a branch that isn't the Task's own: a Publishing Task's on its Initiative's
   * branch itself (spec §2.3, "A Publishing Task's Publish"), a Conflict resolution Task's on the
   * branch of the pull request it resolves (spec §2.3, "Resolve conflicts"). The local branch is
   * fast-forwarded first to its copy on the base branch's remote when that is ahead, from the
   * commit it was read at, so a branch moved meanwhile stays as it is. A branch gone from here is
   * made again from the remote's copy, whatever its kind (`TaskBases.freshExistingBranch`).
   * Refused when it is on neither, and, saying where, while another worktree or the user's checkout
   * has the branch, and when it has diverged from its remote's (ExistingBranchUnusable, in the
   * words of `kind`). A Publish a branch Task's source may be the branch of a held Task
   * (`heldTaskId`), whose own worktree has it: that worktree's HEAD is detached at the same commit
   * first, its uncommitted edits kept, and given the branch back when the Task ends
   * (`reattachHeldWorktree`; spec §5.5, "A Publish a branch Task's source branch").
   */
  private async addOnExistingBranch(
    project: Project,
    worktree: TaskWorktree,
    kind: ExistingBranchKind,
    variables: GitVariables,
    { heldTaskId }: { readonly heldTaskId?: string | undefined } = {},
  ): Promise<void> {
    const { branch } = worktree;
    await this.git.exclusively(project.path, async () => {
      const fresh = await this.taskBases.freshExistingBranch(project, branch, variables, kind);
      const checkedOutIn = await this.git.worktreeOf(project.path, branch);
      if (checkedOutIn !== undefined) {
        const held =
          heldTaskId !== undefined &&
          (await this.taskOfWorktree(project, checkedOutIn)) === heldTaskId;
        if (!held) {
          throw existingBranchUnusable[kind].checkedOut(branch, checkedOutIn, project.name);
        }
        await writeFile(
          await this.git.worktreeRecordPath(checkedOutIn, HELD_BRANCH_RECORD),
          branch,
        );
        await this.git.detachHead(checkedOutIn, variables);
      }
      if (fresh.commit !== fresh.local) {
        await this.git.moveRef(project.path, `refs/heads/${branch}`, fresh.commit, fresh.local);
      }
      await mkdir(dirname(worktree.path), { recursive: true });
      await this.git.addWorktree(
        project.path,
        { path: worktree.path, checkout: { kind: "branch", branch } },
        variables,
      );
    });
  }

  private async startPointOf(
    project: Project,
    taskId: string,
    variables: GitVariables,
  ): Promise<string> {
    const taskBase = await this.taskBases.of(project, taskId);
    if (taskBase.kind === "existing-branch") {
      const { commit, branch, remote } = await this.taskBases.freshExistingBranch(
        project,
        taskBase.branch,
        variables,
        taskBase.origin,
      );
      return this.startPointOn(project, taskId, { commit, name: mergedBase(branch, remote) });
    }
    const { commit, fetchedFrom } = await this.freshBase(project, variables);
    const name = mergedBase(project.baseBranch, fetchedFrom);
    return this.startPointOn(project, taskId, { commit, name });
  }
}

async function installFingerprint(
  project: Project,
  worktreePath: string,
  environment: ProjectEnvironment,
  place: CommandPlace,
): Promise<string> {
  const inputs = await Promise.all(
    project.installInputs.map(async (input) => {
      const content = await readFile(join(worktreePath, input)).catch(() => undefined);
      return [input, content && createHash("sha256").update(content).digest("hex")];
    }),
  );
  return createHash("sha256")
    .update(
      JSON.stringify({
        version: INSTALL_RECORD_VERSION,
        command: project.installCommand,
        environment,
        inputs,
        // Left out on the host, so the records of installs made before run environments still hold.
        ...(place.kind === "host" ? {} : { place }),
      }),
    )
    .digest("hex");
}

/** The folder's path with its links resolved, as git lists worktrees; as given when it is gone. */
async function realPathOf(path: string): Promise<string> {
  return realpath(path).catch(() => resolve(path));
}

async function exists(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined)) !== undefined;
}
