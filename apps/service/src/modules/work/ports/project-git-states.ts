import type {
  BranchGitStateRead,
  ProjectGitStateRead,
  TaskGitStateRead,
  WorktreeLine,
} from "../../projects/index.js";

/** Whether a read fetches the base branch's remote first, changing only remote-tracking refs. */
export interface GitStateReadOptions {
  readonly fetch: boolean;
}

/**
 * Git state as the Projects module reads it (spec §5.5, "Git state by Office tools"): git only,
 * which Work names Tasks in. The composition root binds it. Reads take no repository lock and
 * change nothing but what `fetch` updates.
 */
export abstract class ProjectGitStates {
  /** The Task's branch against its Target branch, its worktree and the refs kept for it. */
  abstract ofTask(
    projectId: string,
    taskId: string,
    options: GitStateReadOptions,
  ): Promise<TaskGitStateRead>;

  /** An Initiative's branch in the Project, against the base branch. */
  abstract ofBranch(
    projectId: string,
    branch: string,
    options: GitStateReadOptions,
  ): Promise<BranchGitStateRead>;

  /** The Task's worktree in one line; null when it has none. */
  abstract worktreeLineOf(projectId: string, taskId: string): Promise<WorktreeLine | null>;

  /** The base branch, the Project's own checkout and every other worktree of the repository. */
  abstract ofProject(projectId: string, options: GitStateReadOptions): Promise<ProjectGitStateRead>;
}
