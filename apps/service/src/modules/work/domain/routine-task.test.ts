import { describe, expect, it } from "vitest";
import { byItsRoutine, createRoutineTask, type RoutineTaskOpening } from "./routine-task.js";
import { stateChangeCauseWords, starterWords } from "./state-change.js";
import type { RoutineRunOfTask } from "./task.js";

const RUN: RoutineRunOfTask = {
  routineId: "routine-1",
  title: "Updates",
  number: 12,
  publishing: "waits-for-you",
  usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
};
const OPENING: RoutineTaskOpening = {
  id: "task-1",
  task: { title: "Updates", description: "", projectId: "app", priority: "low", kind: "chore" },
  pipelineId: "chore",
  written: { plan: { plan: "Update them." }, definitionOfDone: ["Tests pass."] },
  autoMode: false,
  run: RUN,
  confirmedBy: { kind: "user", user: { userId: "ann", name: "Ann Lee" } },
};
const AT = new Date("2026-12-28T06:00:00Z");

describe("a Routine's Task", () => {
  it("is Ready as it is made, both parts confirmed, with its own copy of the run", () => {
    const { task, stateChange } = createRoutineTask(OPENING, "a", AT);

    expect(task).toMatchObject({
      id: "task-1",
      state: "ready",
      pipelineId: "chore",
      priority: "low",
      plan: "Update them.",
      planConfirmed: true,
      definitionOfDone: ["Tests pass."],
      definitionOfDoneConfirmed: true,
      ownAutoMode: false,
      createdByTheOffice: true,
      routineRun: RUN,
    });
    expect(stateChange && stateChangeCauseWords(stateChange.by)).toBe(
      "The Office: for the Routine Updates",
    );
  });

  it("is started by its Routine's run", () => {
    expect(starterWords(byItsRoutine(RUN))).toBe("the Routine Updates, run 12");
  });
});
