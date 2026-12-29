import { Injectable } from "@nestjs/common";
import type { DoneTaskEstimate } from "../domain/done-task-estimate.js";
import { TaskRepository } from "../ports/task-repository.js";

/** The Usage estimates done Tasks started with, for Stats (spec 2.11.2). */
@Injectable()
export class DoneTaskEstimates {
  constructor(private readonly tasks: TaskRepository) {}

  /** The Tasks that are Done, since `since` when given, archived ones too. */
  doneSince(since: Date | undefined): Promise<readonly DoneTaskEstimate[]> {
    return this.tasks.doneTaskEstimates(since);
  }

  /** When the Task of the oldest kept estimate started; undefined while none is kept. */
  keptSince(): Promise<Date | undefined> {
    return this.tasks.estimatesKeptSince();
  }
}
