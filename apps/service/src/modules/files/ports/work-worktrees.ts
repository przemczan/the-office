/** A Task's worktree on this machine, by its absolute path. */
export interface WorktreeOfSession {
  readonly path: string;
}

/**
 * The Task's worktree an engine session's Thread works in, which `copy_to_worktree` and
 * `save_to_files_space` reach (spec §2.17, "Reaching a Files space from a worktree"). Work keeps
 * the worktrees; the composition root binds it.
 */
export abstract class WorkWorktrees {
  /** The worktree of the session's Task; undefined for a Thread with no Task's worktree. */
  abstract ofSession(sessionId: string): Promise<WorktreeOfSession | undefined>;
}
