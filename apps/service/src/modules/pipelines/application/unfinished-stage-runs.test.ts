import { describe, expect, it } from "vitest";
import type { StageRun } from "../domain/stage-run.js";
import type { TaskStages } from "../domain/task-stages.js";
import type { StageRunRepository } from "../ports/stage-run-repository.js";
import type { TaskStagesRepository } from "../ports/task-stages-repository.js";
import { UnfinishedStageRuns } from "./unfinished-stage-runs.js";

/** A run of `taskId`'s Stage `stageKey`, ended unless `open`. */
function aRun(taskId: string, number: number, stageKey: string, open = false): StageRun {
  return {
    taskId,
    number,
    stageKey,
    outcome: open ? undefined : { status: "done" },
  } as unknown as StageRun;
}

function unfinishedFrom(
  runs: readonly StageRun[],
  stages: Readonly<Record<string, readonly { key: string; name: string }[]>>,
): { readonly reader: UnfinishedStageRuns; readonly asked: string[][] } {
  const asked: string[][] = [];
  const runRepository = {
    listOfTasks: (taskIds: readonly string[]) => {
      asked.push([...taskIds]);
      return Promise.resolve(runs.filter(({ taskId }) => taskIds.includes(taskId)));
    },
  } as unknown as StageRunRepository;
  const taskStages = {
    find: (taskId: string) =>
      Promise.resolve(
        stages[taskId] === undefined
          ? undefined
          : ({ taskId, stages: stages[taskId] } as unknown as TaskStages),
      ),
  } as unknown as TaskStagesRepository;
  return { reader: new UnfinishedStageRuns(runRepository, taskStages), asked };
}

describe("UnfinishedStageRuns", () => {
  it("answers each Task's newest run with no outcome, named by its Stage", async () => {
    const { reader, asked } = unfinishedFrom(
      [
        aRun("one", 1, "plan"),
        aRun("one", 2, "build", true),
        aRun("two", 1, "plan", true),
        aRun("two", 2, "review", true),
        aRun("three", 1, "plan"),
      ],
      {
        one: [
          { key: "plan", name: "Plan" },
          { key: "build", name: "Build" },
        ],
        two: [{ key: "plan", name: "Plan" }],
      },
    );

    const unfinished = await reader.unfinishedOf(["one", "two", "three"]);

    expect(asked).toEqual([["one", "two", "three"]]);
    expect(Object.fromEntries(unfinished)).toEqual({
      one: { number: 2, stageName: "Build" },
      // The Task no longer has the Stage: its key names it.
      two: { number: 2, stageName: "review" },
    });
  });

  it("reads nothing for no Task", async () => {
    const { reader, asked } = unfinishedFrom([], {});

    expect((await reader.unfinishedOf([])).size).toBe(0);
    expect(asked).toEqual([]);
  });
});
