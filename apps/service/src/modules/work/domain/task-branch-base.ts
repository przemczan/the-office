import { pipelineIn, type Initiative } from "./initiative.js";
import { initiativeBranchOf } from "./short-name.js";
import { isPublishingTask, type Task } from "./task.js";
import { TaskRefused } from "./task-refused.js";

/**
 * What a Task's branch starts from and publishes into (spec 5.5, "A worktree per Task"): the
 * Project's base branch, the Target branch the user picked (which wins), or the Initiative's
 * branch in the Project for a Task of an Initiative with a Pipeline in that Project. A Publishing Task works on the Initiative's branch itself and publishes it into
 * the base branch. A Conflict resolution Task works on the branch of the pull request of the Task
 * it resolves the conflicts of (`taskId`), never on an Initiative's. A Publish a branch Task works on
 * its source branch itself and publishes it into its target branch, by a merge or a pull request.
 */
export type TaskBranchBase =
  | { readonly kind: "base-branch" }
  | {
      readonly kind: "existing-branch";
      /** The Initiative's branch, or the Target branch the user picked. */
      readonly origin: "initiative" | "chosen";
      readonly branch: string;
    }
  | { readonly kind: "publishing-task"; readonly branch: string }
  | { readonly kind: "pull-request"; readonly taskId: string }
  | {
      readonly kind: "publish-branch";
      readonly source: string;
      readonly target: string;
      readonly action: "merge" | "open-pull-request";
      readonly commits: "squash" | "keep";
    };

const BASE_BRANCH: TaskBranchBase = { kind: "base-branch" };

/**
 * The base of a Task in the Project `projectId`: its Target branch when it has one, else by its
 * Initiative: the base branch with none or
 * one on None in that Project, else the Initiative's branch there, which a Publishing Task holds itself. Refused
 * when the Initiative has a Pipeline but no branch in the Project, never the base branch in its
 * place, as the Task would publish there. A Conflict resolution Task's is the pull request's branch,
 * whatever its Initiative; a Publish a branch Task's is its source branch, before its Target branch.
 */
export function taskBranchBase(
  task: Pick<
    Task,
    "madeFor" | "resolvesTaskId" | "targetBranch" | "sourceBranch" | "publishBranch"
  >,
  initiative: Pick<Initiative, "name" | "pipelines" | "shortName" | "branches"> | undefined,
  projectId: string,
  projectName: string,
): TaskBranchBase {
  if (task.madeFor === "resolve-conflicts" && task.resolvesTaskId !== undefined) {
    return { kind: "pull-request", taskId: task.resolvesTaskId };
  }
  if (
    task.madeFor === "publish-branch" &&
    task.sourceBranch !== undefined &&
    task.targetBranch !== undefined &&
    task.publishBranch !== undefined
  ) {
    return {
      kind: "publish-branch",
      source: task.sourceBranch,
      target: task.targetBranch,
      action: task.publishBranch.action,
      commits: task.publishBranch.commits,
    };
  }
  if (task.targetBranch !== undefined && !isPublishingTask(task)) {
    return { kind: "existing-branch", origin: "chosen", branch: task.targetBranch };
  }
  if (!initiative || pipelineIn(initiative, projectId) === undefined) return BASE_BRANCH;
  const { shortName } = initiative;
  if (
    shortName === undefined ||
    !initiative.branches.some((branch) => branch.projectId === projectId)
  ) {
    throw new TaskRefused([
      `The Initiative "${initiative.name}" has no branch in ${projectName}, so its Task there has nothing to start from or publish into.`,
    ]);
  }
  const branch = initiativeBranchOf(shortName);
  return isPublishingTask(task)
    ? { kind: "publishing-task", branch }
    : { kind: "existing-branch", origin: "initiative", branch };
}

/** Start's refusal of a Task whose Target branch the user deleted. */
export function targetBranchGoneRefusal(branch: string, projectName: string): string {
  return `The Target branch ${branch} is gone from ${projectName} and from its remote, so the Task can't start.`;
}

/** Start's refusal of a Task whose Initiative's branch the user deleted (spec 5.5, "Kept"). */
export function initiativeBranchGoneRefusal(branch: string, projectName: string): string {
  return `The Initiative's branch ${branch} is gone from ${projectName} and from its remote, so the Task can't start.`;
}

/**
 * Whether the Initiative decides the Task's branch: a Task of an Initiative with a branch in its
 * Project and no Target branch of its own works from the Initiative's branch, and its Target branch
 * can't be picked (spec 2.1.3, "Joining and leaving"). A Task that joined keeps its own until the
 * user picks the Initiative's branch.
 */
export function initiativeDecidesBranch(
  task: Pick<Task, "madeFor" | "targetBranch" | "projectId">,
  initiative: Pick<Initiative, "pipelines"> | undefined,
): boolean {
  return (
    task.targetBranch === undefined &&
    task.madeFor === undefined &&
    initiative !== undefined &&
    pipelineIn(initiative, task.projectId) !== undefined
  );
}
