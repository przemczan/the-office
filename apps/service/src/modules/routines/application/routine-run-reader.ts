import { Injectable } from "@nestjs/common";
import {
  madeTaskIdOf,
  taskIdOf,
  type RoutineRun,
  type RoutineRunRead,
} from "../domain/routine-run.js";
import { RoutineRunRepository } from "../ports/routine-run-repository.js";
import { RoutineRunTasks } from "../ports/routine-run-tasks.js";

/** What a Routine shows of its runs beside its own fields. */
export interface LatestRuns {
  readonly last: RoutineRunRead | undefined;
  /** The run whose Task is still open; undefined when none is. */
  readonly open: RoutineRunRead | undefined;
}

/** A Routine's runs with where their Tasks stand now (spec 2.20, "Runs"). */
@Injectable()
export class RoutineRunReader {
  constructor(
    private readonly runs: RoutineRunRepository,
    private readonly tasks: RoutineRunTasks,
  ) {}

  /** Newest first. */
  async listOf(routineId: string): Promise<readonly RoutineRunRead[]> {
    return this.readAll(await this.runs.listOf(routineId));
  }

  async read(run: RoutineRun): Promise<RoutineRunRead> {
    return (await this.readAll([run]))[0] ?? { run, task: undefined };
  }

  async latestOf(routineId: string): Promise<LatestRuns> {
    const runs = await this.runs.listOf(routineId);
    const openTask = await this.openTaskAmong(runs);
    const last = runs[0];
    const open = openTask && runs.find((run) => madeTaskIdOf(run) === openTask.id);
    const read = await this.readAll([...new Set([last, open])].flatMap((run) => run ?? []));
    const readOf = (run: RoutineRun | undefined) => read.find((each) => each.run === run);
    return { last: readOf(last), open: readOf(open) };
  }

  /** Every run's Task counts, as an earlier Dropped one may have been reopened. */
  openTaskAmong(runs: readonly RoutineRun[]) {
    return this.tasks.openAmong(runs.flatMap((run) => madeTaskIdOf(run) ?? []));
  }

  private async readAll(runs: readonly RoutineRun[]): Promise<readonly RoutineRunRead[]> {
    const taskIds = [...new Set(runs.flatMap((run) => taskIdOf(run) ?? []))];
    const standings = new Map(
      (await this.tasks.standingsOf(taskIds)).map((standing) => [standing.taskId, standing]),
    );
    return runs.map((run) => ({ run, task: standings.get(taskIdOf(run) ?? "") }));
  }
}
