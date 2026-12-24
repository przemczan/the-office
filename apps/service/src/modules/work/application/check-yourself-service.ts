import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { Author, UserRef } from "../domain/author.js";
import {
  bugTaskFromStatement,
  notOnTheListWords,
  type CheckYourselfPlace,
  type CheckYourselfStatement,
} from "../domain/check-yourself.js";
import type { Task } from "../domain/task.js";
import { TaskCheckYourselfChanged } from "../domain/task-events.js";
import { TaskRefused } from "../domain/task-refused.js";
import { CheckYourselfRepository } from "../ports/check-yourself-repository.js";
import { TaskService } from "./task-service.js";

/**
 * A Done Task's Check yourself list (spec §2.1.3), archived or not: the user ticks what they
 * checked, and a statement that turned out wrong becomes one Bug Task. Throws TaskNotFound when
 * there is no such Task, and TaskRefused for a statement not on its list.
 */
@Injectable()
export class CheckYourselfService {
  constructor(
    private readonly repository: CheckYourselfRepository,
    private readonly tasks: TaskService,
    private readonly events: EventBus,
    private readonly schedule: Schedule,
  ) {}

  /** In the Definition of Done's order; empty for a Task with no list. */
  async read(taskId: string): Promise<readonly CheckYourselfStatement[]> {
    const { id } = await this.tasks.read(taskId);
    return this.repository.of(id);
  }

  /** Ticks or unticks the statement; one ticked already keeps its first tick. Answers the list. */
  async tick(
    place: CheckYourselfPlace,
    ticked: boolean,
    by: UserRef,
  ): Promise<readonly CheckYourselfStatement[]> {
    await this.statementAt(place);
    const changed = ticked
      ? await this.repository.tick(place, by, this.schedule.now())
      : await this.repository.untick(place);
    if (changed) await this.events.publish(new TaskCheckYourselfChanged(place.taskId));
    return this.repository.of(place.taskId);
  }

  /**
   * Opens a Backlog Bug Task from the statement, found while working on its Task and caused by it.
   * Refused, naming the first, when it has one; the creation itself judges that, so two calls at
   * once open one.
   */
  async openBugTask(place: CheckYourselfPlace, by: Author): Promise<Task> {
    const source = await this.tasks.read(place.taskId);
    const bug = await this.tasks.create(
      bugTaskFromStatement(source, await this.statementAt(place)),
      by,
      undefined,
      { causedBy: source.id, foundWhileWorkingOn: source.id, openedFrom: place },
    );
    await this.events.publish(new TaskCheckYourselfChanged(source.id));
    return bug;
  }

  private async statementAt({
    taskId,
    number,
  }: CheckYourselfPlace): Promise<CheckYourselfStatement> {
    const statement = (await this.read(taskId)).find((each) => each.number === number);
    if (!statement) throw new TaskRefused([notOnTheListWords(number)]);
    return statement;
  }
}
