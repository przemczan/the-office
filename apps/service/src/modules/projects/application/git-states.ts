import { stat } from "node:fs/promises";
import { Injectable } from "@nestjs/common";
import { OfficeDataDirectory } from "../../../platform/office-data/office-data-directory.js";
import type { OfficeDataFolder } from "../../../platform/office-data/office-data-directory.js";
import {
  AHEAD_SUBJECTS_LIMIT,
  UNCOMMITTED_PATHS_LIMIT,
  type AheadBehind,
  type BranchGitStateRead,
  type BranchState,
  type CheckoutKind,
  type CheckoutPlace,
  type KeptRef,
  type OwnCheckoutState,
  type ProjectGitStateRead,
  type RepositoryRead,
  type RepositoryWorktree,
  type TargetStanding,
  type TaskGitStateRead,
  type UncommittedPaths,
  type WorktreeHead,
  type WorktreeLine,
  type WorktreeState,
} from "../domain/git-state.js";
import type { Project } from "../domain/project.js";
import type { TaskBase } from "../domain/task-base.js";
import { Git, GitCommandFailed, type GitVariables } from "../ports/git.js";
import { isInside, realPathOf } from "./folder-paths.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { ProjectService } from "./project-service.js";
import { TaskBases } from "./task-bases.js";
import { Worktrees } from "./worktrees.js";

/** Whether a read fetches the base branch's remote first. */
export interface GitStateReadOptions {
  readonly fetch: boolean;
}

/** The refs The Office keeps for Tasks: `refs/office/<kind>/<task id>…`. */
const KEPT_REFS_PREFIX = "refs/office/";

/** The Office data folders a checkout of a Project's repository is told by, in the order asked. */
const PLACES: readonly (readonly [OfficeDataFolder, CheckoutKind])[] = [
  ["worktrees", "throwaway"],
  ["bases", "base-checkout"],
  ["initiative-bases", "initiative-base-checkout"],
  ["test-instances", "test-instance-checkout"],
  ["action-runs", "action-run-checkout"],
];

/** The repository as a read began: its lock, and the base branch's remote once fetched. */
interface ReadStart extends RepositoryRead {
  readonly project: Project;
  readonly variables: GitVariables;
  /** The base branch's upstream remote; undefined when it tracks none. */
  readonly remote: string | undefined;
}

/**
 * Reads a Task's, an Initiative's branch's or a Project's git state (spec §5.5, "Git state by
 * Office tools"): git only. A read takes no repository lock, so it answers while work holds it,
 * saying so; it changes nothing but the remote-tracking refs an asked-for fetch updates.
 */
@Injectable()
export class GitStates {
  constructor(
    private readonly projects: ProjectService,
    private readonly git: Git,
    private readonly worktrees: Worktrees,
    private readonly commands: ProjectCommandRunner,
    private readonly taskBases: TaskBases,
    private readonly officeData: OfficeDataDirectory,
  ) {}

  /** The Task's branch against its Target branch, its worktree and the refs kept for it. */
  async ofTask(
    projectId: string,
    taskId: string,
    options: GitStateReadOptions,
  ): Promise<TaskGitStateRead> {
    const start = await this.begin(projectId, options);
    const { project } = start;
    const [branch, taskBase] = await Promise.all([
      this.worktrees.branchOf(project, taskId),
      this.taskBases.of(project, taskId),
    ]);
    return {
      ...repositoryRead(start),
      branch: await this.branchState(start, branch, targetOf(project, taskBase)),
      worktree: await this.worktreeOf(start, taskId),
      keptRefs: await this.keptRefsOf(project, taskId),
    };
  }

  /** An Initiative's branch in the Project, against the base branch. */
  async ofBranch(
    projectId: string,
    branch: string,
    options: GitStateReadOptions,
  ): Promise<BranchGitStateRead> {
    const start = await this.begin(projectId, options);
    return {
      ...repositoryRead(start),
      branch: await this.branchState(start, branch, start.project.baseBranch),
    };
  }

  /** The Task's worktree in one line; null when it has none. */
  async worktreeLineOf(projectId: string, taskId: string): Promise<WorktreeLine | null> {
    const project = await this.projects.read(projectId);
    if (!(await this.worktrees.exists(project, taskId))) return null;
    const folder = this.worktrees.pathOf(project, taskId);
    const variables = this.commands.variablesFor(project.environment);
    const [head, paths] = await Promise.all([
      this.headOf(folder),
      this.git.uncommittedPathsUnder(folder, ".", variables),
    ]);
    return { folder, head, uncommittedCount: paths.length };
  }

  /** The base branch, the Project's own checkout and every other worktree of the repository. */
  async ofProject(projectId: string, options: GitStateReadOptions): Promise<ProjectGitStateRead> {
    const start = await this.begin(projectId, options);
    const { project, variables } = start;
    const ownFolder = await realPathOf(project.path);
    const worktrees: RepositoryWorktree[] = [];
    for (const listed of await this.git.worktrees(project.path)) {
      const folder = await realPathOf(listed.folder);
      // A worktree whose folder is gone is git's to prune; one without commits has no HEAD.
      if (folder === ownFolder || listed.commit === undefined || !(await exists(folder))) continue;
      const paths = await this.git.uncommittedPathsUnder(folder, ".", variables);
      worktrees.push({
        folder,
        head: { commit: listed.commit, branch: listed.branch ?? null },
        uncommittedCount: paths.length,
        place: await this.placeOf(project, folder),
      });
    }
    return {
      ...repositoryRead(start),
      baseBranch: await this.branchState(start, project.baseBranch, null),
      ownCheckout: await this.ownCheckoutOf(project, ownFolder, variables),
      worktrees,
    };
  }

  /** What the folder, a checkout of the Project's repository, is, by where it is. */
  async placeOf(project: Project, folder: string): Promise<CheckoutPlace> {
    const [real, own] = await Promise.all([realPathOf(folder), realPathOf(project.path)]);
    const place = (kind: CheckoutKind, taskId: string | null = null): CheckoutPlace => ({
      folder: real,
      kind,
      taskId,
    });
    if (real === own) {
      const repositories = await realPathOf(this.officeData.folder("repositories"));
      return place(isInside(repositories, real) ? "office-clone" : "own-checkout");
    }
    const taskId = await this.worktrees.taskOfWorktree(project, real);
    if (taskId !== undefined) return place("task-worktree", taskId);
    // Before "worktrees", which holds them.
    if (isInside(await realPathOf(this.officeData.experimentWorktrees()), real)) {
      return place("experiment-worktree");
    }
    for (const [name, kind] of PLACES) {
      if (isInside(await realPathOf(this.officeData.folder(name)), real)) return place(kind);
    }
    return place("elsewhere");
  }

  /** The Project, its lock as the read begins, then the fetch when asked. */
  private async begin(projectId: string, options: GitStateReadOptions): Promise<ReadStart> {
    const project = await this.projects.read(projectId);
    // First, so it tells what held the repository before this read's own fetch could take it.
    const lockHeld = await this.git.isLocked(project.path);
    const variables = this.commands.variablesFor(project.environment);
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    let fetchProblem: string | null = null;
    if (options.fetch && upstream !== undefined) {
      try {
        await this.git.fetchRemote(project.path, upstream.remote, variables);
      } catch (error) {
        if (!(error instanceof GitCommandFailed)) throw error;
        fetchProblem = error.detail;
      }
    }
    return { project, variables, remote: upstream?.remote, lockHeld, fetchProblem };
  }

  /** `branch`'s copies, how it stands to them and to `target`, and where it is checked out. */
  private async branchState(
    { project, remote }: ReadStart,
    name: string,
    target: string | null,
  ): Promise<BranchState> {
    const path = project.path;
    const [local, remoteCommit, checkouts] = await Promise.all([
      this.git.findCommit(path, `refs/heads/${name}`),
      remote === undefined
        ? undefined
        : this.git.findCommit(path, `refs/remotes/${remote}/${name}`),
      this.git.checkedOutBranches(path),
    ]);
    const tip = local ?? remoteCommit;
    const checkedOutFolder = checkouts.get(name);
    return {
      name,
      local: local ?? null,
      remote:
        remote === undefined || remoteCommit === undefined
          ? null
          : { name: `${remote}/${name}`, commit: remoteCommit },
      toRemote:
        local === undefined || remoteCommit === undefined
          ? null
          : await this.aheadBehind(path, local, remoteCommit),
      target:
        target === null || tip === undefined
          ? null
          : await this.targetStanding(path, remote, tip, target),
      checkedOutIn:
        checkedOutFolder === undefined ? null : await this.placeOf(project, checkedOutFolder),
    };
  }

  /** How `tip` stands to `target`'s remote copy, else its local branch; null when it has neither. */
  private async targetStanding(
    path: string,
    remote: string | undefined,
    tip: string,
    target: string,
  ): Promise<TargetStanding | null> {
    const commit =
      (remote === undefined
        ? undefined
        : await this.git.findCommit(path, `refs/remotes/${remote}/${target}`)) ??
      (await this.git.findCommit(path, `refs/heads/${target}`));
    if (commit === undefined) return null;
    const [ahead, behind] = await Promise.all([
      this.git.commitsNotIn(path, tip, [commit], AHEAD_SUBJECTS_LIMIT),
      this.git.commitsNotIn(path, commit, [tip], 0),
    ]);
    return {
      name: target,
      commit,
      ahead: ahead.count,
      behind: behind.count,
      aheadSubjects: ahead.subjects.slice(0, AHEAD_SUBJECTS_LIMIT),
    };
  }

  private async aheadBehind(path: string, tip: string, other: string): Promise<AheadBehind> {
    const [ahead, behind] = await Promise.all([
      this.git.commitsNotIn(path, tip, [other], 0),
      this.git.commitsNotIn(path, other, [tip], 0),
    ]);
    return { ahead: ahead.count, behind: behind.count };
  }

  private async worktreeOf(
    { project, variables }: ReadStart,
    taskId: string,
  ): Promise<WorktreeState | null> {
    if (!(await this.worktrees.exists(project, taskId))) return null;
    const folder = this.worktrees.pathOf(project, taskId);
    const [head, uncommitted] = await Promise.all([
      this.headOf(folder),
      this.uncommittedOf(folder, variables),
    ]);
    return { folder, head, uncommitted };
  }

  /** The Project's own checkout; null when git can't read it as a working tree. */
  private async ownCheckoutOf(
    project: Project,
    folder: string,
    variables: GitVariables,
  ): Promise<OwnCheckoutState | null> {
    try {
      const [head, uncommitted, place] = await Promise.all([
        this.headOf(folder),
        this.uncommittedOf(folder, variables),
        this.placeOf(project, folder),
      ]);
      const kind = place.kind === "office-clone" ? "office-clone" : "own-checkout";
      return { folder, head, uncommitted, kind };
    } catch (error) {
      if (error instanceof GitCommandFailed) return null;
      throw error;
    }
  }

  private async headOf(folder: string): Promise<WorktreeHead> {
    const head = await this.git.head(folder);
    return { commit: head.commit, branch: head.branch ?? null };
  }

  private async uncommittedOf(folder: string, variables: GitVariables): Promise<UncommittedPaths> {
    const paths = await this.git.uncommittedPathsUnder(folder, ".", variables);
    return { paths: paths.slice(0, UNCOMMITTED_PATHS_LIMIT), count: paths.length };
  }

  /** The refs under `refs/office/` naming the Task as a whole segment, by ref name. */
  private async keptRefsOf(project: Project, taskId: string): Promise<readonly KeptRef[]> {
    const refs = await this.git.refsUnder(project.path, KEPT_REFS_PREFIX);
    return refs.flatMap(({ ref, commit }) => {
      const segments = ref.slice(KEPT_REFS_PREFIX.length).split("/");
      const at = segments.indexOf(taskId);
      return at < 1 ? [] : [{ ref, kind: segments.slice(0, at).join("/"), commit }];
    });
  }
}

/** The branch a Task's branch publishes into. */
function targetOf(project: Project, taskBase: TaskBase): string {
  switch (taskBase.kind) {
    case "existing-branch":
      return taskBase.branch;
    case "publish-branch":
      return taskBase.target;
    case "base-branch":
    case "publishing-task":
    case "pull-request":
      return project.baseBranch;
  }
}

function repositoryRead({ lockHeld, fetchProblem }: RepositoryRead): RepositoryRead {
  return { lockHeld, fetchProblem };
}

async function exists(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined)) !== undefined;
}
