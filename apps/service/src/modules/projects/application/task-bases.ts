import { Injectable } from "@nestjs/common";
import type { Project } from "../domain/project.js";
import {
  existingBranchUnusable,
  testInstanceBranchDiverged,
  testInstanceBranchNotFound,
  type ExistingBranchKind,
  type FreshInitiativeBranch,
  type TaskBase,
} from "../domain/task-base.js";
import { Git, GitCommandFailed, type GitVariables } from "../ports/git.js";

/** The prefix of a Task's own branch, `office/<task>`. */
const TASK_BRANCH_PREFIX = "office/";
/** A Task's id as a worktree's folder takes it (`Worktrees.pathOf`). */
const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;

/** What a Task's branch starts from and publishes into, by the Task's own records. */
export type TaskBaseLookup = (projectId: string, taskId: string) => Promise<TaskBase>;

/**
 * What each Task's branch starts from and publishes into (spec §5.5, "A worktree per Task"),
 * looked up by Work, which registers it as it starts: Work reads its Tasks through Projects, so
 * Projects can't ask it directly (the module template's registry).
 */
@Injectable()
export class TaskBases {
  private lookup: TaskBaseLookup | undefined;

  constructor(private readonly git: Git) {}

  register(lookup: TaskBaseLookup): void {
    this.lookup = lookup;
  }

  /**
   * The Task's base. Throws when nothing is registered: falling back to the base branch would
   * publish an Initiative's Task into it.
   */
  async of(project: Project, taskId: string): Promise<TaskBase> {
    if (!this.lookup) throw new Error("No lookup of a Task's base is registered.");
    const taskBase = await this.lookup(project.id, taskId);
    // A Target branch equal to the base branch is the default path (spec §5.5, "A worktree per Task").
    return taskBase.kind === "existing-branch" &&
      taskBase.origin === "chosen" &&
      taskBase.branch === project.baseBranch
      ? { kind: "base-branch" }
      : taskBase;
  }

  /**
   * The branch the Task's worktree holds: its own `office/<task>`; for a Publishing Task, its
   * Initiative's branch itself (spec §2.3, "A Publishing Task's Publish"); for a Conflict
   * resolution Task, the branch of the pull request it resolves, the branch of the Task that
   * opened it (`office/<that task>`, or an Initiative's branch for a Publishing Task's); for a
   * Publish a branch Task, its source branch itself.
   */
  async branchOfTask(project: Project, taskId: string): Promise<string> {
    const taskBase = await this.of(project, taskId);
    switch (taskBase.kind) {
      case "publishing-task":
        return taskBase.branch;
      case "pull-request":
        if (taskBase.taskId === taskId) throw new Error(`Task ${taskId} can't resolve itself.`);
        return this.branchOfTask(project, taskBase.taskId);
      case "publish-branch":
        return taskBase.source;
      case "base-branch":
      case "existing-branch":
        return `${TASK_BRANCH_PREFIX}${taskId}`;
    }
  }

  /**
   * The Task whose own branch `branch` is (`office/<task>`), whose worktree may hold it while a
   * Publish a branch Task publishes it; undefined for any other branch.
   */
  taskOfBranch(branch: string): string | undefined {
    if (!branch.startsWith(TASK_BRANCH_PREFIX)) return undefined;
    const taskId = branch.slice(TASK_BRANCH_PREFIX.length);
    return TASK_ID.test(taskId) ? taskId : undefined;
  }

  /**
   * The newest commit of the Initiative's branch `branch` known here, without fetching: its local
   * branch, or its copy last fetched from the base branch's remote when that holds the local one.
   * Undefined when neither is here.
   */
  async knownInitiativeBranch(project: Project, branch: string): Promise<string | undefined> {
    const local = await this.git.findCommit(project.path, `refs/heads/${branch}`);
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    const fetched =
      upstream &&
      (await this.git.findCommit(project.path, `refs/remotes/${upstream.remote}/${branch}`));
    if (!fetched) return local;
    if (local === undefined || (await this.git.contains(project.path, fetched, local)))
      return fetched;
    return local;
  }

  /**
   * The Initiative's branch `branch` with its copy on the base branch's remote fetched, when the
   * base branch tracks one and the remote has it; a branch only on the remote is made locally.
   * Refused (InitiativeBranchUnusable) when it is on neither, or the two have diverged; never
   * merged here.
   */
  freshInitiativeBranch(
    project: Project,
    branch: string,
    variables: GitVariables,
  ): Promise<FreshInitiativeBranch> {
    return this.freshExistingBranch(project, branch, variables, "initiative");
  }

  /**
   * The tip of any branch for a test instance's checkout (spec §5.5, "A test instance's
   * checkout"): its copy on the base branch's remote fetched when the remote has it, else the
   * local branch, and the newer of the two when both are here, so an Initiative's branch with
   * Tasks landed here but not pushed runs them. Refused (ExistingBranchUnusable) when neither has
   * it, or the two have diverged.
   */
  async freshBranchTip(project: Project, branch: string, variables: GitVariables): Promise<string> {
    const local = await this.git.findCommit(project.path, `refs/heads/${branch}`);
    const fetched = await this.fetchedFromRemote(project, branch, variables);
    if (fetched === undefined) {
      if (local === undefined) throw testInstanceBranchNotFound(branch, project.name);
      return local;
    }
    const { commit, remote } = fetched;
    if (local === undefined || (await this.git.contains(project.path, commit, local)))
      return commit;
    if (await this.git.contains(project.path, local, commit)) return local;
    throw testInstanceBranchDiverged(branch, remote, project.name);
  }

  /** `branch` fetched from the base branch's remote; undefined with no remote or none there. */
  private async fetchedFromRemote(
    project: Project,
    branch: string,
    variables: GitVariables,
  ): Promise<{ readonly commit: string; readonly remote: string } | undefined> {
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    if (!upstream) return undefined;
    const remote = { remote: upstream.remote, branch };
    if (!(await this.git.remoteHasBranch(project.path, remote, variables))) return undefined;
    return { commit: await this.git.fetch(project.path, remote, variables), remote: remote.remote };
  }

  /**
   * A branch that isn't a Task's own (an Initiative's, or a pull request's), with its copy on the
   * base branch's remote fetched as `freshInitiativeBranch` does. A branch only on the remote is
   * made locally at its fetched copy; it is gone only when neither the Project nor the remote has
   * it. Refused in the words of `kind` (ExistingBranchUnusable) when it is gone or the two have
   * diverged.
   */
  async freshExistingBranch(
    project: Project,
    branch: string,
    variables: GitVariables,
    kind: ExistingBranchKind,
  ): Promise<FreshInitiativeBranch> {
    const unusable = existingBranchUnusable[kind];
    const local = await this.git.findCommit(project.path, `refs/heads/${branch}`);
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    if (!upstream) {
      if (local === undefined) throw unusable.gone(branch, project.name);
      return { branch, commit: local, local, remote: undefined };
    }
    const remote = { remote: upstream.remote, branch };
    if (!(await this.git.remoteHasBranch(project.path, remote, variables))) {
      if (local === undefined) throw unusable.gone(branch, project.name);
      return { branch, commit: local, local, remote };
    }
    const fetched = await this.git.fetch(project.path, remote, variables);
    const known = local ?? (await this.madeLocally(project, branch, fetched));
    if (await this.git.contains(project.path, fetched, known)) {
      return { branch, commit: fetched, local: known, remote };
    }
    if (await this.git.contains(project.path, known, fetched)) {
      return { branch, commit: known, local: known, remote };
    }
    throw unusable.diverged(branch, upstream.remote, project.name);
  }

  /**
   * Makes the local `branch` at `commit` and answers its commit: `commit`, or the one another
   * caller made it at meanwhile (two Tasks starting on the same branch only on the remote).
   */
  private async madeLocally(project: Project, branch: string, commit: string): Promise<string> {
    const ref = `refs/heads/${branch}`;
    try {
      await this.git.createRef(project.path, ref, commit);
      return commit;
    } catch (error) {
      if (!(error instanceof GitCommandFailed)) throw error;
      const madeMeanwhile = await this.git.findCommit(project.path, ref);
      if (madeMeanwhile === undefined) throw error;
      return madeMeanwhile;
    }
  }
}
