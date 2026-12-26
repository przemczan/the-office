import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeWideLimitChanged } from "../domain/office-limit-events.js";
import { TaskLeftQueue, TaskQueued, TaskQueueReasonsChanged } from "../domain/queue-events.js";
import { queueOrder } from "../domain/queue.js";
import { TaskParked, TaskResumed, TaskStarted, TaskStateChanged } from "../domain/task-events.js";
import { waitsForADesk } from "../domain/task-start.js";
import { DESK_STATES } from "../domain/task-states.js";
import { QueueRepository } from "../ports/queue-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { OfficeLimits } from "./office-limits.js";

export interface DeskTaker {
  readonly taskId: string;
  readonly title: string;
}

/**
 * Whether a desk is free under the Office-wide limit, for work that counts against no limit and
 * gives way to every Task (spec §2.21, "Giving way").
 */
@Injectable()
export class FreeDesks implements OnModuleInit {
  /** The Task that took a desk last, since The Office started. */
  private lastToStart: string | undefined;

  constructor(
    private readonly tasks: TaskRepository,
    private readonly queue: QueueRepository,
    private readonly limits: OfficeLimits,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(TaskStarted, ({ taskId }) => this.tookADesk(taskId));
    this.events.subscribe(TaskResumed, ({ taskId }) => this.tookADesk(taskId));
  }

  /**
   * The Task with the last desk, else the first one queued for a desk, as its turn has yet to come;
   * undefined while a desk is free.
   */
  async takenBy(): Promise<DeskTaker | undefined> {
    const [limit, atDesks, queued] = await Promise.all([
      this.limits.officeWideLimit(),
      this.tasks.summariesIn(DESK_STATES),
      this.queue.list(),
    ]);
    if (atDesks.length >= limit) {
      const last = atDesks.find(({ id }) => id === this.lastToStart) ?? atDesks[0];
      return last && { taskId: last.id, title: last.title };
    }
    const next = queueOrder(queued).find(waitsForADesk);
    const task = next && (await this.tasks.find(next.taskId));
    return task && { taskId: task.id, title: task.title };
  }

  /** Told when a desk may have been taken or freed, or a Task may wait for one. */
  onChange(listener: () => void): void {
    this.events.subscribe(TaskStarted, () => listener());
    this.events.subscribe(TaskResumed, () => listener());
    this.events.subscribe(TaskStateChanged, () => listener());
    this.events.subscribe(TaskParked, () => listener());
    this.events.subscribe(TaskQueued, () => listener());
    this.events.subscribe(TaskLeftQueue, () => listener());
    this.events.subscribe(TaskQueueReasonsChanged, () => listener());
    this.events.subscribe(OfficeWideLimitChanged, () => listener());
  }

  private tookADesk(taskId: string): void {
    this.lastToStart = taskId;
  }
}
