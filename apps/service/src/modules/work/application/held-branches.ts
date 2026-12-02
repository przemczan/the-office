import { Injectable } from "@nestjs/common";
import { publishingTheBranchOf } from "../domain/branch-publication.js";
import type { Task } from "../domain/task.js";
import type { WayBackHolds } from "../domain/task-states.js";
import { ProjectWorktrees } from "../ports/project-worktrees.js";
import { TaskRepository } from "../ports/task-repository.js";

/**
 * What holds a Paused or Parked Task through its own branch (spec 5.5, "A held Task's branch"),
 * asked before its Resume, Unpark, Restart from… and Start over.
 */
@Injectable()
export class HeldBranches {
  constructor(
    private readonly repository: TaskRepository,
    private readonly worktrees: ProjectWorktrees,
  ) {}

  /**
   * The open Publish a branch Task publishing the Task's branch; once none does, why its worktree
   * stays detached from the branch, The Office first trying again to give it back, as when the user
   * has since moved the uncommitted edits that clashed. Neither for a Task that isn't held.
   */
  async of(
    task: Pick<Task, "id" | "projectId" | "state">,
  ): Promise<Pick<WayBackHolds, "publishedBy" | "detachedWorktree">> {
    const publishedBy = publishingTheBranchOf(
      task.id,
      await this.repository.madeFor("publish-branch", task.projectId),
    );
    if (publishedBy) return { publishedBy };
    if (task.state !== "paused" && task.state !== "parked") return {};
    const detachedWorktree = await this.worktrees.reattachHeldWorktree(task.projectId, task.id);
    return detachedWorktree === undefined ? {} : { detachedWorktree };
  }
}
