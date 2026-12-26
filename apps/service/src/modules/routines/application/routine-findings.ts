import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule as OfficeClock } from "../../../platform/schedule/schedule.js";
import { RoutineChanged } from "../domain/routine-events.js";
import {
  findingKeyOf,
  howFound,
  MOST_OPENED_BY_A_RUN,
  openedATask,
  type FindingTask,
  type RoutineFinding,
  type RunFinding,
} from "../domain/routine-finding.js";
import { RoutineRefused } from "../domain/routine-refused.js";
import type { RoutineRun } from "../domain/routine-run.js";
import type { Routine, RoutineTaskKind } from "../domain/routine.js";
import { RoutineFindingRepository } from "../ports/routine-finding-repository.js";
import { RoutineFindingTasks } from "../ports/routine-finding-tasks.js";
import { RoutineRunRepository } from "../ports/routine-run-repository.js";
import { RoutineLocks } from "./routine-locks.js";
import { Routines } from "./routines.js";

/** What an Agent opens a finding with. */
export interface FindingAsked {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly kind: RoutineTaskKind;
}

/** Where a finding's Task comes from, as its own page shows it. */
export interface FindingOrigin {
  readonly routine: Routine;
  readonly runNumber: number;
  readonly foundAgainBy: readonly number[];
  readonly cameBackFrom: FindingTask | undefined;
}

/**
 * What Routines' runs found that isn't a change to publish (spec 2.20, "Findings"). A finding is
 * kept with its Task's id before the Task is made, so one cut short in between is opened again by
 * its key, and never twice.
 */
@Injectable()
export class RoutineFindings {
  constructor(
    private readonly routines: Routines,
    private readonly runs: RoutineRunRepository,
    private readonly findings: RoutineFindingRepository,
    private readonly tasks: RoutineFindingTasks,
    private readonly locks: RoutineLocks,
    private readonly clock: OfficeClock,
    private readonly events: EventBus,
  ) {}

  /**
   * Keeps what the run of `runTaskId` found, opening its Task unless an earlier one stands for it.
   * Throws RoutineRefused when it can't.
   */
  async open(runTaskId: string, asked: FindingAsked): Promise<RunFinding> {
    const key = findingKeyOf(asked.key);
    if (key === "") throw new RoutineRefused(["The finding key is empty."]);
    const { routineId } = await this.runOf(runTaskId);
    const { projectId } = await this.routines.find(routineId);
    const found = await this.locks.run(projectId, async () =>
      this.openInRun(projectId, await this.runOf(runTaskId), runTaskId, { ...asked, key }),
    );
    await this.events.publish(new RoutineChanged(projectId, routineId));
    return found;
  }

  /** Undefined for a Task no run's finding opened. */
  async originOf(taskId: string): Promise<FindingOrigin | undefined> {
    const findings = await this.findings.ofTask(taskId);
    const opened = findings.find(openedATask);
    if (!opened) return undefined;
    const { cameBackFromTaskId } = opened;
    const [routine, before] = await Promise.all([
      this.routines.find(opened.routineId),
      cameBackFromTaskId === undefined ? [] : this.tasks.findAll([cameBackFromTaskId]),
    ]);
    return {
      routine,
      runNumber: opened.runNumber,
      foundAgainBy: findings
        .filter(({ how }) => how === "found-again")
        .map((each) => each.runNumber),
      cameBackFrom: before[0],
    };
  }

  private async openInRun(
    projectId: string,
    { routineId, number }: RoutineRun,
    runTaskId: string,
    { key, ...asked }: FindingAsked,
  ): Promise<RunFinding> {
    const kept = await this.keptWithTasks(routineId);
    const last = kept.findLast(({ finding }) => finding.key === key);
    if (last?.finding.runNumber === number) {
      return { key, how: last.finding.how, task: last.task };
    }
    const how = howFound(last?.task);
    const finding: RoutineFinding = {
      routineId,
      runNumber: number,
      key,
      how,
      taskId: last && !openedATask({ how }) ? last.task.id : randomUUID(),
      cameBackFromTaskId: how === "came-back" ? last?.task.id : undefined,
      foundAt: this.clock.now(),
    };
    if (openedATask(finding)) {
      refusePastTheMost(kept.filter((each) => each.finding.runNumber === number));
      await this.findings.put(finding);
      await this.tasks.open({
        ...asked,
        taskId: finding.taskId,
        projectId,
        foundWhileWorkingOn: runTaskId,
      });
    } else await this.findings.put(finding);
    const [task] = await this.tasks.findAll([finding.taskId]);
    if (!task) throw new Error(`The finding's Task ${finding.taskId} is gone.`);
    return { key, how, task };
  }

  private async keptWithTasks(routineId: string) {
    const findings = await this.findings.listOf(routineId);
    const tasks = await this.tasks.findAll([...new Set(findings.map(({ taskId }) => taskId))]);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    return findings.flatMap((finding) => {
      const task = byId.get(finding.taskId);
      return task ? [{ finding, task }] : [];
    });
  }

  private async runOf(taskId: string): Promise<RoutineRun> {
    const run = await this.runs.ofTask(taskId);
    if (run) return run;
    throw new RoutineRefused([
      "This Task is no Routine's run, or its Routine was removed, so no finding is kept: name what you found in your Handover note.",
    ]);
  }
}

function refusePastTheMost(inRun: readonly { readonly finding: RoutineFinding }[]): void {
  if (inRun.filter(({ finding }) => openedATask(finding)).length < MOST_OPENED_BY_A_RUN) return;
  throw new RoutineRefused([
    `This run has opened ${MOST_OPENED_BY_A_RUN} findings, the most one run may: name the rest in your Handover note, which the next run reads.`,
  ]);
}
