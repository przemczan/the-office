import type {
  GitStateOperationEnd,
  GitStateOperationRecord,
  GitStateOperationStart,
} from "../domain/git-state-operation.js";

/** Where the git-state operations are recorded, Task's and Project's alike. */
export abstract class GitStateOperationRepository {
  /** Writes the operation's row as `started`, before git changes anything. */
  abstract start(start: GitStateOperationStart): Promise<GitStateOperationRecord>;

  /**
   * Ends the row while it is still `started`; undefined, changing nothing, when there is no such
   * row or it already ended, so a second end is harmless.
   */
  abstract end(
    id: string,
    end: GitStateOperationEnd,
    endedAt: Date,
  ): Promise<GitStateOperationRecord | undefined>;

  /** Marks every row still `started` as `interrupted`, ended at `endedAt`, and answers them. */
  abstract markStartedInterrupted(endedAt: Date): Promise<readonly GitStateOperationRecord[]>;

  /** The operation recorded as `id`; undefined when there is none. */
  abstract find(id: string): Promise<GitStateOperationRecord | undefined>;

  /** The Project's newest operations, newest first, at most `limit`. */
  abstract newest(projectId: string, limit: number): Promise<readonly GitStateOperationRecord[]>;

  /** The Task's operations, oldest first. */
  abstract ofTask(taskId: string): Promise<readonly GitStateOperationRecord[]>;
}
