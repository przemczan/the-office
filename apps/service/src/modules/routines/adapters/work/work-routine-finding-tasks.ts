import { Injectable } from "@nestjs/common";
import { TaskRefused, TaskService } from "../../../work/index.js";
import type { FindingTask } from "../../domain/routine-finding.js";
import { RoutineRefused } from "../../domain/routine-refused.js";
import { RoutineFindingTasks, type FindingToOpen } from "../../ports/routine-finding-tasks.js";

@Injectable()
export class WorkRoutineFindingTasks extends RoutineFindingTasks {
  constructor(private readonly tasks: TaskService) {
    super();
  }

  async open({ taskId, foundWhileWorkingOn, ...task }: FindingToOpen): Promise<void> {
    try {
      await this.tasks.create(
        { ...task, priority: "normal" },
        { kind: "user", user: null },
        undefined,
        { createdByTheOffice: true, foundWhileWorkingOn },
        taskId,
      );
    } catch (error) {
      if (error instanceof TaskRefused) throw new RoutineRefused(error.reasons);
      throw error;
    }
  }

  async findAll(taskIds: readonly string[]): Promise<readonly FindingTask[]> {
    return (await this.tasks.findAll(taskIds)).map(({ id, title, state }) => ({
      id,
      title,
      state: state === "done" || state === "dropped" ? state : "open",
    }));
  }
}
