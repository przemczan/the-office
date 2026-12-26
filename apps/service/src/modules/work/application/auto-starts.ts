import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { TaskLeftQueue, TaskNotStartedInAutoMode } from "../domain/queue-events.js";
import { hasNeverMoved } from "../domain/routine-task.js";
import { BY_AUTO_MODE } from "../domain/state-change.js";
import { isPublishingTask } from "../domain/task.js";
import {
  TaskAddedToInitiative,
  TaskAutoModeSet,
  TaskCreated,
  TaskInitiativeAutoModeChanged,
  TaskStateChanged,
} from "../domain/task-events.js";
import { TaskRefused } from "../domain/task-refused.js";
import { QueueRepository } from "../ports/queue-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { AutoModes } from "./auto-modes.js";
import { StartService } from "./start-service.js";

/**
 * Auto mode's Start (spec 2.1.5, "Auto mode"): a Ready Task in Auto mode starts, or joins the
 * queue, without anyone pressing Start. It reacts only to a Task becoming Ready, to a Publishing
 * Task being made, and to Auto mode reaching a Task that is Ready, so a Task the user took out of
 * the queue stays out, and Start over and Reopen leave the Task to the user.
 *
 * It asks Start as the user would, and never past the usage caps or the limits: whatever holds the
 * Task queues it, and a refusal leaves it Ready, with `TaskNotStartedInAutoMode` for the user.
 */
@Injectable()
export class AutoStarts implements OnModuleInit {
  private readonly logger = new Logger(AutoStarts.name);

  constructor(
    private readonly autoModes: AutoModes,
    private readonly tasks: TaskRepository,
    private readonly queue: QueueRepository,
    private readonly starts: StartService,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(TaskStateChanged, async ({ taskId, from, to }) => {
      if (to === "ready" && (from === "backlog" || from === "planning")) {
        await this.startByItself(taskId);
      }
    });
    this.events.subscribe(TaskCreated, async ({ task }) => {
      if (task.state === "ready" && isPublishingTask(task)) await this.startByItself(task.id);
    });
    this.events.subscribe(TaskAutoModeSet, ({ taskId }) => this.startByItself(taskId));
    this.events.subscribe(TaskInitiativeAutoModeChanged, ({ taskId }) =>
      this.startByItself(taskId),
    );
    this.events.subscribe(TaskAddedToInitiative, ({ taskId }) => this.startByItself(taskId));
    // A queued Task's turn that met a refusal left the queue, still Ready.
    this.events.subscribe(TaskLeftQueue, async ({ taskId, why, refusals }) => {
      if (why !== "refused" || (await this.isEndedByItsRoutine(taskId))) return;
      if ((await this.autoModes.ofTask(taskId)).on) {
        await this.events.publish(new TaskNotStartedInAutoMode(taskId, refusals));
      }
    });
  }

  /** A Routine's Task that never started is Dropped and told as its run's (`RoutineTasks`). */
  private async isEndedByItsRoutine(taskId: string): Promise<boolean> {
    const task = await this.tasks.find(taskId);
    if (!task?.routineRun) return false;
    return task.state === "dropped" || hasNeverMoved(await this.tasks.stateChangesOf(taskId));
  }

  /** Starts or queues the Task when it is Ready, not queued and in Auto mode; else does nothing. */
  private async startByItself(taskId: string): Promise<void> {
    try {
      const task = await this.tasks.find(taskId);
      if (task?.state !== "ready" || (await this.isQueued(taskId))) return;
      if (!(await this.autoModes.ofTask(taskId)).on) return;
      await this.starts.start(taskId, { onOverlap: "queue-behind" }, BY_AUTO_MODE);
    } catch (error) {
      if (error instanceof TaskRefused) await this.refused(taskId, error.reasons);
      else this.logger.error(`Auto mode couldn't start Task ${taskId}: ${String(error)}`);
    }
  }

  /** A refusal stands unless a racing Start won: the Task, read again, is no longer Ready or is queued. */
  private async refused(taskId: string, reasons: readonly string[]): Promise<void> {
    const task = await this.tasks.find(taskId);
    if (task?.state !== "ready" || (await this.isQueued(taskId))) return;
    await this.events.publish(new TaskNotStartedInAutoMode(taskId, reasons));
  }

  private async isQueued(taskId: string): Promise<boolean> {
    return (await this.queue.list()).some((queued) => queued.taskId === taskId);
  }
}
