import { Injectable } from "@nestjs/common";
import type { FlowStage } from "../domain/flow.js";
import type { StageRun } from "../domain/stage-run.js";
import {
  holdsWorkNotLetThrough,
  isWaitBeforePublishing,
  reachesPublishWithoutWaiting,
  waitsBeforePublishing,
} from "../domain/wait-before-publishing.js";
import { StartedTasks } from "../ports/started-tasks.js";
import { TaskGit } from "../ports/task-git.js";

/**
 * Where a Task of a Routine that waits for the user stands before it publishes (spec 2.20, "The wait
 * before publishing"): whether a Gate is its wait, and whether its branch holds anything the user
 * hasn't let through.
 */
@Injectable()
export class WaitsBeforePublishing {
  constructor(
    private readonly tasks: StartedTasks,
    private readonly git: TaskGit,
  ) {}

  /** Whether the Task waits at the Gate for the user alone. */
  async isAt(taskId: string, flow: readonly FlowStage[], gateKey: string): Promise<boolean> {
    return (
      waitsBeforePublishing(await this.tasks.read(taskId)) && isWaitBeforePublishing(flow, gateKey)
    );
  }

  /** Whether the branch has a change against its base with work the user hasn't let through. */
  async hasSomethingToLetThrough(
    taskId: string,
    flow: readonly FlowStage[],
    runs: readonly StageRun[],
  ): Promise<boolean> {
    const { projectId } = await this.tasks.read(taskId);
    if ((await this.git.changesSoFar(projectId, taskId)) === undefined) return false;
    return holdsWorkNotLetThrough(flow, runs, await this.commitOf(taskId));
  }

  /** The commit the Task's branch is at, which Continue at its wait lets through. */
  async commitOf(taskId: string): Promise<string> {
    const { projectId } = await this.tasks.read(taskId);
    return (await this.git.head(projectId, taskId)).commit;
  }

  /** Why the Task can't be restarted from the Stage: it would publish past the wait. */
  async restartProblems(
    taskId: string,
    flow: readonly FlowStage[],
    runs: readonly StageRun[],
    stageKey: string,
  ): Promise<readonly string[]> {
    if (!waitsBeforePublishing(await this.tasks.read(taskId))) return [];
    if (!reachesPublishWithoutWaiting(flow, stageKey)) return [];
    if (!(await this.hasSomethingToLetThrough(taskId, flow, runs))) return [];
    return [
      "It would publish work the user hasn't let through: restart from the Gate before Publish, or from an earlier Stage.",
    ];
  }
}
