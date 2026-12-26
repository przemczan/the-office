import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { DayUsageCounted, UsageWindowsRead, type EngineId } from "../../engine/index.js";
import { pastRoutineCap } from "../domain/cap-waits.js";
import { byItsRoutine, hasResumeToQueue, parkForRoutineCap } from "../domain/routine-task.js";
import type { TaskSummary } from "../domain/task.js";
import { TaskRepository } from "../ports/task-repository.js";
import { TaskStageRunsNow } from "../ports/task-stage-runs-now.js";
import { StartConditionsReader } from "./start-conditions.js";
import { StartService } from "./start-service.js";
import { TaskLocks } from "./task-locks.js";

/**
 * Parks a Routine's Task once the use of the engine its Agent Stage runs on passes the Routine's cap
 * (spec §2.20, "Parked by the cap"), as each new reading of the engine tells, and queues its resume,
 * which the queue starts once the cap lets it.
 */
@Injectable()
export class RoutineCapParks implements OnModuleInit {
  private readonly logger = new Logger(RoutineCapParks.name);

  constructor(
    private readonly tasks: TaskRepository,
    private readonly stageRuns: TaskStageRunsNow,
    private readonly conditions: StartConditionsReader,
    private readonly starts: StartService,
    private readonly taskLocks: TaskLocks,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(UsageWindowsRead, ({ engineId }) => this.parkRunningOn(engineId));
    this.events.subscribe(DayUsageCounted, ({ engineId }) => this.parkRunningOn(engineId));
  }

  /** As The Office starts: queues each resume a stop came before, once its Task was parked. */
  async start(): Promise<void> {
    for (const task of await this.tasks.summariesIn(["parked"])) {
      if (hasResumeToQueue(task)) await this.queueResume(task.id);
    }
  }

  /**
   * Parks the Task when `engineId`, which its next Agent Stage runs on, is past its Routine's cap.
   * Whether it parked it.
   */
  async holdForRoutineCap(taskId: string, engineId: EngineId): Promise<boolean> {
    return this.parkIfPast(taskId, engineId, async () => true);
  }

  private async parkRunningOn(engineId: EngineId): Promise<void> {
    const capped = (await this.tasks.summariesIn(["in-progress"])).filter(isCapped);
    if (capped.length === 0) return;
    const runs = await this.stageRuns.unfinishedOf(capped.map(({ id }) => id));
    for (const { id } of capped) {
      if (runs.get(id)?.engineId !== engineId) continue;
      await this.parkIfPast(id, engineId, () => this.runsOn(id, engineId));
    }
  }

  /** Judged holding the Task's lock, as a Start or a git-state operation on it may be under way. */
  private async parkIfPast(
    taskId: string,
    engineId: EngineId,
    stillApplies: () => Promise<boolean>,
  ): Promise<boolean> {
    const event = await this.taskLocks.run(taskId, async () => {
      const task = await this.tasks.find(taskId);
      if (!task || !isCapped(task)) return undefined;
      const { usage } = await this.conditions.of(task);
      if (!pastRoutineCap(usage, engineId) || !(await stillApplies())) return undefined;
      return (await this.tasks.update(taskId, parkForRoutineCap)).event;
    });
    if (!event) return false;
    this.logger.log(`Task ${taskId}: parked, as ${engineId}'s use passed its Routine's cap.`);
    await this.events.publish(event);
    await this.queueResume(taskId);
    return true;
  }

  private async runsOn(taskId: string, engineId: EngineId): Promise<boolean> {
    return (await this.stageRuns.unfinishedOf([taskId])).get(taskId)?.engineId === engineId;
  }

  /** One that can't join the queue leaves the Task Parked, for the user or the next start. */
  private async queueResume(taskId: string): Promise<void> {
    const task = await this.tasks.find(taskId);
    if (!task?.routineRun || !hasResumeToQueue(task)) return;
    try {
      await this.starts.start(taskId, { onOverlap: undefined }, byItsRoutine(task.routineRun));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Task ${taskId}'s resume didn't join the queue: ${reason}`);
    }
  }
}

/** Whether a Routine's cap still rules the Task. */
function isCapped({ routineRun }: Pick<TaskSummary, "routineRun">): boolean {
  return routineRun !== undefined && !routineRun.usageCapLifted;
}
