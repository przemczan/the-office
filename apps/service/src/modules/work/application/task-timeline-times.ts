import { Injectable } from "@nestjs/common";
import { authorWords } from "../domain/author.js";
import {
  stateChangeCauseWords,
  type StateChange,
  type StateChangeCause,
} from "../domain/state-change.js";
import type { QueueStay } from "../domain/queue.js";
import { isPublishingTask } from "../domain/task.js";
import { QueueRepository } from "../ports/queue-repository.js";
import { TaskService } from "./task-service.js";

/** What Work keeps of when a Task moved and queued, as its Timeline reads it (spec §2.1.8). */
export interface TaskTimelineRecord {
  /** In the order they were made, `by` naming who or what made each. */
  readonly moves: readonly {
    readonly from: string | undefined;
    readonly to: string;
    readonly at: Date;
    readonly by: string;
    readonly byTheQueue: boolean;
  }[];
  readonly queueStays: readonly QueueStay[];
  readonly publishingTask: boolean;
}

@Injectable()
export class TaskTimelineTimes {
  constructor(
    private readonly tasks: TaskService,
    private readonly queue: QueueRepository,
  ) {}

  /** Throws TaskNotFound for no such Task. */
  async timesOf(taskId: string): Promise<TaskTimelineRecord> {
    const [task, changes, queueStays] = await Promise.all([
      this.tasks.read(taskId),
      this.tasks.stateChangesOf(taskId),
      this.queue.staysOf(taskId),
    ]);
    return { moves: changes.map(toMove), queueStays, publishingTask: isPublishingTask(task) };
  }
}

function toMove({ from, to, at, by }: StateChange): TaskTimelineRecord["moves"][number] {
  return { from, to, at, by: movedByWords(by), byTheQueue: by.kind === "queue" };
}

/** Who made the move, without what a way back did: the Timeline says that as the stretch's kind. */
function movedByWords(cause: StateChangeCause): string {
  return "wayBack" in cause ? authorWords(cause) : stateChangeCauseWords(cause);
}
