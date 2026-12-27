import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ScheduledExitCancelled } from "../../office-updates/index.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import { UsageWindowReset, UsageWindowsRead, UsageWindowUsedUp } from "../../engine/index.js";
import { RoleCardChanged } from "../../people/index.js";
import { ProjectLimitChanged } from "../../projects/index.js";
import { AllClearGiven } from "../domain/fire-alarm-events.js";
import { IdeaDropped, IdeaRestored } from "../domain/idea-events.js";
import { InitiativeResumed, InitiativeStateChanged } from "../domain/initiative-events.js";
import type { InitiativeState } from "../domain/initiative.js";
import { WaitAdded, WaitRemoved, WaitsChangedOnShaping } from "../domain/wait-events.js";
import { OfficeWideLimitChanged, UsageSettingsChanged } from "../domain/office-limit-events.js";
import { nextCapRelease } from "../domain/cap-waits.js";
import {
  moveInQueue,
  moveToTopOfQueue,
  moveUpInQueue,
  putBlockersFirst,
  queueOrder,
  releaseQueue,
  type QueuedTask,
  type QueueReordering,
  type ToolStartHold,
} from "../domain/queue.js";
import type { QueueTarget, QueueTie, TiedInQueue } from "../domain/queue-order.js";
import {
  QueueOrderChanged,
  TaskLeftQueue,
  TaskQueued,
  TaskQueueReasonsChanged,
} from "../domain/queue-events.js";
import type { StartConditions } from "../domain/task-start.js";
import {
  TaskAddedToInitiative,
  TaskDependencyAdded,
  TaskDependencyRemoved,
  TaskParked,
  TaskStateChanged,
  TaskTakenOutOfInitiative,
} from "../domain/task-events.js";
import { TaskRefused } from "../domain/task-refused.js";
import { QueueRepository, type EstimatesAtStart } from "../ports/queue-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { blockingTasks } from "../domain/task-dependencies.js";
import { StartService } from "./start-service.js";
import { StartConditionsReader } from "./start-conditions.js";
import { ToolStartHolds } from "./tool-start-holds.js";
import { StartsSinceReading } from "./starts-since-reading.js";
import { UsageEstimates } from "./usage-estimates.js";

/** An Initiative in these no longer holds the Initiatives waiting for it. */
const ENDED_INITIATIVE_STATES: ReadonlySet<InitiativeState> = new Set(["done", "dropped"]);

/** A Task tied to the ones moved in the queue, as a blocker or as a waiting Task. */
export interface TaskTiedInQueue {
  readonly id: string;
  readonly title: string;
  readonly as: QueueTie;
}

/** What moving Tasks in the queue did. */
export interface MovedInQueue {
  readonly changed: boolean;
  /** The Tasks not asked for that moved with them, in the queue's order. */
  readonly movedAlong: readonly TaskTiedInQueue[];
  /** Those that kept their place and stopped the move short, in the queue's order. */
  readonly stayedWith: readonly TaskTiedInQueue[];
}

/**
 * The one Office-wide queue for Start (spec §2.1, "A queue for Start"): its Tasks start by
 * themselves, first place first among those that can, whenever a blocker may have ended, a desk, a
 * Project or a person may have freed up or a cap may allow it; the user takes one out or moves
 * them. A queued blocker always stays above the Tasks waiting for it (`queue-order.ts`). The queue is
 * kept, so it releases on after a restart.
 */
@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  /** The next release for the caps holding a waiting Task. */
  private capRelease: Wait | undefined;

  constructor(
    private readonly queue: QueueRepository,
    private readonly tasks: TaskRepository,
    private readonly conditions: StartConditionsReader,
    private readonly startsSinceReading: StartsSinceReading,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
    private readonly starts: StartService,
    private readonly usageEstimates: UsageEstimates,
    private readonly toolStartHolds: ToolStartHolds,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(TaskStateChanged, async ({ taskId, from, to }) => {
      if (from === "ready" || from === "parked") await this.leaveReady(taskId);
      // From any state: a blocker may end before it ever started.
      if (to === "done" || to === "dropped") await this.release();
    });
    // A Parked Task frees its desk, and counts against no limit.
    this.events.subscribe(TaskParked, () => this.release());
    // A queued Task may be free of its last blocker.
    this.events.subscribe(TaskDependencyRemoved, () => this.release());
    // Or held by one more, which its reasons name.
    this.events.subscribe(TaskDependencyAdded, async ({ taskId }) => {
      await this.queueResumeOfParked(taskId);
      await this.putBlockersFirst();
      await this.release();
    });
    // A queued Task may leave a paused Initiative, or join one, which its reasons name.
    this.events.subscribe(TaskAddedToInitiative, () => this.release());
    this.events.subscribe(TaskTakenOutOfInitiative, () => this.release());
    this.events.subscribe(OfficeWideLimitChanged, () => this.release());
    // A Project's limit may have been raised.
    this.events.subscribe(ProjectLimitChanged, () => this.release());
    // A cap may have been raised, or its measure unticked.
    this.events.subscribe(UsageSettingsChanged, () => this.release());
    // A person's Task limit may have been raised.
    this.events.subscribe(RoleCardChanged, () => this.release());
    // What Start queued while the fire alarm was on waits no longer.
    this.events.subscribe(AllClearGiven, () => this.release());
    // Nor what it queued while the Task's Initiative was paused.
    this.events.subscribe(InitiativeResumed, () => this.release());
    // A waiting Initiative's queued Tasks wait no longer once the last of its waits is met or
    // removed; a wait added or holding again (an Idea restored, an Initiative brought back) is named
    // in their reasons (spec §2.1.5, "A waiting Initiative's Tasks are held").
    this.events.subscribe(WaitAdded, () => this.release());
    this.events.subscribe(WaitRemoved, () => this.release());
    this.events.subscribe(WaitsChangedOnShaping, () => this.release());
    this.events.subscribe(IdeaDropped, () => this.release());
    this.events.subscribe(IdeaRestored, () => this.release());
    this.events.subscribe(InitiativeStateChanged, async ({ from, to }) => {
      if (ENDED_INITIATIVE_STATES.has(from) || ENDED_INITIATIVE_STATES.has(to)) {
        await this.release();
      }
    });
    // Nor what it queued while an Office update or restart was scheduled.
    this.events.subscribe(ScheduledExitCancelled, () => this.release());
    // The reading shows what the Tasks started before it use of its engine, so their estimates
    // there count no more.
    this.events.subscribe(UsageWindowsRead, ({ engineId, readAt }) => {
      this.startsSinceReading.forgetUntil(engineId, readAt);
      return this.release();
    });
    // A used-up usage window holds the queued Tasks on its engine, which their reasons name, until
    // its reset; the release for that reset is set with the caps' (setCapRelease).
    this.events.subscribe(UsageWindowUsedUp, () => this.release());
    this.events.subscribe(UsageWindowReset, () => this.release());
    // A Task a cap holds sets the release for when the cap resets.
    this.events.subscribe(TaskQueued, () => this.release());
  }

  onModuleDestroy(): void {
    this.capRelease?.cancel();
  }

  /** The queue, first place first. */
  async list(): Promise<QueuedTask[]> {
    return queueOrder(await this.queue.list());
  }

  /**
   * The one release: starts every queued Task that can start now, first place first, and takes out
   * those whose turn met a reason that refuses Start. While the fire alarm is on, each waits.
   */
  async release(): Promise<void> {
    const { conditions, estimatesAtStart, toolHolds } = await this.readQueued();
    const { started, startedEstimates, refused, reasonsChanged, capResets } =
      await this.queue.release(
        (queue, held) =>
          releaseQueue(queue, { ...held, toolHolds }, (taskId) => conditions.get(taskId)),
        estimatesAtStart,
      );
    const startedAt = this.schedule.now();
    for (const { task } of started) {
      const estimate = startedEstimates.get(task.id);
      if (estimate) this.startsSinceReading.record(startedAt, estimate);
    }
    this.setCapRelease(capResets, this.weighedAt(conditions));
    for (const { task, event } of started) {
      await this.events.publish(new TaskLeftQueue(task.id, "started"));
      await this.events.publish(event);
    }
    for (const { taskId, refusals } of refused) {
      this.logger.log(`Task ${taskId} left the queue: ${refusals.join(" ")}`);
      await this.events.publish(new TaskLeftQueue(taskId, "refused", refusals));
    }
    for (const taskId of reasonsChanged) {
      await this.events.publish(new TaskQueueReasonsChanged(taskId));
    }
  }

  /** Take out of the queue: the Task stays Ready. Refuses one that isn't queued. */
  async takeOut(taskId: string): Promise<void> {
    if (!(await this.queue.takeOut(taskId)))
      throw new TaskRefused(["The Task isn't in the queue."]);
    await this.events.publish(new TaskLeftQueue(taskId, "taken-out"));
  }

  /** Move up: past the nearest Task ahead that isn't one of its own blockers, which come along. */
  async moveUp(taskId: string): Promise<MovedInQueue> {
    return this.moved(
      await this.reorder((queue, blockers) => moveUpInQueue(queue, blockers, taskId)),
    );
  }

  /** Move to top: ahead of every other queued Task but its own blockers, which come along. */
  async moveToTop(taskId: string): Promise<MovedInQueue> {
    return this.moved(
      await this.reorder((queue, blockers) => moveToTopOfQueue(queue, blockers, taskId)),
    );
  }

  /** Moves the Tasks together, just before or just after another queued one, in their order. */
  async move(taskIds: readonly string[], target: QueueTarget): Promise<MovedInQueue> {
    return this.moved(
      await this.reorder((queue, blockers) => moveInQueue(queue, blockers, taskIds, target)),
    );
  }

  /**
   * Puts each queued blocker above the Tasks waiting for it: after a dependency is added, and once
   * as the service starts, for a queue saved before the rule.
   */
  async putBlockersFirst(): Promise<void> {
    await this.reorder(putBlockersFirst);
  }

  private async reorder(
    change: Parameters<QueueRepository["reorder"]>[0],
  ): Promise<QueueReordering> {
    const reordering = await this.queue.reorder(change);
    if (reordering.replaced.length > 0) await this.events.publish(new QueueOrderChanged());
    return reordering;
  }

  private async moved({
    replaced,
    movedAlong,
    stayedWith,
  }: QueueReordering): Promise<MovedInQueue> {
    const tied = [...movedAlong, ...stayedWith].map(({ taskId }) => taskId);
    const tasks = tied.length === 0 ? [] : await this.tasks.findAll(tied);
    const titles = new Map(tasks.map(({ id, title }) => [id, title]));
    const named = (ties: readonly TiedInQueue[]): TaskTiedInQueue[] =>
      ties.map(({ taskId, as }) => ({ id: taskId, title: titles.get(taskId) ?? taskId, as }));
    return {
      changed: replaced.length > 0,
      movedAlong: named(movedAlong),
      stayedWith: named(stayedWith),
    };
  }

  /**
   * A Parked Task given a Task to wait for has its resume queued, held by it, so it rejoins the
   * queue by itself once every one it waits for is Done (spec §2.4.5, "Park and Unpark").
   */
  private async queueResumeOfParked(taskId: string): Promise<void> {
    const task = await this.tasks.find(taskId);
    if (task?.state !== "parked") return;
    if ((await this.queue.list()).some((queued) => queued.taskId === taskId)) return;
    const blockers = await this.tasks.findAll(task.blockedBy);
    if (blockingTasks(blockers).length === 0) return;
    await this.starts.start(taskId, { onOverlap: undefined }, { kind: "user", user: null });
  }

  private async leaveReady(taskId: string): Promise<void> {
    if (await this.queue.takeOut(taskId)) {
      await this.events.publish(new TaskLeftQueue(taskId, "left-ready"));
    }
  }

  /**
   * An hour before, and at, the next reset that frees a Task a cap or a used-up usage window holds.
   * The next release counts from when the caps were weighed: a moment that passed since then
   * releases at once, rather than holding the Task until the next one.
   */
  private setCapRelease(capResets: readonly Date[], weighed: Date): void {
    this.capRelease?.cancel();
    const releaseAt = nextCapRelease(capResets, weighed);
    this.capRelease =
      releaseAt &&
      this.schedule.once("The release for a cap's reset", releaseAt, () => this.release());
  }

  /** The earliest moment the queued Tasks' caps were weighed at; now when none was. */
  private weighedAt(conditions: ReadonlyMap<string, StartConditions>): Date {
    const moments = [...conditions.values()].map(({ usage }) => usage.now.getTime());
    return moments.length === 0 ? this.schedule.now() : new Date(Math.min(...moments));
  }

  /**
   * What each queued Task's Start weighs, and the Usage estimate each would start with; read before
   * the hold, as Start reads them: they live in other modules.
   */
  private async readQueued(): Promise<{
    readonly conditions: Map<string, StartConditions>;
    readonly estimatesAtStart: EstimatesAtStart;
    readonly toolHolds: ReadonlyMap<string, ToolStartHold>;
  }> {
    const queue = await this.queue.list();
    if (queue.length === 0) {
      return { conditions: new Map(), estimatesAtStart: new Map(), toolHolds: new Map() };
    }
    const taskIds = queue.map(({ taskId }) => taskId);
    const toolIds = queue.flatMap(({ queuedBy }) =>
      queuedBy.kind === "tool" ? [queuedBy.tool.toolId] : [],
    );
    const byId = new Map((await this.tasks.findAll(taskIds)).map((task) => [task.id, task]));
    const queued = taskIds.flatMap((taskId) => byId.get(taskId) ?? []);
    const [conditions, estimatesAtStart, toolHolds] = await Promise.all([
      this.conditions.ofEach(queued),
      // A Parked Task's resume keeps the estimate its Start saved.
      this.usageEstimates.estimatesAtStart(queued.filter(({ state }) => state !== "parked")),
      this.toolStartHolds.of(new Set(toolIds)),
    ]);
    return { conditions, estimatesAtStart, toolHolds };
  }
}
