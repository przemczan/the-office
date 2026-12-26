import { Injectable } from "@nestjs/common";
import type { RunFinding } from "../domain/routine-finding.js";
import { endedDone, type RoutineRunRead } from "../domain/routine-run.js";
import type { Routine } from "../domain/routine.js";
import { RoutineProjects } from "../ports/routine-projects.js";
import { RoutineRunRepository } from "../ports/routine-run-repository.js";
import { RoutineRunTasks } from "../ports/routine-run-tasks.js";
import { RoutineRunReader } from "./routine-run-reader.js";
import { Routines } from "./routines.js";

/** What a run is told of its Routine (spec 2.20, "What a run knows of the last one"). */
export interface RunBrief {
  readonly routine: Routine;
  readonly run: RoutineRunRead;
  /** The last run before it that ended Done; undefined when none did. */
  readonly lastFinished: LastFinishedRun | undefined;
  /** The Routine's findings so far, each once by its key, as last found. */
  readonly findings: readonly RunFinding[];
}

export interface LastFinishedRun {
  readonly read: RoutineRunRead;
  /** What it looked at, and whether the run's branch still has it; undefined when not known. */
  readonly commit: { readonly id: string; readonly inHistory: boolean } | undefined;
  readonly handoverNote: string | undefined;
}

@Injectable()
export class RoutineBriefs {
  constructor(
    private readonly routines: Routines,
    private readonly runs: RoutineRunRepository,
    private readonly reader: RoutineRunReader,
    private readonly tasks: RoutineRunTasks,
    private readonly projects: RoutineProjects,
  ) {}

  /** Undefined for a Task that is no run's. */
  async forTask(taskId: string): Promise<RunBrief | undefined> {
    const kept = await this.runs.ofTask(taskId);
    if (!kept) return undefined;
    const [routine, reads, byRun] = await Promise.all([
      this.routines.find(kept.routineId),
      this.reader.listOf(kept.routineId),
      this.reader.findingsByRun(kept.routineId),
    ]);
    const run = reads.find((read) => read.run.id === kept.id);
    if (!run) return undefined;
    const earlier = reads.filter((read) => read.run.number < kept.number);
    return {
      routine,
      run,
      lastFinished: await this.lastFinishedOf(routine.projectId, taskId, earlier),
      findings: [
        ...new Map([...byRun.values()].flat().map((finding) => [finding.key, finding])).values(),
      ],
    };
  }

  private async lastFinishedOf(
    projectId: string,
    taskId: string,
    earlier: readonly RoutineRunRead[],
  ): Promise<LastFinishedRun | undefined> {
    const read = earlier.find(endedDone);
    if (!read?.task) return undefined;
    const [id, handoverNote] = await Promise.all([
      this.reader.lookedAt(projectId, earlier),
      this.tasks.lastHandoverNoteOf(read.task.taskId),
    ]);
    return {
      read,
      commit:
        id === undefined
          ? undefined
          : { id, inHistory: await this.projects.startedAfter(projectId, taskId, id) },
      handoverNote,
    };
  }
}
