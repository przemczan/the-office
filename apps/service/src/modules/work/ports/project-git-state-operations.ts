import type {
  GitStateOperationAuthor,
  GitStateOperationEnd,
  GitStateOperationRecord,
  GitStateSnapshot,
  NamedGitStateOperationRecord,
  TaskGitStateOperationKind,
} from "../../projects/index.js";

export type {
  GitStateOperationAuthor,
  GitStateOperationRecord,
  GitStateSnapshot,
  NamedGitStateOperationRecord,
};

/** The row of a Task's git-state operation, started before the operation runs. */
export interface TaskGitStateRecordStart {
  readonly projectId: string;
  readonly taskId: string;
  readonly operation: TaskGitStateOperationKind;
  /** The worktree's HEAD the caller read. */
  readonly expectedHead: string;
  /** A discard's paths, as the call lists them. */
  readonly paths?: readonly string[];
  readonly why: string;
  readonly author: GitStateOperationAuthor;
}

/**
 * How a Task's git-state operation ended in Projects: done, with the state before and after;
 * refused, nothing changed, with every reason in words that say what to do; or failed, git refusing
 * the change, in git's words. Answers rather than errors, so no Projects error crosses the port.
 */
export type TaskGitStateAnswer =
  | {
      readonly outcome: "done";
      readonly operationId: string;
      readonly before: GitStateSnapshot;
      readonly after: GitStateSnapshot;
      /** A released Publish a branch Task's: why the held Task's worktree stays detached. */
      readonly heldWorktreeStays?: string;
    }
  | { readonly outcome: "refused"; readonly reasons: readonly string[] }
  | { readonly outcome: "failed"; readonly operationId: string; readonly detail: string };

/**
 * The git side of a Task's git-state operations (spec §5.5, "Git-state operations"), which the
 * Projects module judges and records: folders, cleanliness and the state read, each change under
 * the repository's lock. Work judges the Task's own rules first. The composition root binds it to
 * Projects' GitStateOperations.
 */
export abstract class ProjectGitStateOperations {
  /** Why the release can't go, judged on git alone, reading only; empty when it may. */
  abstract releaseWorktreeRefusals(
    projectId: string,
    taskId: string,
    input: { readonly expectedHead: string },
  ): Promise<readonly string[]>;

  /** Why the discard can't go, judged on git alone, reading only; empty when it may. */
  abstract discardTaskChangesRefusals(
    projectId: string,
    taskId: string,
    input: { readonly expectedHead: string; readonly paths: readonly string[] },
  ): Promise<readonly string[]>;

  /** Writes the operation's row `started`, and announces it. */
  abstract startTaskRecord(start: TaskGitStateRecordStart): Promise<{ readonly id: string }>;

  /** The operation recorded as `id`, a Task's or a Project's; undefined when there is none. */
  abstract find(id: string): Promise<GitStateOperationRecord | undefined>;

  /** The Task's operations, oldest first, with their users named now, for its History. */
  abstract ofTask(taskId: string): Promise<readonly NamedGitStateOperationRecord[]>;

  /** Ends a row still `started`, and announces it; a row that already ended stays as it is. */
  abstract endRecord(id: string, end: GitStateOperationEnd): Promise<void>;

  /**
   * Drops exactly the listed uncommitted changes from the Task's worktree, judged again under the
   * repository's lock; ends the row `recordId` as it ends.
   */
  abstract discardTaskChanges(
    projectId: string,
    taskId: string,
    input: {
      readonly expectedHead: string;
      readonly paths: readonly string[];
      readonly recordId: string;
    },
  ): Promise<TaskGitStateAnswer>;
}
