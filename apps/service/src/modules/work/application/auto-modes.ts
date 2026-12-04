import { Injectable } from "@nestjs/common";
import { taskAutoMode, type TaskAutoMode } from "../domain/auto-mode.js";
import type { Task } from "../domain/task.js";
import { TaskNotFound } from "../domain/task-not-found.js";
import { InitiativeRepository } from "../ports/initiative-repository.js";
import { TaskRepository } from "../ports/task-repository.js";

/**
 * Whether a Task is in Auto mode (spec 2.1.5), and where that comes from: its own switch, else its
 * Initiative's, else Off. The one place the other modules ask, so no one reads the switches apart.
 */
@Injectable()
export class AutoModes {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly initiatives: InitiativeRepository,
  ) {}

  /** The Task's Auto mode now; throws TaskNotFound when there is no such Task. */
  async ofTask(taskId: string): Promise<TaskAutoMode> {
    const task = await this.tasks.find(taskId);
    if (!task) throw new TaskNotFound(taskId);
    return this.ofLoaded(task);
  }

  /** Each Task's Auto mode, by its id, its Initiatives read once. */
  async ofTasks(
    tasks: readonly Pick<Task, "id" | "ownAutoMode" | "initiativeId">[],
  ): Promise<ReadonlyMap<string, TaskAutoMode>> {
    const ids = [...new Set(tasks.flatMap(({ initiativeId }) => initiativeId ?? []))];
    const read = await Promise.all(ids.map((id) => this.initiatives.find(id)));
    const initiatives = new Map(ids.map((id, at) => [id, read[at]] as const));
    return new Map(
      tasks.map((task) => [
        task.id,
        taskAutoMode(
          task,
          task.initiativeId === undefined ? undefined : initiatives.get(task.initiativeId),
        ),
      ]),
    );
  }

  private async ofLoaded(task: Task): Promise<TaskAutoMode> {
    const initiative =
      task.initiativeId === undefined ? undefined : await this.initiatives.find(task.initiativeId);
    return taskAutoMode(task, initiative);
  }
}
