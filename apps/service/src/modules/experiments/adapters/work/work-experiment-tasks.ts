import { Injectable } from "@nestjs/common";
import { toolWrittenAfter } from "../../../../platform/events/tool-behind.js";
import { TaskRefused, TaskService } from "../../../work/index.js";
import { ExperimentRefused } from "../../domain/experiment-refused.js";
import type { SetUpBy } from "../../domain/experiment.js";
import type { TaskOfTry } from "../../domain/try-task.js";
import { ExperimentTasks, type TaskToMake } from "../../ports/experiment-tasks.js";

@Injectable()
export class WorkExperimentTasks extends ExperimentTasks {
  constructor(private readonly tasks: TaskService) {
    super();
  }

  async make({ id, experiment, number, by, ...given }: TaskToMake): Promise<TaskOfTry> {
    try {
      const { title, state, createdAt } = await this.tasks.create(
        { ...given, priority: "normal" },
        creatorOf(by),
        undefined,
        { fromTry: { experimentId: experiment.id, experimentTitle: experiment.title, number } },
        id,
      );
      return { id, title, state, number, createdAt };
    } catch (error) {
      if (error instanceof TaskRefused) throw new ExperimentRefused(error.reasons);
      throw error;
    }
  }

  async of(experimentId: string): Promise<readonly TaskOfTry[]> {
    const tasks = await this.tasks.fromExperiment(experimentId);
    return tasks.flatMap(({ id, title, state, createdAt, fromTry }) =>
      fromTry ? [{ id, title, state, createdAt, number: fromTry.number }] : [],
    );
  }

  forget(experimentId: string): Promise<void> {
    return this.tasks.forgetExperiment(experimentId);
  }
}

function creatorOf(by: SetUpBy): Parameters<TaskService["create"]>[1] {
  if (by.kind === "user") return { kind: "user", user: { userId: by.userId, name: by.name } };
  const afterTool = toolWrittenAfter();
  return { kind: "person", roleKey: by.roleKey, ...(afterTool && { afterTool }) };
}
