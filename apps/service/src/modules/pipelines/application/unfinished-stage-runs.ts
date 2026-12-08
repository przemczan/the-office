import { Injectable } from "@nestjs/common";
import { StageRunRepository } from "../ports/stage-run-repository.js";
import { TaskStagesRepository } from "../ports/task-stages-repository.js";

/** A Task's Stage run that hasn't ended, with its Stage's name. */
export interface UnfinishedStageRun {
  readonly number: number;
  /** Its Stage's name in the Task's Stages; its key when the Task no longer has it. */
  readonly stageName: string;
}

/** Which Tasks' Stage runs haven't ended, as Work's git state names them (spec §5.5). */
@Injectable()
export class UnfinishedStageRuns {
  constructor(
    private readonly runs: StageRunRepository,
    private readonly taskStages: TaskStagesRepository,
  ) {}

  /** Each of `taskIds` with a run that has no outcome yet, its newest such run, by Task id. */
  async unfinishedOf(taskIds: readonly string[]): Promise<ReadonlyMap<string, UnfinishedStageRun>> {
    if (taskIds.length === 0) return new Map();
    const runs = await this.runs.listOfTasks(taskIds);
    const newest = new Map<string, { readonly number: number; readonly stageKey: string }>();
    for (const run of runs) {
      if (run.outcome !== undefined) continue;
      const known = newest.get(run.taskId);
      if (known === undefined || known.number < run.number) newest.set(run.taskId, run);
    }
    const unfinished = new Map<string, UnfinishedStageRun>();
    await Promise.all(
      [...newest].map(async ([taskId, { number, stageKey }]) => {
        const stages = (await this.taskStages.find(taskId))?.stages;
        const stageName = stages?.find(({ key }) => key === stageKey)?.name ?? stageKey;
        unfinished.set(taskId, { number, stageName });
      }),
    );
    return unfinished;
  }
}
