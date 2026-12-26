/**
 * A Task's, an Initiative's branch's or a Project's git state, as The Office reads it (spec §5.5,
 * "Git state by Office tools"): git only, without what Work knows of Tasks. Commits are full ids
 * and paths exact, so an operation can take them as the state it expects.
 */

/** The most uncommitted paths a worktree's read lists; `count` says how many there are. */
export const UNCOMMITTED_PATHS_LIMIT = 500;

/** The most subjects of a branch's commits its Target branch lacks a read names. */
export const AHEAD_SUBJECTS_LIMIT = 5;

/** What a folder that is a worktree of the repository, or has one of its branches checked out, is. */
export type CheckoutKind =
  /** A Task's worktree, `<office-data>/worktrees/<project>/<task id>`. */
  | "task-worktree"
  /** A throwaway worktree, such as the environment check's, `worktrees/<project>/_…`. */
  | "throwaway"
  /** An Experiment's worktree, under `worktrees/experiments/`: its tries are made in it. */
  | "experiment-worktree"
  /** A Project's base branch checked out read-only, under `bases/`. */
  | "base-checkout"
  /** An Initiative's branch checked out read-only, under `initiative-bases/`. */
  | "initiative-base-checkout"
  | "test-instance-checkout"
  | "action-run-checkout"
  /** The Project's own checkout when The Office cloned it, under `repositories/`. */
  | "office-clone"
  /** The Project's own checkout when the user added it by its folder. */
  | "own-checkout"
  | "elsewhere";

export interface CheckoutPlace {
  /** Its real path. */
  readonly folder: string;
  readonly kind: CheckoutKind;
  /** The Task whose worktree it is; null for every other kind. */
  readonly taskId: string | null;
}

export interface AheadBehind {
  /** Commits the branch has that the other lacks. */
  readonly ahead: number;
  /** Commits the other has that the branch lacks. */
  readonly behind: number;
}

/** A branch the read branch publishes into, and how the read branch stands to it. */
export interface TargetStanding extends AheadBehind {
  /** The local branch's name; the commit compared is its remote copy's when it has one. */
  readonly name: string;
  readonly commit: string;
  /** The newest subjects of the commits counted `ahead`, newest first, at most 5. */
  readonly aheadSubjects: readonly string[];
}

/** A branch's two copies and how it stands to its remote copy and its Target branch. */
export interface BranchState {
  readonly name: string;
  /** The local branch's commit; null when there is no local branch. */
  readonly local: string | null;
  /** Its remote-tracking copy on the base branch's remote; null when none is known here. */
  readonly remote: { readonly name: string; readonly commit: string } | null;
  /** The local branch against its remote copy; null unless both are here. */
  readonly toRemote: AheadBehind | null;
  /** Null for the base branch itself, or when either side is missing. */
  readonly target: TargetStanding | null;
  /** Where the local branch is checked out; null when nowhere. */
  readonly checkedOutIn: CheckoutPlace | null;
}

export interface WorktreeHead {
  readonly commit: string;
  /** Null when HEAD is detached. */
  readonly branch: string | null;
}

export interface UncommittedPaths {
  /** Staged, unstaged and untracked paths git doesn't ignore, at most 500, relative to the folder. */
  readonly paths: readonly string[];
  readonly count: number;
}

export interface WorktreeState {
  readonly folder: string;
  readonly head: WorktreeHead;
  readonly uncommitted: UncommittedPaths;
}

/** A worktree in one line: its HEAD and how many paths are uncommitted, not which. */
export interface WorktreeLine {
  readonly folder: string;
  readonly head: WorktreeHead;
  readonly uncommittedCount: number;
}

/** A ref The Office keeps for a Task (`refs/office/<kind>/<task id>…`). */
export interface KeptRef {
  readonly ref: string;
  /** Its kind, the ref's part after `refs/office/`: `started-over`, `landed` and the like. */
  readonly kind: string;
  readonly commit: string;
}

/** What every read says of the repository it read. */
export interface RepositoryRead {
  /** Whether work holds or waits for the repository's lock as the read began. */
  readonly lockHeld: boolean;
  /** git's words when the asked-for fetch failed; null when none was asked or it worked. */
  readonly fetchProblem: string | null;
}

export interface TaskGitStateRead extends RepositoryRead {
  readonly branch: BranchState;
  /** Null when the Task has no worktree. */
  readonly worktree: WorktreeState | null;
  readonly keptRefs: readonly KeptRef[];
}

/** An Initiative's branch in a Project, against the base branch. */
export interface BranchGitStateRead extends RepositoryRead {
  readonly branch: BranchState;
}

/** One worktree of the repository, named by what it is. */
export interface RepositoryWorktree extends WorktreeLine {
  readonly place: CheckoutPlace;
}

/** The Project's own checkout: The Office's own clone, or the user's own checkout. */
export interface OwnCheckoutState extends WorktreeState {
  readonly kind: "office-clone" | "own-checkout";
}

export interface ProjectGitStateRead extends RepositoryRead {
  /** The base branch, with no Target branch. */
  readonly baseBranch: BranchState;
  /** Null when the Project's folder is no working tree git can read. */
  readonly ownCheckout: OwnCheckoutState | null;
  /** Every worktree of the repository but the Project's own checkout, in git's order. */
  readonly worktrees: readonly RepositoryWorktree[];
}
