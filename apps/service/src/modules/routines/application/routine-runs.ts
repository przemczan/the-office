import { randomUUID } from "node:crypto";
import { Injectable, Logger, Optional, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule as OfficeClock } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { RoutineChanged, RoutineCouldNotStart } from "../domain/routine-events.js";
import { RoutineRefused } from "../domain/routine-refused.js";
import {
  passedDueTimes,
  type RoutineRun,
  type RoutineRunRead,
  type RoutineRunStart,
  type RunNowBy,
} from "../domain/routine-run.js";
import type { Routine } from "../domain/routine.js";
import { RoutineRunRepository } from "../ports/routine-run-repository.js";
import { RoutineRunTasks } from "../ports/routine-run-tasks.js";
import { RoutineLocks } from "./routine-locks.js";
import { RoutineRunReader } from "./routine-run-reader.js";
import { Routines } from "./routines.js";

/** How many of its newest runs a Routine keeps (spec 2.20, Defaults). */
const RUNS_KEPT = 50;

type RunAsked = Pick<RoutineRun, "dueAt" | "dueTimes" | "ranBy">;

export interface RoutineRunList {
  /** Newest first. */
  readonly runs: readonly RoutineRunRead[];
  /** Undefined while no run ended Done, or when it isn't known. */
  readonly nextLooksFrom: string | undefined;
  /** Each merged commit's page on the code host, by the commit; one on no known host is left out. */
  readonly commitUrls: ReadonlyMap<string, string>;
}

/**
 * The runs of Routines (spec 2.20, "A due run"). A run is recorded with its Task's id before the
 * Task is made, and opened again at the next look until that answered, so a restart in between makes
 * neither two Tasks nor none.
 */
@Injectable()
export class RoutineRuns implements OnModuleInit {
  private readonly logger = new Logger(RoutineRuns.name);

  constructor(
    private readonly routines: Routines,
    private readonly runs: RoutineRunRepository,
    private readonly tasks: RoutineRunTasks,
    private readonly reader: RoutineRunReader,
    private readonly locks: RoutineLocks,
    private readonly clock: OfficeClock,
    private readonly events: EventBus,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    this.tasks.onMoved(async (taskId) => {
      const run = await this.runs.ofTask(taskId);
      if (run) await this.announce(await this.routines.find(run.routineId));
    });
    this.tasks.onStarted(async (taskId) => {
      const run = await this.runs.ofTask(taskId);
      if (run) await this.runs.forgetTold(run.routineId);
    });
    this.tasks.onNotStarted(async (taskId, reasons) => {
      const run = await this.runs.ofTask(taskId);
      if (run) await this.couldNotStart(await this.routines.find(run.routineId), run, reasons);
    });
  }

  /** Newest first; throws RoutineNotFound. */
  async listOf(routineId: string): Promise<readonly RoutineRunRead[]> {
    await this.routines.find(routineId);
    return this.reader.listOf(routineId);
  }

  /** The runs with the commit the next one looks from and their commits' pages; throws RoutineNotFound. */
  async listForPage(routineId: string): Promise<RoutineRunList> {
    const { projectId } = await this.routines.find(routineId);
    const runs = await this.reader.listOf(routineId);
    const [nextLooksFrom, commitUrls] = await Promise.all([
      this.reader.lookedAt(projectId, runs),
      this.reader.mergedCommitUrls(projectId, runs),
    ]);
    return { runs, nextLooksFrom, commitUrls };
  }

  /** Opens the runs cut short, then makes a run of every Routine that is due. */
  async runDue(): Promise<void> {
    if (this.testInstance.on) return;
    const cutShort = (await this.runs.opening()).map(({ routineId }) => routineId);
    const on = (await this.routines.on()).map(({ id }) => id);
    for (const id of new Set([...cutShort, ...on])) {
      await this.withRoutine(id, async (routine) => {
        await this.openCutShort(routine);
        await this.runIfDue(routine);
      });
    }
  }

  /**
   * Starts a run by hand, On or Off, moving no due time; refused while the Routine isn't confirmed
   * or its last Task is open. Throws RoutineNotFound.
   */
  async runNow(routineId: string, ranBy: RunNowBy): Promise<RoutineRunRead> {
    const { projectId } = await this.routines.find(routineId);
    return this.locks.run(projectId, async () => {
      const routine = await this.routines.find(routineId);
      await this.openCutShort(routine);
      await this.refuseRunNow(routine);
      return this.reader.read(
        await this.run(routine, { dueAt: this.clock.now(), dueTimes: 1, ranBy }),
      );
    });
  }

  /** Throws what `runNow` would refuse, starting nothing. */
  async checkRunNow(routineId: string): Promise<void> {
    await this.refuseRunNow(await this.routines.find(routineId));
  }

  private async refuseRunNow(routine: Routine): Promise<void> {
    if (this.testInstance.on) {
      throw new RoutineRefused(["A test instance of The Office runs no Routine."]);
    }
    if (!routine.confirmation) {
      throw new RoutineRefused([
        "Its Plan, Definition of Done and Pipeline aren't confirmed: confirm them first.",
      ]);
    }
    const open = await this.openTaskOf(routine);
    if (open) throw new RoutineRefused([`Its last Task, "${open.title}", is still open.`]);
  }

  /** One Routine's failure is logged and leaves the others their turn; the next look tries again. */
  private async withRoutine(
    id: string,
    work: (routine: Routine) => Promise<unknown>,
  ): Promise<void> {
    try {
      const { projectId } = await this.routines.find(id);
      await this.locks.run(projectId, async () => work(await this.routines.find(id)));
    } catch (error) {
      this.logger.error(
        `The Routine ${id} couldn't be run`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async runIfDue(routine: Routine): Promise<void> {
    const passed = passedDueTimes(routine, await this.runs.lastDueAt(routine.id), this.clock.now());
    if (!passed) return;
    await this.run(routine, { dueAt: passed.latest, dueTimes: passed.count, ranBy: undefined });
  }

  private async run(routine: Routine, asked: RunAsked): Promise<RoutineRun> {
    const start = await this.startOf(routine);
    const run = await this.runs.add(
      { id: randomUUID(), routineId: routine.id, ...asked, start },
      RUNS_KEPT,
    );
    if (start.kind === "opening") await this.open(routine, run, start.taskId);
    else if (start.kind === "could-not-start") await this.tell(routine, start.reasons);
    await this.announce(routine);
    return (await this.runs.listOf(routine.id)).find(({ id }) => id === run.id) ?? run;
  }

  private async startOf(routine: Routine): Promise<RoutineRunStart> {
    const open = await this.openTaskOf(routine);
    if (open) return { kind: "skipped", openTaskId: open.id };
    const problems = await this.routines.whyItCannotRun(routine);
    if (problems.length > 0) {
      const reasons = problems.map(({ reason }) => reason);
      return { kind: "could-not-start", taskId: undefined, reasons };
    }
    return { kind: "opening", taskId: randomUUID() };
  }

  private async openTaskOf({ id }: Routine) {
    return this.reader.openTaskAmong(await this.runs.listOf(id));
  }

  private async openCutShort(routine: Routine): Promise<void> {
    for (const run of await this.runs.listOf(routine.id)) {
      if (run.start.kind !== "opening") continue;
      await this.open(routine, run, run.start.taskId);
      await this.announce(routine);
    }
  }

  private async open(routine: Routine, run: RoutineRun, taskId: string): Promise<void> {
    if (!routine.confirmation) {
      // Changed since the run was cut short: a Task already made goes on, and none is made now.
      if (await this.tasks.openAmong([taskId])) await this.runs.markOpened(run.id);
      else {
        await this.couldNotStart(routine, run, ["It was changed before its run started."]);
      }
      return;
    }
    const opened = await this.tasks.open({ taskId, number: run.number, ranBy: run.ranBy }, routine);
    if (opened.kind === "opened") await this.runs.markOpened(run.id);
    else await this.couldNotStart(routine, run, opened.reasons);
  }

  private async couldNotStart(
    routine: Routine,
    run: RoutineRun,
    reasons: readonly string[],
  ): Promise<void> {
    await this.runs.markCouldNotStart(run.id, reasons);
    await this.tell(routine, reasons);
    await this.announce(routine);
  }

  private async tell({ id, projectId, title }: Routine, reasons: readonly string[]): Promise<void> {
    if (!(await this.runs.tellOnce(id, reasons.join(" ")))) return;
    await this.events.publish(new RoutineCouldNotStart(projectId, id, title, reasons));
  }

  private announce({ id, projectId }: Routine): Promise<void> {
    return this.events.publish(new RoutineChanged(projectId, id));
  }
}
