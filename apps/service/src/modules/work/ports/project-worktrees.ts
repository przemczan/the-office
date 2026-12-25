/** A Task's worktree, as a session on the Task works in it. */
export interface TaskWorktree {
  readonly path: string;
  readonly branch: string;
  /** The Project's command environment. */
  readonly environment: Readonly<Record<string, string>>;
  /** Where an Agent writes its screenshots, relative to the worktree with "/" between folders. */
  readonly screenshotsFolder: string;
}

/** Where a Task's branch is checked out, if anywhere. */
export interface TaskBranchCheckout {
  /** The branch the Task's worktree holds. */
  readonly branch: string;
  /** The folder of the worktree that has it checked out, the user's own checkout among them. */
  readonly checkedOutIn: string | undefined;
  /** Whether that folder is the Task's own worktree. */
  readonly inTasksOwnWorktree: boolean;
}

/** The Tasks' worktrees, which the Projects module keeps; the composition root binds it. */
export abstract class ProjectWorktrees {
  /**
   * The Task's worktree, made the first time on a branch of its own at the freshly fetched base
   * branch (spec §5.5).
   */
  abstract open(projectId: string, taskId: string): Promise<TaskWorktree>;

  /** Removes the Task's worktree with whatever it holds; its branch stays. */
  abstract removeWorktree(projectId: string, taskId: string): Promise<void>;

  /** Where the Task's worktree is, without running git. */
  abstract find(projectId: string, taskId: string): Promise<TaskWorktree>;

  /** Whether the Task has a worktree in the Project: its folder is there. Runs no git. */
  abstract exists(projectId: string, taskId: string): Promise<boolean>;

  /** Which branch the Task's worktree holds, and where that branch is checked out, if anywhere. */
  abstract checkoutOfBranch(projectId: string, taskId: string): Promise<TaskBranchCheckout>;

  /**
   * Rebuilds the Task's branch from its freshly fetched Target branch after the user changed it,
   * its old head kept under the local ref `keptRef`; refused, with why, while its worktree has
   * changes not committed, or when the Target branch is gone or has diverged from its remote's.
   */
  abstract rebuildOnTargetBranch(
    projectId: string,
    taskId: string,
    keptRef: string,
  ): Promise<{ readonly kind: "rebuilt" } | { readonly kind: "refused"; readonly reason: string }>;

  /**
   * The Project's branches a Task could take as its Target branch, as known in its repository, or
   * with `fetch` once its remote is fetched: each name once; `localOnly` marks one the remote
   * doesn't have, `fetchProblem` says why the remote couldn't be fetched.
   */
  abstract branchChoices(
    projectId: string,
    options: { readonly fetch: boolean },
  ): Promise<{
    readonly baseBranch: string;
    readonly branches: readonly { readonly name: string; readonly localOnly: boolean }[];
    readonly fetchProblem: string | undefined;
  }>;

  /**
   * Gives a held Task's worktree back its branch when a Publish a branch Task detached it from it
   * and has ended; answers why it stays detached, undefined when it holds its branch.
   */
  abstract reattachHeldWorktree(projectId: string, taskId: string): Promise<string | undefined>;

  /** A few lines of what the Task's commits changed; undefined while they change nothing. */
  abstract changesSoFar(projectId: string, taskId: string): Promise<string | undefined>;
}
