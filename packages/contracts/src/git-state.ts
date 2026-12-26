import { z } from "zod";
import { initiativeStateSchema, taskStateSchema } from "./work-states.js";

/**
 * A Task's, an Initiative's or a Project's git state, as The Office reads it (spec §5.5, "Git state
 * by Office tools"): what `read_git_state` and the `GET …/git-state` routes answer. Commits are
 * full ids and paths exact, so an operation can take them as the state it expects.
 */

/** The most uncommitted paths a worktree's read lists; `count` says how many there are. */
export const GIT_STATE_UNCOMMITTED_PATHS_LIMIT = 500;

/** The most subjects of a branch's commits its Target branch lacks a read names. */
export const GIT_STATE_AHEAD_SUBJECTS_LIMIT = 5;

/** `?fetch=true` fetches the base branch's remote first, changing only remote-tracking refs. */
export const gitStateQuerySchema = z.object({
  fetch: z
    .enum(["true", "false"])
    .optional()
    .transform((fetch) => fetch === "true"),
});
export type GitStateQuery = z.infer<typeof gitStateQuerySchema>;

/** What a folder that has a branch checked out, or is a worktree of the repository, is. */
export const checkoutKindSchema = z.enum([
  "task-worktree",
  "throwaway",
  "experiment-worktree",
  "base-checkout",
  "initiative-base-checkout",
  "test-instance-checkout",
  "action-run-checkout",
  "office-clone",
  "own-checkout",
  "elsewhere",
]);
export type CheckoutKind = z.infer<typeof checkoutKindSchema>;

export const checkoutPlaceSchema = z.object({
  folder: z.string(),
  kind: checkoutKindSchema,
  /** The Task whose worktree it is; null for every other kind. */
  taskId: z.string().nullable(),
});
export type CheckoutPlace = z.infer<typeof checkoutPlaceSchema>;

export const aheadBehindSchema = z.object({
  /** Commits the branch has that the other lacks. */
  ahead: z.number().int().nonnegative(),
  /** Commits the other has that the branch lacks. */
  behind: z.number().int().nonnegative(),
});
export type AheadBehind = z.infer<typeof aheadBehindSchema>;

/** A branch's two copies and how it stands to its remote copy and its Target branch. */
export const branchStateSchema = z.object({
  name: z.string(),
  /** The local branch's commit; null when there is no local branch (not yet made, or deleted). */
  local: z.string().nullable(),
  /** Its remote-tracking copy on the base branch's remote; null when none is known here. */
  remote: z.object({ name: z.string(), commit: z.string() }).nullable(),
  /** The local branch against its remote copy; null unless both are here. */
  toRemote: aheadBehindSchema.nullable(),
  /**
   * The branch against the branch it publishes into, its remote copy when it has one; null for the
   * base branch itself, or when either side is missing.
   */
  target: aheadBehindSchema
    .extend({
      name: z.string(),
      commit: z.string(),
      /** The newest subjects of the commits counted `ahead`, newest first, at most 5. */
      aheadSubjects: z.array(z.string()),
    })
    .nullable(),
  /** Where the local branch is checked out; null when nowhere. */
  checkedOutIn: checkoutPlaceSchema.nullable(),
});
export type BranchState = z.infer<typeof branchStateSchema>;

export const worktreeHeadSchema = z.object({
  commit: z.string(),
  /** Null when HEAD is detached. */
  branch: z.string().nullable(),
});
export type WorktreeHead = z.infer<typeof worktreeHeadSchema>;

export const uncommittedPathsSchema = z.object({
  /** Staged, unstaged and untracked paths git doesn't ignore, at most 500, relative to the folder. */
  paths: z.array(z.string()),
  count: z.number().int().nonnegative(),
});
export type UncommittedPaths = z.infer<typeof uncommittedPathsSchema>;

export const worktreeStateSchema = z.object({
  folder: z.string(),
  head: worktreeHeadSchema,
  uncommitted: uncommittedPathsSchema,
});
export type WorktreeState = z.infer<typeof worktreeStateSchema>;

/** A ref The Office keeps for a Task (`refs/office/<kind>/<task id>…`). */
export const keptRefSchema = z.object({
  ref: z.string(),
  /** Its kind: `started-over`, `published`, `landed`, `moved-to`, `branch-tip` and the like. */
  kind: z.string(),
  commit: z.string(),
});
export type KeptRef = z.infer<typeof keptRefSchema>;

/** A Task's Stage run that hasn't ended. */
export const stageRunNowSchema = z.object({
  number: z.number().int().positive(),
  stageName: z.string(),
  /** Whether the Task is In progress, rather than waiting on someone with the run open. */
  running: z.boolean(),
});
export type StageRunNow = z.infer<typeof stageRunNowSchema>;

/** A Task as a git state names it. */
export const gitStateTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  state: taskStateSchema,
  /** Null while no Stage run is open. */
  stageRun: stageRunNowSchema.nullable(),
});
export type GitStateTask = z.infer<typeof gitStateTaskSchema>;

export const gitStateProjectSchema = z.object({ id: z.string(), name: z.string() });

/** What every read says of the repository it read. */
const repositoryReadShape = {
  project: gitStateProjectSchema,
  /** Whether work holds or waits for the repository's lock now; who holds it isn't known. */
  lockHeld: z.boolean(),
  /** git's words when `fetch` failed, the rest read from what is known here; null otherwise. */
  fetchProblem: z.string().nullable(),
};

export const taskGitStateSchema = z.object({
  task: gitStateTaskSchema,
  ...repositoryReadShape,
  branch: branchStateSchema,
  /** Null when the Task has no worktree. */
  worktree: worktreeStateSchema.nullable(),
  keptRefs: z.array(keptRefSchema),
});
export type TaskGitState = z.infer<typeof taskGitStateSchema>;

/** A worktree in one line: its HEAD and how many paths are uncommitted, not which. */
export const worktreeLineSchema = z.object({
  folder: z.string(),
  head: worktreeHeadSchema,
  uncommittedCount: z.number().int().nonnegative(),
});
export type WorktreeLine = z.infer<typeof worktreeLineSchema>;

export const initiativeTaskGitStateSchema = gitStateTaskSchema.extend({
  /** Null when the Task has no worktree. */
  worktree: worktreeLineSchema.nullable(),
});
export type InitiativeTaskGitState = z.infer<typeof initiativeTaskGitStateSchema>;

export const initiativeProjectGitStateSchema = z.object({
  ...repositoryReadShape,
  /** The Initiative's branch in the Project; null while the Initiative has no Pipeline there. */
  branch: branchStateSchema.nullable(),
  tasks: z.array(initiativeTaskGitStateSchema),
});
export type InitiativeProjectGitState = z.infer<typeof initiativeProjectGitStateSchema>;

export const initiativeGitStateSchema = z.object({
  initiative: z.object({ id: z.string(), title: z.string(), state: initiativeStateSchema }),
  /** One per Project the Initiative spans. */
  projects: z.array(initiativeProjectGitStateSchema),
});
export type InitiativeGitState = z.infer<typeof initiativeGitStateSchema>;

/** The Project's own checkout: The Office's own clone, or the user's own checkout. */
export const ownCheckoutSchema = worktreeStateSchema.extend({
  kind: z.enum(["office-clone", "own-checkout"]),
});
export type OwnCheckout = z.infer<typeof ownCheckoutSchema>;

/** One worktree of the repository, named by what it is. */
export const repositoryWorktreeSchema = z.object({
  place: checkoutPlaceSchema,
  head: worktreeHeadSchema,
  uncommittedCount: z.number().int().nonnegative(),
  /** The Task whose worktree it is; null for every other kind, or a Task The Office doesn't know. */
  task: gitStateTaskSchema.nullable(),
});
export type RepositoryWorktree = z.infer<typeof repositoryWorktreeSchema>;

export const projectGitStateSchema = z.object({
  ...repositoryReadShape,
  /** The base branch, as for a Task's branch, with no Target branch. */
  baseBranch: branchStateSchema,
  /** Null when the Project's folder is no working tree git can read. */
  ownCheckout: ownCheckoutSchema.nullable(),
  /** Every other worktree of the repository (`git worktree list`). */
  worktrees: z.array(repositoryWorktreeSchema),
});
export type ProjectGitState = z.infer<typeof projectGitStateSchema>;
