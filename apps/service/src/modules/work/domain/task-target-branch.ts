import { initiativeBranchOfTask } from "./branch-deletion.js";
import type { Initiative } from "./initiative.js";
import type { InitiativeMembershipChange } from "./initiative-membership.js";
import { unfinishedPublishingTask } from "./publishing-task.js";
import { initiativeBranchOf } from "./short-name.js";
import type { Task } from "./task.js";
import { isArchived } from "./task-archive.js";
import { initiativeDecidesBranch } from "./task-branch-base.js";
import { blockPublishingTask, removeDependency } from "./task-dependencies.js";
import { TaskTargetBranchChanged } from "./task-events.js";
import { TaskRefused } from "./task-refused.js";
import { NOT_STARTED_STATES, TASK_STATE_NAMES } from "./task-states.js";

/** The prefix of The Office's own Task branches, which are never a Target branch. */
const TASK_BRANCH_PREFIX = "office/";
const INITIATIVE_BRANCH_PREFIX = initiativeBranchOf("");

/** A branch of the Project a Task could take as its Target branch (spec 2.1.3, "Target branch"). */
export interface TargetBranchChoice {
  readonly name: string;
  /** The remote doesn't have it. */
  readonly localOnly: boolean;
  /** It is the Initiative's branch, which puts the Task back on the Initiative's rules. */
  readonly isInitiativeBranch: boolean;
}

/**
 * The branches of the Project the Task can pick: every branch but The Office's own Task branches
 * and another Initiative's, with the Task's own Initiative's branch flagged.
 */
export function pickableBranches(
  branches: readonly { readonly name: string; readonly localOnly: boolean }[],
  task: Pick<Task, "projectId">,
  initiative: Pick<Initiative, "pipelines" | "shortName" | "branches"> | undefined,
): readonly TargetBranchChoice[] {
  const initiativeBranch = initiativeBranchOfTask(task, initiative);
  return branches
    .filter(
      ({ name }) =>
        !name.startsWith(TASK_BRANCH_PREFIX) &&
        (!name.startsWith(INITIATIVE_BRANCH_PREFIX) || name === initiativeBranch),
    )
    .map(({ name, localOnly }) => ({
      name,
      localOnly,
      isInitiativeBranch: name === initiativeBranch,
    }));
}

/** Why the Task's Target branch can't be changed now; empty when it can. */
export function targetBranchProblems(
  task: Task,
  initiative: Pick<Initiative, "pipelines"> | undefined,
): string[] {
  if (isArchived(task)) return [`"${task.title}" is archived.`];
  if (task.madeFor !== undefined) {
    return [`"${task.title}" is a Task The Office made, which publishes where it was made for.`];
  }
  if (!NOT_STARTED_STATES.includes(task.state)) {
    return [
      `The Target branch changes before the Task starts; "${task.title}" is ${TASK_STATE_NAMES[task.state]}.`,
    ];
  }
  if (initiativeDecidesBranch(task, initiative)) {
    return [`The Initiative decides the Target branch of "${task.title}".`];
  }
  return [];
}

/**
 * The Target branch the Task keeps once `branch` is picked: undefined, "by the rules", for the
 * Initiative's branch and, for a Task outside an Initiative's branch, the Project's base branch.
 */
export function targetBranchOf(
  branch: string,
  task: Pick<Task, "projectId">,
  initiative: Pick<Initiative, "pipelines" | "shortName" | "branches"> | undefined,
  baseBranch: string,
): string | undefined {
  const initiativeBranch = initiativeBranchOfTask(task, initiative);
  if (branch === initiativeBranch) return undefined;
  return branch === baseBranch && initiativeBranch === undefined ? undefined : branch;
}

/**
 * Picks the Task's Target branch, `undefined` for the rules' own. The Initiative's Publishing Task
 * waits for the Task only while it is on the Initiative's branch, so it is blocked or released in
 * the same change. Undefined when nothing changes.
 */
export function changeTargetBranch(
  task: Task,
  initiative: Initiative | undefined,
  targetBranch: string | undefined,
  tasks: readonly Task[],
): InitiativeMembershipChange<TaskTargetBranchChanged> | undefined {
  const problems = targetBranchProblems(task, initiative);
  if (problems.length > 0) throw new TaskRefused(problems);
  return restoreTargetBranch(task, initiative, targetBranch, tasks);
}

/**
 * Puts the Task's Target branch back to `targetBranch` after its worktree's branch couldn't be
 * rebuilt on the one just picked, with the Publishing Task's wait as it was; unchecked, as the
 * change it undoes was checked, and the Initiative may now lock the Task.
 */
export function restoreTargetBranch(
  task: Task,
  initiative: Initiative | undefined,
  targetBranch: string | undefined,
  tasks: readonly Task[],
): InitiativeMembershipChange<TaskTargetBranchChanged> | undefined {
  if (task.targetBranch === targetBranch) return undefined;
  const changed = { ...task, targetBranch };
  const publishing =
    initiative &&
    unfinishedPublishingTask(
      tasks.filter(({ initiativeId }) => initiativeId === initiative.id),
      task.projectId,
    );
  return {
    task: { task: changed, event: new TaskTargetBranchChanged(task.id, targetBranch) },
    publishing:
      publishing &&
      (targetBranch === undefined
        ? blockPublishingTask(
            publishing,
            task.id,
            tasks.map((each) => (each.id === task.id ? changed : each)),
          )
        : removeDependency(publishing, task.id)),
  };
}
