import type { Initiative, Project, Task } from "@the-office/contracts";
import { NOT_STARTED } from "../../shell/work/work-words.ts";

/** Whether the Target branch can still be changed: before the Task starts, never one The Office made. */
export function canChooseTargetBranch(task: Task): boolean {
  return NOT_STARTED.includes(task.state) && task.madeFor === null && task.archivedAt === null;
}

type InitiativeBranches = Pick<Initiative, "pipelines" | "branches">;

/** The Initiative's branch in the Task's Project, when the Initiative has a Pipeline there. */
function initiativeBranchOf(
  task: Pick<Task, "projectId">,
  initiative: InitiativeBranches | undefined,
): string | undefined {
  const onPipeline = initiative?.pipelines.some(
    ({ projectId, pipelineId }) => projectId === task.projectId && pipelineId !== null,
  );
  return onPipeline
    ? initiative?.branches.find(({ projectId }) => projectId === task.projectId)?.branch
    : undefined;
}

export const targetBranchWords = {
  initiativeDecides: "The Initiative decides it.",
  localOnlyHint:
    "Only on this workstation: Publish by a pull request needs it on the remote, and refuses without.",
  /**
   * What the section shows while the Task has no Target branch of its own: its Initiative's branch
   * in its Project when the Initiative has a Pipeline there, else the Project's base branch.
   */
  defaultBranch(
    task: Pick<Task, "projectId">,
    initiative: InitiativeBranches | undefined,
    project: Pick<Project, "baseBranch"> | undefined,
  ): string {
    return initiativeBranchOf(task, initiative) ?? project?.baseBranch ?? "The base branch";
  },
  /**
   * The quiet line under the branch when Publish merges instead of opening a pull request: the
   * Task is in Auto mode and its Project publishes by pull request. None for a Task landing on its
   * Initiative's branch, which merges anyway.
   */
  autoModeMerge(
    task: Pick<Task, "autoMode" | "targetBranch" | "projectId">,
    initiative: InitiativeBranches | undefined,
    project: Pick<Project, "publishingMode"> | undefined,
    branch: string,
  ): string | undefined {
    const landsOnInitiativeBranch =
      task.targetBranch === null && initiativeBranchOf(task, initiative) !== undefined;
    return task.autoMode &&
      !landsOnInitiativeBranch &&
      project?.publishingMode === "push-and-pull-request"
      ? `Auto mode: Publish merges into ${branch}, with no pull request`
      : undefined;
  },
  /** The second line of a branch in the picker. */
  noteOf({
    localOnly,
    isInitiativeBranch,
  }: {
    readonly localOnly: boolean;
    readonly isInitiativeBranch: boolean;
  }): string | undefined {
    if (isInitiativeBranch) return "The Initiative's branch";
    return localOnly ? "Only on this workstation" : undefined;
  },
};
