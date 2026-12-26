import { Injectable } from "@nestjs/common";
import { readEach } from "../../../platform/database/fan-out.js";
import {
  routineTaskStandingOf,
  type RoutineTaskStanding,
} from "../domain/routine-task-standing.js";
import { QueueRepository } from "../ports/queue-repository.js";
import { StageResults } from "../ports/stage-results.js";
import { TaskRepository } from "../ports/task-repository.js";
import { TaskTokens } from "../ports/task-tokens.js";

/** Where Routines' Tasks stand, for the Routines' lists of runs (spec 2.20, "Runs"). */
@Injectable()
export class RoutineTaskStandings {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly queue: QueueRepository,
    private readonly stageResults: StageResults,
    private readonly tokens: TaskTokens,
  ) {}

  /** The last Handover note its Stages left; undefined when none did. */
  async lastHandoverNoteOf(taskId: string): Promise<string | undefined> {
    return (await this.stageResults.ofTask(taskId)).handoverNotes.at(-1)?.note;
  }

  /** One for each of the Tasks that is there, the queue and their Stage runs read once. */
  async ofTasks(taskIds: readonly string[]): Promise<readonly RoutineTaskStanding[]> {
    if (taskIds.length === 0) return [];
    const [tasks, queue, outlines] = await Promise.all([
      this.tasks.findAll(taskIds),
      this.queue.list(),
      this.stageResults.outlinesOf(taskIds),
    ]);
    const queueReasons = new Map(queue.map((entry) => [entry.taskId, entry.shortReasons]));
    const runs = new Map(outlines.map((outline) => [outline.taskId, outline.runs]));
    return readEach(tasks, async (task) => {
      const [stateChanges, used] = await Promise.all([
        this.tasks.stateChangesOf(task.id),
        this.tokens.stageTokensSoFar(task.id),
      ]);
      return routineTaskStandingOf(task, {
        queueReasons: queueReasons.get(task.id),
        runs: runs.get(task.id) ?? [],
        stateChanges,
        tokens: used.reduce((sum, { tokens }) => sum + tokens, 0),
      });
    });
  }
}
