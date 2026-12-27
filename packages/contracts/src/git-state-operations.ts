import { z } from "zod";
import { officeAction } from "./office-actions.js";

/**
 * The git-state operations (spec §5.5, "Git-state operations"): five bounded moves in one Project's
 * repository, each an Office action in Work's area whose route and tool answer the operation's
 * record. Each takes the state `read_git_state` read, exactly, and is judged afresh against it.
 */

/** The most uncommitted paths a discard takes, so its approval card can list every one. */
export const DISCARD_PATHS_LIMIT = 500;

/** A full commit id, as `read_git_state` gives it. */
export const commitSchema = z
  .string()
  .regex(/^[0-9a-f]{40}$/, "A commit is its full id: 40 hexadecimal characters.");

/** Every uncommitted path a discard drops, exactly as read. */
export const pathsSchema = z.array(z.string().min(1)).min(1).max(DISCARD_PATHS_LIMIT);

/** Why the operation is made, kept on its record. */
export const whySchema = z.string().trim().min(1, "Say why the operation is made.");

export const gitStateOperationKindSchema = z.enum([
  "release-worktree",
  "discard-task-changes",
  "discard-clone-changes",
  "fast-forward-branch",
  "detach-office-clone",
]);
export type GitStateOperationKind = z.infer<typeof gitStateOperationKindSchema>;

/** Who made an operation: ids and keys, never names. */
export const gitStateMadeBySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user"), userId: z.string() }),
  z.object({
    kind: z.literal("person"),
    roleKey: z.string(),
    /** The Task whose Thread the person acted from; none from a chat. */
    taskId: z.string().optional(),
    threadId: z.string().optional(),
    stageRunId: z.string().optional(),
  }),
]);
export type GitStateMadeBy = z.infer<typeof gitStateMadeBySchema>;

/** The git state an operation acted on, before or after. */
export const gitStateSnapshotSchema = z.object({
  /** A checkout's HEAD, or for a fast-forward the branch's tip. */
  head: z.string().nullable(),
  /** The branch checked out (null when detached) or moved. */
  branch: z.string().nullable(),
  /** A discard's paths: listed before, dropped after. */
  paths: z.array(z.string()).optional(),
});
export type GitStateSnapshot = z.infer<typeof gitStateSnapshotSchema>;

/** One recorded git-state operation, as its route answers it and a later read lists it. */
export const gitStateOperationSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  /** The Task, for a Task's operation. */
  taskId: z.string().nullable(),
  operation: gitStateOperationKindSchema,
  /** The folder it acted in; null for a ref moved where nothing has it checked out. */
  folder: z.string().nullable(),
  branch: z.string().nullable(),
  why: z.string(),
  madeBy: gitStateMadeBySchema,
  /** The user who asked, by id. */
  askedBy: z.string().nullable(),
  /** The user who allowed the held call, by id, or the Consultant by their Role's key. */
  allowedBy: z.string().nullable(),
  before: gitStateSnapshotSchema,
  after: gitStateSnapshotSchema.nullable(),
  /** `failed` carries git's words in `detail`. */
  outcome: z.enum(["started", "done", "failed", "interrupted"]),
  detail: z.string().nullable(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
});
export type GitStateOperation = z.infer<typeof gitStateOperationSchema>;

/**
 * A recorded operation as the Project page lists it, with its users' names resolved as it is read
 * (the record keeps ids alone). A person is named by their Role (`madeBy.roleKey`), as Roles name
 * them now.
 */
export const namedGitStateOperationSchema = gitStateOperationSchema.extend({
  /** The user's name for a user's operation, or "a former user"; null for a person's. */
  madeByName: z.string().nullable(),
  /** The name of the user who asked, or "a former user"; null when nobody is recorded. */
  askedByName: z.string().nullable(),
  /**
   * The name of the user who allowed the held call, or "a former user"; null when nobody allowed it
   * (it was Allowed by their Authority) or a Consultant did, whose Role key `allowedBy` is.
   */
  allowedByName: z.string().nullable(),
});
export type NamedGitStateOperation = z.infer<typeof namedGitStateOperationSchema>;

/** The Project's operations, at most this many, newest first. */
export const GIT_STATE_OPERATIONS_SHOWN = 20;

/** GET /projects/:id/git-state-operations: the Project's newest operations, newest first. */
export const gitStateOperationsSchema = z.object({
  operations: z.array(namedGitStateOperationSchema),
});
export type GitStateOperations = z.infer<typeof gitStateOperationsSchema>;

const taskIdInput = z.uuid().describe("The id of the Task.");
const projectIdInput = z.string().min(1).describe("The id of the Project.");
const expectedHeadInput = commitSchema.describe(
  "The HEAD read_git_state gave for the folder, its full commit id exactly.",
);
const pathsInput = pathsSchema.describe(
  "Every uncommitted path read_git_state listed for the folder, exactly as listed: the call is refused when one more or one fewer is uncommitted now.",
);
const whyInput = whySchema.describe("Why it is needed, in a sentence: the record keeps it.");

const READ_FIRST =
  "Read the state first with read_git_state and pass its values exactly as read; a call is refused, with nothing changed, when the state moved since.";
const NEVER =
  "It never deletes a branch and never pushes. The answer names the operation's id on its record.";

/** Office action: release a Task's worktree, keeping its branch. */
export const RELEASE_WORKTREE_ACTION = officeAction({
  name: "release_worktree",
  title: "Release a Task's worktree",
  description: `Removes the worktree folder of a Task in Backlog, Ready, Done or Dropped, with its ignored files (dependencies, screenshots), after stopping its run environment; the Task's branch and commits stay, and the next Planning or Start makes the worktree again. Refused while the worktree has uncommitted changes (discard_task_changes first), a turn runs in a Thread on the Task, or the Task is queued. ${READ_FIRST} ${NEVER}`,
  input: z.object({ taskId: taskIdInput, expectedHead: expectedHeadInput, why: whyInput }),
  answer: gitStateOperationSchema,
  route: { method: "POST", path: "/tasks/:taskId/worktree/release" },
  area: "work",
  group: "branchesAndWorktrees",
  offLimitsToTools: false,
  subject: ({ taskId }) => ({ kind: "task", id: taskId }),
});

/** Office action: discard the uncommitted changes in a Task's worktree. */
export const DISCARD_TASK_CHANGES_ACTION = officeAction({
  name: "discard_task_changes",
  title: "Discard uncommitted changes in a Task's worktree",
  description: `Drops every uncommitted change in the worktree of a Task in Backlog, Ready, Done or Dropped, untracked files included; ignored files (dependencies) stay, and so do its commits. A Paused or Parked Task's kept edits are refused: Stop, Restart from… or Start over discards them. ${READ_FIRST} ${NEVER}`,
  input: z.object({
    taskId: taskIdInput,
    expectedHead: expectedHeadInput,
    paths: pathsInput,
    why: whyInput,
  }),
  answer: gitStateOperationSchema,
  route: { method: "POST", path: "/tasks/:taskId/worktree/discard" },
  area: "work",
  group: "discardUncommittedChanges",
  offLimitsToTools: false,
  subject: ({ taskId }) => ({ kind: "task", id: taskId }),
});

/** Office action: discard the uncommitted changes in The Office's own clone of a Project. */
export const DISCARD_CLONE_CHANGES_ACTION = officeAction({
  name: "discard_clone_changes",
  title: "Discard uncommitted changes in The Office's clone",
  description: `Drops every uncommitted change in a Project's own checkout where it is The Office's clone (a Project added by Repository URL), untracked files included; ignored files stay, and so do its commits. Refused for a Project added from a folder, whose checkout is the user's. ${READ_FIRST} ${NEVER}`,
  input: z.object({
    projectId: projectIdInput,
    expectedHead: expectedHeadInput,
    paths: pathsInput,
    why: whyInput,
  }),
  answer: gitStateOperationSchema,
  route: { method: "POST", path: "/projects/:projectId/office-clone/discard" },
  area: "work",
  group: "discardUncommittedChanges",
  offLimitsToTools: false,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** Office action: detach The Office's own clone of a Project, freeing its branch. */
export const DETACH_OFFICE_CLONE_ACTION = officeAction({
  name: "detach_office_clone",
  title: "Detach The Office's clone",
  description: `Detaches a Project's own checkout, where it is The Office's clone, at the commit it is at: its files stay, and the branch it had checked out is free for a merge or a Publish. Refused when the clone is already detached, has uncommitted changes, or is the user's own checkout. ${READ_FIRST} ${NEVER}`,
  input: z.object({ projectId: projectIdInput, expectedHead: expectedHeadInput, why: whyInput }),
  answer: gitStateOperationSchema,
  route: { method: "POST", path: "/projects/:projectId/office-clone/detach" },
  area: "work",
  group: "branchesAndWorktrees",
  offLimitsToTools: false,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** Office action: fast-forward a local branch to its remote's copy. */
export const FAST_FORWARD_BRANCH_ACTION = officeAction({
  name: "fast_forward_branch",
  title: "Fast-forward a branch",
  description: `Fetches a branch and moves the local branch from its commit to the remote's copy, only forward: the ref alone where nothing has it checked out, or The Office's own clean clone with its files where that has it. Refused for a Task's (office/…) or an Initiative's (initiative/…) branch, a branch with commits the remote's copy lacks, one checked out in a worktree or the user's own checkout, or nothing to move. ${READ_FIRST} ${NEVER}`,
  input: z.object({
    projectId: projectIdInput,
    branch: z.string().min(1).describe("The local branch, by its name, such as main."),
    from: commitSchema.describe("The local branch's commit, as read_git_state gave it."),
    to: commitSchema.describe("Its remote copy's commit, as read_git_state gave it."),
    why: whyInput,
  }),
  answer: gitStateOperationSchema,
  route: { method: "POST", path: "/projects/:projectId/branches/fast-forward" },
  area: "work",
  group: "branchesAndWorktrees",
  offLimitsToTools: false,
  subject: ({ projectId }) => ({ kind: "project", id: projectId }),
});

/** The operations on a Task's worktree, which Work carries out. */
export const TASK_GIT_STATE_OFFICE_ACTIONS = [
  RELEASE_WORKTREE_ACTION,
  DISCARD_TASK_CHANGES_ACTION,
] as const;

/** The operations in a Project's repository, which Projects carries out. */
export const PROJECT_GIT_STATE_OFFICE_ACTIONS = [
  DISCARD_CLONE_CHANGES_ACTION,
  DETACH_OFFICE_CLONE_ACTION,
  FAST_FORWARD_BRANCH_ACTION,
] as const;
