import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { Author } from "../domain/author.js";
import { orderAfter } from "../domain/manual-order.js";
import { TaskLeftQueue } from "../domain/queue-events.js";
import {
  archiveNotStarted,
  byItsRoutine,
  createRoutineTask,
  dropNotStarted,
  hasNeverMoved,
  whyNotStarted,
  type RoutineTaskOpening,
} from "../domain/routine-task.js";
import { RoutineTaskNotStarted } from "../domain/task-events.js";
import type { Task } from "../domain/task.js";
import { TaskRefused } from "../domain/task-refused.js";
import { KnownProjects } from "../ports/known-projects.js";
import { QueueRepository } from "../ports/queue-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { StartService } from "./start-service.js";
import { TaskLocks } from "./task-locks.js";

/** What opening a run's Task came to: started or queued, or why it couldn't start. */
export type RoutineTaskOpened =
  | { readonly kind: "opened" }
  | { readonly kind: "not-started"; readonly reasons: readonly string[] };

/**
 * Makes and starts the Tasks of Routines' runs (spec §2.20, "A due run"). A Start that is refused,
 * at once or as its turn in the queue comes, Drops and archives the Task, so nothing is left on the
 * board and the Routine's next run isn't Skipped.
 */
@Injectable()
export class RoutineTasks implements OnModuleInit {
  private readonly logger = new Logger(RoutineTasks.name);

  constructor(
    private readonly tasks: TaskRepository,
    private readonly projects: KnownProjects,
    private readonly queue: QueueRepository,
    private readonly starts: StartService,
    private readonly taskLocks: TaskLocks,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(TaskLeftQueue, async ({ taskId, why, refusals }) => {
      if (why !== "refused") return;
      const task = await this.tasks.find(taskId);
      if (!task?.routineRun || !(await this.isStillToStart(task))) return;
      await this.endNotStarted(taskId, refusals);
      await this.events.publish(new RoutineTaskNotStarted(taskId, refusals));
    });
  }

  /**
   * Makes the run's Task and starts it as any Start, or queues it; `startedBy` is the user who
   * pressed Run now, else its Routine is named. Safe to repeat with the same id until it answered:
   * each step is taken only while it is missing, and a Task that has moved on is left as it is.
   */
  async open(opening: RoutineTaskOpening, startedBy?: Author): Promise<RoutineTaskOpened> {
    try {
      const task = (await this.tasks.find(opening.id)) ?? (await this.make(opening));
      const notStarted = whyNotStarted(task, await this.tasks.stateChangesOf(task.id));
      if (notStarted) return { kind: "not-started", reasons: [notStarted] };
      if ((await this.isQueued(task.id)) || !(await this.isStillToStart(task))) {
        return { kind: "opened" };
      }
      await this.starts.start(
        task.id,
        { onOverlap: "queue-behind" },
        startedBy ?? byItsRoutine(opening.run),
      );
      return { kind: "opened" };
    } catch (error) {
      if (!(error instanceof TaskRefused)) throw error;
      return this.refused(opening.id, error.reasons);
    }
  }

  private async make(opening: RoutineTaskOpening): Promise<Task> {
    const { projectId } = opening.task;
    if (!(await this.projects.find(projectId))) {
      throw new TaskRefused([`There is no Project "${projectId}".`]);
    }
    const { task, event } = await this.tasks.create((takenOrders) =>
      createRoutineTask(opening, orderAfter(takenOrders), this.schedule.now()),
    );
    await this.events.publish(event);
    return task;
  }

  /** A refusal stands unless the user's own Start won: the Task has started or is queued by now. */
  private async refused(taskId: string, reasons: readonly string[]): Promise<RoutineTaskOpened> {
    const task = await this.tasks.find(taskId);
    if (task && ((await this.isQueued(taskId)) || !(await this.isStillToStart(task)))) {
      return { kind: "opened" };
    }
    if (task) await this.endNotStarted(taskId, reasons);
    return { kind: "not-started", reasons };
  }

  private async endNotStarted(taskId: string, reasons: readonly string[]): Promise<void> {
    this.logger.log(`The Routine's Task ${taskId} couldn't start: ${reasons.join(" ")}`);
    await this.taskLocks.run(taskId, async () => {
      const dropped = await this.tasks.update(taskId, (task) => dropNotStarted(task, reasons));
      if (!dropped.event) return;
      await this.events.publish(dropped.event);
      const now = this.schedule.now();
      const archived = await this.tasks.update(taskId, (task) => archiveNotStarted(task, now));
      if (archived.event) await this.events.publish(archived.event);
    });
  }

  private async isStillToStart(task: Task): Promise<boolean> {
    return task.state === "ready" && hasNeverMoved(await this.tasks.stateChangesOf(task.id));
  }

  private async isQueued(taskId: string): Promise<boolean> {
    return (await this.queue.list()).some((queued) => queued.taskId === taskId);
  }
}
