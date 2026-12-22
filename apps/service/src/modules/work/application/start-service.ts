import type { Author } from "../domain/author.js";
import type { Starter } from "../domain/state-change.js";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { isInitiativePaused } from "../domain/initiative-pause.js";
import { QueueOrderChanged } from "../domain/queue-events.js";
import { startOrQueue, type OverlapChoice, type Starting } from "../domain/queue.js";
import type { Task, TaskSummary } from "../domain/task.js";
import { blockingTasks } from "../domain/task-dependencies.js";
import { overlapsOf, type Overlap } from "../domain/task-overlap.js";
import { startPastUsageCaps, type StartPastUsageCaps } from "../domain/start-past-usage-caps.js";
import type { UsageCapsChoice } from "../domain/stand-ins-at-start.js";
import { startPastLimits, type StartPastLimits } from "../domain/start-past-limits.js";
import {
  startReasons,
  usageOnStandIns,
  type LimitsChoice,
  type StartReasons,
} from "../domain/task-start.js";
import { TaskNotFound } from "../domain/task-not-found.js";
import { TaskRefused } from "../domain/task-refused.js";
import { branchHoldProblems, STATES_A_START_WEIGHS } from "../domain/task-states.js";
import type { UsageEstimate } from "../domain/usage-estimate.js";
import { FireAlarmRepository } from "../ports/fire-alarm-repository.js";
import { InitiativeRepository } from "../ports/initiative-repository.js";
import { QueueRepository } from "../ports/queue-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { WaitRepository } from "../ports/wait-repository.js";
import { initiativeWaitHolds, type WaitRecord } from "../domain/waits-for.js";
import { StartConditionsReader } from "./start-conditions.js";
import { StartsSinceReading } from "./starts-since-reading.js";
import { HeldBranches } from "./held-branches.js";
import { TaskLocks } from "./task-locks.js";
import { UsageEstimates } from "./usage-estimates.js";

/**
 * Why the Task can't start now, the blockers still holding it back, the started Tasks it overlaps
 * and what it is expected to use, for the Task page's Start.
 */
export interface StartCheck extends StartReasons {
  readonly blockers: readonly TaskSummary[];
  /**
   * The Ideas and Initiatives not yet Done its Initiative waits for: like a blocker, it can only
   * queue, never start anyway (spec 2.1.5, "A waiting Initiative's Tasks are held").
   */
  readonly initiativeWaits: readonly WaitRecord[];
  readonly overlaps: readonly Overlap[];
  /** Undefined with no measure ticked. */
  readonly usageEstimate: UsageEstimate | undefined;
  /** Undefined unless only its usage holds it. */
  readonly pastUsageCaps: StartPastUsageCaps | undefined;
  /** Undefined unless the Office-wide limit or the Project limit holds it. */
  readonly pastLimits: StartPastLimits | undefined;
}

/**
 * The user's answers at Start: to an Overlap, and whether to start anyway past the usage caps or
 * the limits.
 */
export interface StartChoices {
  readonly onOverlap: OverlapChoice;
  readonly usageCaps?: UsageCapsChoice;
  readonly limits?: LimitsChoice;
}

/**
 * Start, the user's call on a Ready Task (spec §2.1, §9): refused with the reasons, queued when
 * only a blocker, its Initiative's waits, the fire alarm, a limit or the user's choice to queue
 * behind an Overlap stands in the way, or the Task moves to In progress and TaskStarted tells
 * Pipelines to make its own Stages and run them.
 */
@Injectable()
export class StartService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly queue: QueueRepository,
    private readonly conditions: StartConditionsReader,
    private readonly fireAlarm: FireAlarmRepository,
    private readonly initiatives: InitiativeRepository,
    private readonly usageEstimates: UsageEstimates,
    private readonly startsSinceReading: StartsSinceReading,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    private readonly heldBranches: HeldBranches,
    private readonly taskLocks: TaskLocks,
    private readonly waits: WaitRepository,
  ) {}

  async start(
    id: string,
    { onOverlap, usageCaps, limits }: StartChoices,
    by: Starter,
  ): Promise<Starting> {
    // Judged and queued holding the Task's lock, so a git-state operation on its worktree
    // (TaskGitState) has ended first and the Start is judged on the Task's state after it.
    const starting = await this.taskLocks.run(id, async () => {
      const task = await this.read(id);
      const [conditions, estimatesAtStart] = await Promise.all([
        this.conditions.of(task),
        // A Parked Task's resume keeps the estimate its Start saved.
        task.state === "parked"
          ? new Map<string, UsageEstimate>()
          : this.usageEstimates.estimatesAtStart([task]),
      ]);
      const started = await this.queue.start(
        id,
        (taskInHold, held, queue, blockers) =>
          startOrQueue(taskInHold, conditions, held, queue, {
            now: this.schedule.now(),
            onOverlap,
            usageCaps,
            limits,
            blockers,
            by,
          }),
        estimatesAtStart,
      );
      if (started.kind === "started") {
        this.startsSinceReading.record(
          this.schedule.now(),
          usageOnStandIns(conditions, usageCaps).usage.estimate,
        );
      }
      return started;
    });
    const event = starting.kind === "started" ? starting.change.event : starting.event;
    if (event) await this.events.publish(event);
    if (starting.kind === "queued" && starting.replaced.length > 0) {
      await this.events.publish(new QueueOrderChanged());
    }
    return starting;
  }

  /**
   * Unpark (spec §2.4.5, "Park and Unpark"): queues the Parked Task's resume, which starts at once
   * when nothing holds it. Refused for a Task that isn't Parked.
   */
  async unpark(id: string, choices: StartChoices, by: Author): Promise<Starting> {
    const task = await this.read(id);
    if (task.state !== "parked") throw new TaskRefused(["Only a Parked Task can be unparked."]);
    const branchHeld = branchHoldProblems(await this.heldBranches.of(task));
    if (branchHeld.length > 0) throw new TaskRefused(branchHeld);
    return this.start(id, choices, by);
  }

  /** What Start would meet now, for the Task page to show beside Start; all empty when nothing. */
  async check(id: string): Promise<StartCheck> {
    const task = await this.read(id);
    const [weighed, blockers, queue] = await Promise.all([
      this.tasks.summariesIn(STATES_A_START_WEIGHS),
      task.blockedBy.length === 0 ? [] : this.tasks.findAll(task.blockedBy),
      this.queue.list(),
    ]);
    const queued = queue.find(({ taskId }) => taskId === task.id);
    const conditions = await this.conditions.of(task);
    const initiativeWaits = await this.initiativeWaits(task);
    const held = {
      startedTasks: weighed,
      blockers,
      fireAlarmOn: (await this.fireAlarm.read()).on,
      initiativePaused: await this.initiativePaused(task),
      initiativeWaits: initiativeWaitHolds(initiativeWaits),
    };
    return {
      ...startReasons(task, conditions, held),
      pastUsageCaps: startPastUsageCaps(task, conditions, held),
      pastLimits: startPastLimits(task, conditions, held, queued),
      blockers: blockingTasks(blockers),
      initiativeWaits,
      overlaps: overlapsOf(task, weighed),
      usageEstimate: await this.usageEstimates.of(task, weighed),
    };
  }

  private async initiativePaused({ initiativeId }: Task): Promise<boolean> {
    if (initiativeId === undefined) return false;
    const initiative = await this.initiatives.find(initiativeId);
    return initiative !== undefined && isInitiativePaused(initiative);
  }

  /** The records the Task's Initiative still waits for, which hold its Start. */
  private async initiativeWaits({ initiativeId }: Task): Promise<readonly WaitRecord[]> {
    if (initiativeId === undefined) return [];
    const holding = await this.waits.holdingFor([initiativeId]);
    return holding.get(initiativeId) ?? [];
  }

  private async read(id: string): Promise<Task> {
    const task = await this.tasks.find(id);
    if (!task) throw new TaskNotFound(id);
    return task;
  }
}
