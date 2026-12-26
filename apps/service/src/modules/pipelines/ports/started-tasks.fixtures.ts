import type { ProviderOverride } from "../../../../test/test-application.js";
import { TaskService } from "../../work/index.js";
import type { LeftToCheck } from "../domain/definition-of-done-reports.js";
import type { GateDropReason } from "../domain/stage-run.js";
import {
  StartedTasks,
  type AutoModeMerge,
  type ResumedOrDroppedBy,
  type StandInTakingOver,
  type StartedTask,
  type TaskBlocker,
  type UsageWindowRefusal,
  type WalkTaskState,
} from "./started-tasks.js";

/**
 * Work's Tasks on the shared database, listed only from the test's own Projects: as an app starts it
 * takes up every run left running among the Tasks it lists, ending each as The Office restarted
 * during it and walking the Task on with its own engine, so without this one file's app ends
 * another file's running Stages and takes its scripted sessions (apps/service/docs/testing.md).
 */
export class OwnProjectsStartedTasks extends StartedTasks {
  constructor(
    private readonly tasks: StartedTasks,
    private readonly ownProjectIds: () => readonly string[],
  ) {
    super();
  }

  async started(): Promise<readonly StartedTask[]> {
    return this.own(await this.tasks.started());
  }

  async open(): Promise<readonly StartedTask[]> {
    return this.own(await this.tasks.open());
  }

  async ended(): Promise<readonly StartedTask[]> {
    return this.own(await this.tasks.ended());
  }

  async pausedByUsageWindow(): Promise<readonly StartedTask[]> {
    return this.own(await this.tasks.pausedByUsageWindow());
  }

  async onPipelines(pipelineIds: readonly string[]): Promise<readonly StartedTask[]> {
    return this.own(await this.tasks.onPipelines(pipelineIds));
  }

  private own(tasks: readonly StartedTask[]): readonly StartedTask[] {
    const own = this.ownProjectIds();
    return tasks.filter(({ projectId }) => own.includes(projectId));
  }

  read(taskId: string): Promise<StartedTask> {
    return this.tasks.read(taskId);
  }

  find(taskId: string): Promise<StartedTask | undefined> {
    return this.tasks.find(taskId);
  }

  definitionOfDoneOf(taskId: string): Promise<readonly string[]> {
    return this.tasks.definitionOfDoneOf(taskId);
  }

  changeState(
    taskId: string,
    state: Exclude<WalkTaskState, "done">,
    dropReason?: GateDropReason,
  ): Promise<StartedTask> {
    return this.tasks.changeState(taskId, state, dropReason);
  }

  complete(taskId: string, leftToCheck: readonly LeftToCheck[]): Promise<StartedTask> {
    return this.tasks.complete(taskId, leftToCheck);
  }

  completeQuietly(taskId: string): Promise<StartedTask> {
    return this.tasks.completeQuietly(taskId);
  }

  hold(taskId: string, reason: string): Promise<StartedTask> {
    return this.tasks.hold(taskId, reason);
  }

  holdForFireAlarm(taskId: string): Promise<boolean> {
    return this.tasks.holdForFireAlarm(taskId);
  }

  pauseForUsageWindow(taskId: string, refusal: UsageWindowRefusal): Promise<StartedTask> {
    return this.tasks.pauseForUsageWindow(taskId, refusal);
  }

  wentOnOnStandIn(taskId: string, standIn: StandInTakingOver): Promise<unknown> {
    return this.tasks.wentOnOnStandIn(taskId, standIn);
  }

  resume(taskId: string, by: ResumedOrDroppedBy): Promise<StartedTask> {
    return this.tasks.resume(taskId, by);
  }

  restartProblems(taskId: string): Promise<readonly string[]> {
    return this.tasks.restartProblems(taskId);
  }

  restart(
    taskId: string,
    restart: {
      readonly stageName: string;
      readonly by: { readonly userId: string; readonly name: string };
    },
  ): Promise<StartedTask> {
    return this.tasks.restart(taskId, restart);
  }

  dropAsAnswered(
    taskId: string,
    answer: { readonly decisionId: string; readonly by: ResumedOrDroppedBy },
  ): Promise<StartedTask> {
    return this.tasks.dropAsAnswered(taskId, answer);
  }

  waitingFor(taskId: string): Promise<readonly TaskBlocker[]> {
    return this.tasks.waitingFor(taskId);
  }

  markCommitMessagePublished(taskId: string): Promise<unknown> {
    return this.tasks.markCommitMessagePublished(taskId);
  }

  recordAutoModeMerge(taskId: string, merge: AutoModeMerge): Promise<unknown> {
    return this.tasks.recordAutoModeMerge(taskId, merge);
  }
}

/**
 * The started Tasks as the test's own Projects see them, for an app with the whole of Pipelines on
 * Work's Tasks (the composition root); with none, its start takes up nothing.
 */
export function ownProjectsStartedTasks(
  ownProjectIds: () => readonly string[] = () => [],
): ProviderOverride {
  return {
    provide: StartedTasks,
    useFactory: (tasks: TaskService) => new OwnProjectsStartedTasks(tasks, ownProjectIds),
    inject: [TaskService],
  };
}
