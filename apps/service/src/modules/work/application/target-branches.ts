import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { Initiative } from "../domain/initiative.js";
import type { Task } from "../domain/task.js";
import { initiativeDecidesBranch } from "../domain/task-branch-base.js";
import { TaskNotFound } from "../domain/task-not-found.js";
import { TaskRefused } from "../domain/task-refused.js";
import {
  changeTargetBranch,
  pickableBranches,
  restoreTargetBranch,
  targetBranchOf,
  targetBranchProblems,
  type TargetBranchChoice,
} from "../domain/task-target-branch.js";
import { InitiativeRepository } from "../ports/initiative-repository.js";
import { ProjectWorktrees } from "../ports/project-worktrees.js";
import { TaskRepository } from "../ports/task-repository.js";

/** What the Target branch picker shows for a Task (spec screens/task-page.md, "Publishes into"). */
export interface TargetBranchChoices {
  readonly baseBranch: string;
  /** The Initiative decides the Task's Target branch, so none can be picked. */
  readonly lockedByInitiative: boolean;
  readonly branches: readonly TargetBranchChoice[];
  readonly fetchProblem: string | undefined;
}

/**
 * The branch a Task starts from and publishes into, picked by the user or a person until the Task
 * starts (spec 2.1.3, "Target branch"). Saved first, with the Publishing Task's wait, then its
 * worktree branch rebuilt on the new one; the event is published after.
 */
@Injectable()
export class TargetBranches {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly initiatives: InitiativeRepository,
    private readonly worktrees: ProjectWorktrees,
    private readonly events: EventBus,
  ) {}

  /** The branches the Task can pick: those known here, or with `fetch` the remote's fetched first. */
  async choices(
    taskId: string,
    { fetch }: { readonly fetch: boolean },
  ): Promise<TargetBranchChoices> {
    const task = await this.task(taskId);
    const initiative = await this.initiativeOf(task);
    const { baseBranch, branches, fetchProblem } = await this.worktrees.branchChoices(
      task.projectId,
      { fetch },
    );
    return {
      baseBranch,
      lockedByInitiative: initiativeDecidesBranch(task, initiative),
      branches: pickableBranches(branches, task, initiative),
      fetchProblem,
    };
  }

  /**
   * Picks `branch` as the Task's Target branch. Refused unless the Task hasn't started and the
   * Initiative doesn't decide it, unless the Project has the branch and it isn't The Office's own,
   * and while the Task's worktree has uncommitted changes; the branch stays as it was then. The
   * remote is fetched only for a branch not known here, which may just have been pushed.
   */
  async choose(taskId: string, branch: string): Promise<Task> {
    const task = await this.task(taskId);
    const initiative = await this.initiativeOf(task);
    const problems = targetBranchProblems(task, initiative);
    if (problems.length > 0) throw new TaskRefused(problems);
    const known = await this.worktrees.branchChoices(task.projectId, { fetch: false });
    const { baseBranch, branches } = hasBranch(known, branch)
      ? known
      : await this.worktrees.branchChoices(task.projectId, { fetch: true });
    if (!pickableBranches(branches, task, initiative).some(({ name }) => name === branch)) {
      throw new TaskRefused([`The branch ${branch} isn't one the Task can publish into.`]);
    }
    const targetBranch = targetBranchOf(branch, task, initiative, baseBranch);
    if (targetBranch === task.targetBranch) return task;
    const changed = await this.save(task, targetBranch, changeTargetBranch);
    if (!(await this.worktrees.exists(task.projectId, taskId))) return changed;
    const rebuilt = await this.worktrees.rebuildOnTargetBranch(
      task.projectId,
      taskId,
      `refs/office/target-branch-changed/${taskId}`,
    );
    if (rebuilt.kind === "refused") {
      await this.save(changed, task.targetBranch, restoreTargetBranch);
      throw new TaskRefused([rebuilt.reason]);
    }
    return changed;
  }

  /** Saves the Target branch with the Publishing Task's wait in one hold, then publishes the events. */
  private async save(
    task: Task,
    targetBranch: string | undefined,
    change: typeof changeTargetBranch,
  ): Promise<Task> {
    if (task.initiativeId === undefined) {
      const { task: saved, event } = await this.tasks.update(
        task.id,
        (held) => change(held, undefined, targetBranch, [held])?.task,
      );
      if (event) await this.events.publish(event);
      return saved;
    }
    const changed = await this.initiatives.changeMembership(
      task.initiativeId,
      task.id,
      async (initiative, held, everyTask) => change(held, initiative, targetBranch, everyTask),
    );
    if (!changed) return this.task(task.id);
    await this.events.publish(changed.task.event);
    if (changed.publishing) await this.events.publish(changed.publishing.event);
    return changed.task.task;
  }

  private async initiativeOf(task: Task): Promise<Initiative | undefined> {
    return task.initiativeId === undefined ? undefined : this.initiatives.find(task.initiativeId);
  }

  private async task(id: string): Promise<Task> {
    const task = await this.tasks.find(id);
    if (!task) throw new TaskNotFound(id);
    return task;
  }
}

function hasBranch(
  { branches }: { readonly branches: readonly { readonly name: string }[] },
  branch: string,
): boolean {
  return branches.some(({ name }) => name === branch);
}
