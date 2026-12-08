import type { ProjectWebEvent } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { projectEventInvalidations } from "./projects.ts";
import { taskQueries } from "./work.ts";

function anOperation(taskId: string | null): ProjectWebEvent {
  return {
    type: "project.git-state-operation",
    projectId: "shop",
    taskId,
    occurredAt: "2026-12-08T10:00:00.000Z",
  };
}

describe("project.git-state-operation", () => {
  it("reads the Projects again, and a Task's History when the operation is a Task's", () => {
    const invalidate = projectEventInvalidations["project.git-state-operation"];

    expect(invalidate(anOperation(null))).toEqual([["projects"]]);
    expect(invalidate(anOperation("task-1"))).toEqual([
      ["projects"],
      taskQueries.history("task-1").queryKey,
    ]);
  });
});
