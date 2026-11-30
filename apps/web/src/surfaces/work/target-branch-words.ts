import type { Initiative, Project, Task } from "@the-office/contracts";
import { NOT_STARTED } from "../../shell/work/work-words.ts";

/** Whether the Target branch can still be changed: before the Task starts, never one The Office made. */
export function canChooseTargetBranch(task: Task): boolean {
  return NOT_STARTED.includes(task.state) && task.madeFor === null && task.archivedAt === null;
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
    task: Task,
    initiative: Pick<Initiative, "pipelines" | "branches"> | undefined,
    project: Pick<Project, "baseBranch"> | undefined,
  ): string {
    const onPipeline = initiative?.pipelines.some(
      ({ projectId, pipelineId }) => projectId === task.projectId && pipelineId !== null,
    );
    const initiativeBranch = onPipeline
      ? initiative?.branches.find(({ projectId }) => projectId === task.projectId)?.branch
      : undefined;
    return initiativeBranch ?? project?.baseBranch ?? "The base branch";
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
