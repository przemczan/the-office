import { FORMER_USER } from "../../projects/index.domain.js";
import type { NamedGitStateOperationRecord } from "../../projects/index.js";

/**
 * A git-state operation on a Task's worktree (spec §5.5, "Git-state operations") as the Task's
 * History keeps it, at when it started: who made it, the user who asked and who allowed it, each in
 * the words a record names them by after "by", resolved as it is read.
 */
export interface TaskGitStateOperation {
  readonly operation: "release-worktree" | "discard-task-changes";
  /** `started` while it runs. */
  readonly outcome: "started" | "done" | "failed" | "interrupted";
  readonly at: Date;
  readonly by: string;
  readonly askedBy: string | null;
  readonly allowedBy: string | null;
  readonly why: string;
  readonly folder: string | null;
  readonly branch: string | null;
  /** The worktree's HEAD it acted at. */
  readonly head: string | null;
  /** A discard's paths, as it listed them; none for a release. */
  readonly paths: readonly string[];
  /** git's words for a failed one. */
  readonly detail: string | null;
}

/** A user by name, "the user Ann Lee"; a user nobody knows any more as Projects names them. */
function userWords(name: string): string {
  return name === FORMER_USER ? name : `the user ${name}`;
}

function personWords(roleKey: string): string {
  return `the person in the Role ${roleKey}`;
}

/** The Task's operations on its own worktree, oldest first, as its History keeps them. */
export function taskGitStateOperationsOf(
  records: readonly NamedGitStateOperationRecord[],
): TaskGitStateOperation[] {
  return records.flatMap((record) => {
    const { operation } = record;
    if (operation !== "release-worktree" && operation !== "discard-task-changes") return [];
    const by =
      record.madeBy.kind === "user"
        ? userWords(record.madeByName ?? FORMER_USER)
        : personWords(record.madeBy.roleKey);
    const allowedBy =
      record.allowedBy === null
        ? null
        : record.allowedByName === null
          ? personWords(record.allowedBy)
          : userWords(record.allowedByName);
    return [
      {
        operation,
        outcome: record.outcome,
        at: record.startedAt,
        by,
        askedBy: record.askedByName === null ? null : userWords(record.askedByName),
        allowedBy,
        why: record.why,
        folder: record.folder,
        branch: record.branch,
        head: record.before.head,
        paths:
          operation === "discard-task-changes"
            ? (record.before.paths ?? record.after?.paths ?? [])
            : [],
        detail: record.detail,
      },
    ];
  });
}

function filesWords(count: number): string {
  return count === 1 ? "1 file" : `${count} files`;
}

/**
 * An operation in one line of History, with who made, asked for and allowed it and why:
 * "Worktree released by …: <why>", "Uncommitted changes discarded (2 files) by …: <why>", and
 * while it runs, failed or didn't finish, "Worktree release by …: <why> — failed: <git's words>".
 */
export function gitStateOperationWords(entry: TaskGitStateOperation): string {
  const who = [
    entry.by,
    ...(entry.askedBy === null ? [] : [`asked by ${entry.askedBy}`]),
    ...(entry.allowedBy === null ? [] : [`allowed by ${entry.allowedBy}`]),
  ].join(", ");
  const files = filesWords(entry.paths.length);
  if (entry.outcome === "done") {
    const done =
      entry.operation === "release-worktree"
        ? "Worktree released"
        : `Uncommitted changes discarded (${files})`;
    return `${done} by ${who}: ${entry.why}`;
  }
  const move =
    entry.operation === "release-worktree"
      ? "Worktree release"
      : `Discard of uncommitted changes (${files})`;
  const how = {
    started: "running",
    failed: entry.detail === null ? "failed" : `failed: ${entry.detail}`,
    interrupted: "didn't finish: The Office stopped while it ran",
  }[entry.outcome];
  return `${move} by ${who}: ${entry.why} — ${how}`;
}
