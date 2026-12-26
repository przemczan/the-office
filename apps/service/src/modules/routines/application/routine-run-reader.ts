import { Injectable } from "@nestjs/common";
import type { RunFinding } from "../domain/routine-finding.js";
import {
  endedDone,
  madeTaskIdOf,
  taskIdOf,
  type RoutineRun,
  type RoutineRunRead,
} from "../domain/routine-run.js";
import { RoutineFindingRepository } from "../ports/routine-finding-repository.js";
import { RoutineFindingTasks } from "../ports/routine-finding-tasks.js";
import { RoutineProjects } from "../ports/routine-projects.js";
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
    private readonly findings: RoutineFindingRepository,
    private readonly findingTasks: RoutineFindingTasks,
    private readonly projects: RoutineProjects,
  ) {}

  /** Newest first. */
  async listOf(routineId: string): Promise<readonly RoutineRunRead[]> {
    return this.readAll(routineId, await this.runs.listOf(routineId));
  }

  async read(run: RoutineRun): Promise<RoutineRunRead> {
    return (await this.readAll(run.routineId, [run]))[0] ?? { run, task: undefined, findings: [] };
  }

  /**
   * The commit the newest of the runs that ended Done looked at (spec 2.20, "What a run knows of the
   * last one"); undefined while none did, or when it isn't known.
   */
  async lookedAt(projectId: string, runs: readonly RoutineRunRead[]): Promise<string | undefined> {
    const taskId = runs.find(endedDone)?.task?.taskId;
    return taskId === undefined ? undefined : this.projects.startedFrom(projectId, taskId);
  }

  /** Where the code host shows each commit the runs merged, by the commit. */
  mergedCommitUrls(
    projectId: string,
    runs: readonly RoutineRunRead[],
  ): Promise<ReadonlyMap<string, string>> {
    const commits = runs.flatMap(({ task }) =>
      task?.status.state === "published" && task.status.published.kind === "merged"
        ? [task.status.published.commit]
        : [],
    );
    return this.projects.commitUrls(projectId, commits);
  }

  /** What each run found, by the run's number; a finding whose Task was never made is left out. */
  async findingsByRun(routineId: string): Promise<ReadonlyMap<number, readonly RunFinding[]>> {
    const findings = await this.findings.listOf(routineId);
    const tasks = await this.findingTasks.findAll([
      ...new Set(findings.map(({ taskId }) => taskId)),
    ]);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const byRun = new Map<number, RunFinding[]>();
    for (const { runNumber, key, how, taskId } of findings) {
      const task = byId.get(taskId);
      if (task) byRun.set(runNumber, [...(byRun.get(runNumber) ?? []), { key, how, task }]);
    }
    return byRun;
  }

  async latestOf(routineId: string): Promise<LatestRuns> {
    const runs = await this.runs.listOf(routineId);
    const openTask = await this.openTaskAmong(runs);
    const last = runs[0];
    const open = openTask && runs.find((run) => madeTaskIdOf(run) === openTask.id);
    const read = await this.readAll(
      routineId,
      [...new Set([last, open])].flatMap((run) => run ?? []),
    );
    const readOf = (run: RoutineRun | undefined) => read.find((each) => each.run === run);
    return { last: readOf(last), open: readOf(open) };
  }

  /** Every run's Task counts, as an earlier Dropped one may have been reopened. */
  openTaskAmong(runs: readonly RoutineRun[]) {
    return this.tasks.openAmong(runs.flatMap((run) => madeTaskIdOf(run) ?? []));
  }

  private async readAll(
    routineId: string,
    runs: readonly RoutineRun[],
  ): Promise<readonly RoutineRunRead[]> {
    const taskIds = [...new Set(runs.flatMap((run) => taskIdOf(run) ?? []))];
    const [standings, findings] = await Promise.all([
      this.tasks.standingsOf(taskIds),
      this.findingsByRun(routineId),
    ]);
    const byTask = new Map(standings.map((standing) => [standing.taskId, standing]));
    return runs.map((run) => ({
      run,
      task: byTask.get(taskIdOf(run) ?? ""),
      findings: findings.get(run.number) ?? [],
    }));
  }
}
