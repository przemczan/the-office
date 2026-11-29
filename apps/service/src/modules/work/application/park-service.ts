import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import type { Author } from "../domain/author.js";
import type { Task } from "../domain/task.js";
import { dependencyChanges } from "../domain/task-dependencies.js";
import { parkTask, type ParkedWait } from "../domain/task-changes.js";
import { TaskNotFound } from "../domain/task-not-found.js";
import { TaskRefused } from "../domain/task-refused.js";
import { TaskRepository } from "../ports/task-repository.js";
import { TaskLocks } from "./task-locks.js";
import { TaskParks } from "./task-parks.js";
import { TaskService } from "./task-service.js";

/**
 * Park (spec §2.4.5, "Park and Unpark"): holds a started Task as Pause does, but counting against
 * no limit, and names the Tasks it waits for. The queue queues its resume as each wait is added
 * (QueueService), so it rejoins the queue by itself once they are all Done.
 */
@Injectable()
export class ParkService {
  constructor(
    private readonly repository: TaskRepository,
    private readonly tasks: TaskService,
    private readonly parks: TaskParks,
    private readonly taskLocks: TaskLocks,
    private readonly events: EventBus,
  ) {}

  /**
   * Parks the Task, then makes it wait for each of `waitFor`. Every wait is checked before the Task
   * is held, so a refused one leaves the Task as it was.
   */
  async park(id: string, waitFor: readonly string[], by: Author): Promise<Task> {
    const task = await this.read(id);
    const waits = await this.checkedWaits(task, waitFor);
    const publishRunning = await this.parks.refusals(id);
    const { task: parked, event } = await this.taskLocks.run(id, () =>
      this.repository.update(id, (held) => parkTask(held, { publishRunning }, by, waits)),
    );
    if (event) await this.events.publish(event);
    for (const { id: blockerId } of waits) await this.tasks.addDependency(id, blockerId);
    return (await this.repository.find(id)) ?? parked;
  }

  /** The Tasks to wait for, refused as a dependency would be on the Task once it is Parked. */
  private async checkedWaits(task: Task, waitFor: readonly string[]): Promise<ParkedWait[]> {
    const unique = [...new Set(waitFor)];
    const blockers = await this.repository.findAll(unique);
    const missing = unique.filter((id) => !blockers.some((blocker) => blocker.id === id));
    if (missing.length > 0) throw new TaskRefused(["A Task to wait for isn't on the board."]);
    const open = await this.repository.list();
    let considered: Task = { ...task, state: "parked" };
    for (const { id } of blockers) {
      considered = dependencyChanges(considered, id, open).task;
    }
    return blockers.map(({ id, title }) => ({ id, title }));
  }

  private async read(id: string): Promise<Task> {
    const task = await this.repository.find(id);
    if (!task) throw new TaskNotFound(id);
    return task;
  }
}
