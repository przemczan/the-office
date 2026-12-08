import type { ActedBy } from "./acted-by.js";

/**
 * The git-state operations (spec §5.5, "Git-state operations"): five bounded moves in one Project's
 * repository, each judged afresh under the repository's lock against the state its caller read,
 * and each recorded in `git_state_operations`, Task's and Project's alike.
 */

export const GIT_STATE_OPERATION_KINDS = [
  "release-worktree",
  "discard-task-changes",
  "discard-clone-changes",
  "fast-forward-branch",
  "detach-office-clone",
] as const;

export type GitStateOperationKind = (typeof GIT_STATE_OPERATION_KINDS)[number];

/** The operations on a Task's worktree, whose rows Work starts, as it judges the Task's own rules. */
export type TaskGitStateOperationKind = Extract<
  GitStateOperationKind,
  "release-worktree" | "discard-task-changes"
>;

/**
 * How a recorded operation ended: `started` while it runs (written before git changes anything),
 * `done`, `failed` with git's or the refusal's words, or `interrupted` when The Office stopped
 * while it ran (a row still `started` as The Office starts again).
 */
export type GitStateOperationOutcome = "started" | "done" | "failed" | "interrupted";

/** The most uncommitted paths a discard takes, so its approval card can list every one. */
export const DISCARD_PATHS_LIMIT = 500;

/**
 * Who made an operation, as the record keeps it: ids and keys, never names, so a renamed user or
 * person reads as they are named now.
 */
export type GitStateMadeBy =
  | { readonly kind: "user"; readonly userId: string }
  | {
      readonly kind: "person";
      readonly roleKey: string;
      /** The Task whose Thread the person acted from; none from a chat. */
      readonly taskId?: string;
      /** The Thread the call came from; none for a Stage run's call. */
      readonly threadId?: string;
      /** The Stage run the call came from; none for a Thread's call. */
      readonly stageRunId?: string;
    };

/** Who made an operation, the user who asked for it and the one who allowed a held call. */
export interface GitStateOperationAuthor {
  readonly madeBy: GitStateMadeBy;
  /** The user who asked, by id; none when unknown. */
  readonly askedBy?: string;
  /** The user who allowed the held call, by id, or the Consultant by their Role's key; none when it was Allowed. */
  readonly allowedBy?: string;
}

/** The author of an operation asked by `actedBy`, from a Thread or a Stage run. */
export function gitStateAuthorOf(
  actedBy: ActedBy,
  from: { readonly threadId?: string; readonly stageRunId?: string } = {},
): GitStateOperationAuthor {
  if (actedBy.kind === "user") {
    return { madeBy: { kind: "user", userId: actedBy.user.userId } };
  }
  return {
    madeBy: {
      kind: "person",
      roleKey: actedBy.roleKey,
      ...(actedBy.taskId !== undefined && { taskId: actedBy.taskId }),
      ...(from.threadId !== undefined && { threadId: from.threadId }),
      ...(from.stageRunId !== undefined && { stageRunId: from.stageRunId }),
    },
    ...(actedBy.askedBy && { askedBy: actedBy.askedBy.userId }),
    ...(actedBy.allowedBy && { allowedBy: actedBy.allowedBy.userId }),
  };
}

/**
 * The git state an operation acted on, before or after: the commit (a checkout's HEAD, or for a
 * fast-forward the branch's tip, `from` before and `to` after), the branch checked out (null when
 * detached) or moved, and the paths a discard listed before and dropped after.
 */
export interface GitStateSnapshot {
  readonly head: string | null;
  readonly branch: string | null;
  readonly paths?: readonly string[];
}

/** An operation's row as it starts. */
export interface GitStateOperationStart {
  readonly id: string;
  readonly projectId: string;
  /** The Task, for a Task's operation. */
  readonly taskId: string | null;
  readonly operation: GitStateOperationKind;
  /** The folder it acted in; null for a ref moved where nothing has it checked out. */
  readonly folder: string | null;
  readonly branch: string | null;
  readonly why: string;
  readonly author: GitStateOperationAuthor;
  readonly before: GitStateSnapshot;
  readonly startedAt: Date;
}

/** How an operation's row ends: done with what it left, or failed with git's or the refusal's words. */
export type GitStateOperationEnd =
  | { readonly outcome: "done"; readonly after: GitStateSnapshot }
  | { readonly outcome: "failed"; readonly detail: string };

/** An operation as it is recorded. */
export interface GitStateOperationRecord {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string | null;
  readonly operation: GitStateOperationKind;
  readonly folder: string | null;
  readonly branch: string | null;
  readonly why: string;
  readonly madeBy: GitStateMadeBy;
  readonly askedBy: string | null;
  readonly allowedBy: string | null;
  readonly before: GitStateSnapshot;
  readonly after: GitStateSnapshot | null;
  readonly outcome: GitStateOperationOutcome;
  readonly detail: string | null;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
}

/**
 * An operation with its users' names, resolved as it is read: the record keeps ids alone, so a
 * renamed user reads as they are named now. A person is named by their Role key.
 */
export interface NamedGitStateOperationRecord extends GitStateOperationRecord {
  /** The user's name for a user's operation, or `FORMER_USER`; null for a person's. */
  readonly madeByName: string | null;
  /** The name of the user who asked, or `FORMER_USER`; null when none is recorded. */
  readonly askedByName: string | null;
  /** The name of the user who allowed it, or `FORMER_USER`; null for none or a Consultant. */
  readonly allowedByName: string | null;
}

/** How a user nobody knows any more reads. */
export const FORMER_USER = "a former user";

/** The user ids a record names: who made it, asked for it and allowed it. */
export function userIdsOf(record: GitStateOperationRecord): readonly string[] {
  return [
    ...(record.madeBy.kind === "user" ? [record.madeBy.userId] : []),
    ...(record.askedBy === null ? [] : [record.askedBy]),
    ...(record.allowedBy === null ? [] : [record.allowedBy]),
  ];
}

// A user id is a UUID; a Consultant who allowed a held call is kept by their Role's key instead.
const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The record with its users named from `names` (removed users included); an unknown user reads as `FORMER_USER`. */
export function namedRecordOf(
  record: GitStateOperationRecord,
  names: ReadonlyMap<string, string>,
): NamedGitStateOperationRecord {
  const userNamed = (id: string): string => names.get(id) ?? FORMER_USER;
  const allowedByName = (id: string): string | null =>
    names.get(id) ?? (USER_ID.test(id) ? FORMER_USER : null);
  return {
    ...record,
    madeByName: record.madeBy.kind === "user" ? userNamed(record.madeBy.userId) : null,
    askedByName: record.askedBy === null ? null : userNamed(record.askedBy),
    allowedByName: record.allowedBy === null ? null : allowedByName(record.allowedBy),
  };
}

/** The record of an operation as `start` writes it. */
export function startedRecordOf(start: GitStateOperationStart): GitStateOperationRecord {
  const { author, ...rest } = start;
  return {
    ...rest,
    madeBy: author.madeBy,
    askedBy: author.askedBy ?? null,
    allowedBy: author.allowedBy ?? null,
    after: null,
    outcome: "started",
    detail: null,
    endedAt: null,
  };
}

/** The words an outcome reads with on a record's line. */
export const GIT_STATE_OPERATION_OUTCOME_WORDS: Readonly<Record<GitStateOperationOutcome, string>> =
  {
    started: "running",
    done: "done",
    failed: "failed",
    interrupted: "didn't finish: The Office stopped while it ran",
  };

/** A commit as the words name it: its first 12 characters. */
export function shortCommit(commit: string): string {
  return commit.slice(0, 12);
}

/**
 * Why an operation is refused, each saying the cause and what to do (spec §5.5, "Safety rules"),
 * in the shape of `targetCheckedOutRefusal`.
 */
export const gitStateRefusals = {
  /** Rule 9: the state the caller read is no longer there. */
  changedSinceRead: (what: string) =>
    `${what} changed since it was read; read the git state again.`,
  noWorktree: (taskId: string) =>
    `Task ${taskId} has no worktree: there is nothing to release or discard. Read the git state again.`,
  /** Rule 5, before a release, a detach or a fast-forward in the clone. */
  uncommitted: (folder: string, discardTool: string) =>
    `${folder} has changes nobody committed, untracked files included: they would be lost. Discard them first (${discardTool}), or have them committed, then try again.`,
  nothingToDiscard: (folder: string) =>
    `Nothing is uncommitted in ${folder}: there is nothing to discard.`,
  tooManyPaths: (count: number) =>
    `${count} uncommitted paths are too many to list on an approval (at most ${DISCARD_PATHS_LIMIT}); ask the user.`,
  /** Rule 1: a folder The Office doesn't own. */
  outsideOfficeFolders: (folder: string, whatToDo: string) =>
    `${folder} is outside The Office's folders: ${whatToDo}`,
  alreadyDetached: (folder: string, commit: string) =>
    `${folder} is already detached at ${shortCommit(commit)}: no branch is checked out there to free.`,
  /** Rule 3. */
  taskBranch: (branch: string) =>
    `${branch} is a Task's branch: it moves only with that Task (its Stages, update_branch, Start over or Publish).`,
  initiativeBranch: (branch: string) =>
    `${branch} is an Initiative's branch: it moves only with that Initiative (its Tasks' Publish or its Publishing Task).`,
  noLocalBranch: (branch: string, projectName: string) =>
    `${projectName} has no local branch ${branch}: there is nothing to fast-forward. Read the git state for the branches there are.`,
  noRemote: (projectName: string, baseBranch: string) =>
    `${projectName}'s base branch ${baseBranch} tracks no remote: there is nothing to fast-forward from.`,
  noRemoteCopy: (branch: string, remote: string) =>
    `${remote} has no ${branch}: there is nothing to fast-forward it to. Read the git state with fetch to see the remote's branches.`,
  /** Rule 6: never a non-fast-forward move. */
  localAhead: (branch: string, remote: string) =>
    `${branch} has commits ${remote}/${branch} lacks: there is nothing to fast-forward, and a move to the remote's copy would drop them. Leave it as it is.`,
  nothingToMove: (branch: string, remote: string, commit: string) =>
    `${branch} is already at ${remote}/${branch} (${shortCommit(commit)}): nothing would move.`,
} as const;

/** The branch prefixes of The Office's own branches, which move only with their Task or Initiative. */
export const TASK_BRANCH_PREFIX = "office/";
export const INITIATIVE_BRANCH_PREFIX = "initiative/";
