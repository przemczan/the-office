import { checkYourselfListSchema, taskSchema, type CheckYourselfList } from "@the-office/contracts";
import { expect } from "vitest";
import { TaskService } from "./application/task-service.js";
import type { LeftToCheck } from "./domain/check-yourself.js";
import { TaskStateChanged } from "./domain/task-events.js";
import { TaskRepository } from "./ports/task-repository.js";
import { sendJson, type WorkApplication } from "./work-application.fixtures.js";

export const YOURS: LeftToCheck = {
  number: 2,
  statement: "You check: the banner reads well on a phone.",
  reason: "yours",
  why: undefined,
};
export const OUT_OF_REACH: LeftToCheck = {
  number: 4,
  statement: "The banner shows on the live site.",
  reason: "out-of-reach",
  why: "No session reaches the live site.",
};

/** What the Check yourself tests share, on the app `work` gives. */
export function checkYourselfHttp(work: () => WorkApplication) {
  /** A started Task, as Pipelines finds it when its walk ends. */
  async function aStartedTask(projectId: string): Promise<string> {
    const created = await sendJson(work(), "POST", "/tasks", {
      title: "Offline banner",
      projectId,
      priority: "normal",
    });
    const { id } = taskSchema.parse(await created.json());
    await work()
      .app.get(TaskRepository)
      .update(id, (task) => ({
        task: { ...task, state: "in-progress" },
        event: new TaskStateChanged(id, task.state, "in-progress"),
      }));
    return id;
  }

  /** A Done Task with both statements left to the user, given out of order. */
  async function aDoneTask(projectId: string): Promise<string> {
    const id = await aStartedTask(projectId);
    await work().app.get(TaskService).complete(id, [OUT_OF_REACH, YOURS]);
    return id;
  }

  async function listOf(taskId: string): Promise<CheckYourselfList> {
    return parsed(await sendJson(work(), "GET", `/tasks/${taskId}/check-yourself`));
  }

  function tick(
    taskId: string,
    number: number,
    ticked: boolean,
    headers?: Readonly<Record<string, string>>,
  ): Promise<Response> {
    const path = `/tasks/${taskId}/check-yourself/${number}/tick`;
    return sendJson(work(), "PUT", path, { ticked }, headers);
  }

  function openBugTask(taskId: string, number: number): Promise<Response> {
    return sendJson(work(), "POST", `/tasks/${taskId}/check-yourself/${number}/bug-task`);
  }

  return { aStartedTask, aDoneTask, listOf, tick, openBugTask };
}

/** The list a route answered with. */
export async function parsed(response: Response): Promise<CheckYourselfList> {
  expect(response.status).toBe(200);
  return checkYourselfListSchema.parse(await response.json());
}
