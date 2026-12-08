import { Injectable } from "@nestjs/common";
import type { GitStateSnapshot } from "../ports/project-git-state-operations.js";

/** What a release_worktree asks of the release: its row, and the HEAD the caller read. */
export interface WorktreeReleaseRequest {
  /** The `git_state_operations` row Work started, which the release ends. */
  readonly recordId: string;
  readonly expectedHead: string;
}

/** What a release did: the worktree's state before and after it. */
export interface ReleasedWorktree {
  readonly operationId: string;
  readonly before: GitStateSnapshot;
  readonly after: GitStateSnapshot;
  /** A released Publish a branch Task's: why the held Task's worktree stays detached. */
  readonly heldWorktreeStays?: string;
}

/** A release refused as it ran, nothing changed, with every reason in words that say what to do. */
export class WorktreeReleaseRefused extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(reasons.join(" "));
    this.name = "WorktreeReleaseRefused";
  }
}

/**
 * The one "release a Task's worktree" step, which Pipelines keeps: the Task's idle Thread sessions
 * end, a Publishing Task's goes holding its Initiative's branch, the worktree goes with its ignored
 * files (its branch stays), and the file of its earlier Stage runs goes.
 */
export interface WorktreeReleaseWork {
  /**
   * Releases the Task's worktree now. Throws WorktreeReleaseRefused when Projects refuses it as it
   * runs, and any other error when it fails, its words in the message.
   */
  release(taskId: string, request: WorktreeReleaseRequest): Promise<ReleasedWorktree>;
}

/**
 * Pipelines' release of a Task's worktree, registered by Pipelines as it starts: Pipelines reads
 * Tasks through Work, so Work can't ask it directly (the module template's registry).
 */
@Injectable()
export class TaskWorktreeReleases {
  private work: WorktreeReleaseWork | undefined;

  register(work: WorktreeReleaseWork): void {
    this.work = work;
  }

  /** Throws when nothing is registered: a release can't leave the worktree's session and files. */
  get registered(): WorktreeReleaseWork {
    if (!this.work) throw new Error("No release of a Task's worktree is registered.");
    return this.work;
  }
}
