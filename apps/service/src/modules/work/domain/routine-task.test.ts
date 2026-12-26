import { describe, expect, it } from "vitest";
import {
  byItsRoutine,
  createRoutineTask,
  hasResumeToQueue,
  parkForRoutineCap,
  resumeJoinedQueue,
  type RoutineTaskOpening,
} from "./routine-task.js";
import { stateChangeCauseWords, starterWords } from "./state-change.js";
import type { RoutineRunOfTask, Task } from "./task.js";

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

describe("parkForRoutineCap", () => {
  const { task } = createRoutineTask(OPENING, "a", AT);
  const running: Task = { ...task, state: "in-progress" };

  it("parks the running Task by The Office, its resume still to join the queue", () => {
    const parked = parkForRoutineCap(running);

    expect(parked?.task.state).toBe("parked");
    expect(parked?.event).toMatchObject({ from: "in-progress", byRoutineCap: true });
    expect(parked?.stateChange && stateChangeCauseWords(parked.stateChange.by)).toBe(
      "The Office: the Routine's cap was passed",
    );
    expect(parked && hasResumeToQueue(parked.task)).toBe(true);
    const joined = parked && resumeJoinedQueue(parked.task);
    expect(joined && hasResumeToQueue(joined)).toBe(false);
  });

  it("leaves a Task that isn't running, no Routine made, or whose cap the user lifted", () => {
    expect(parkForRoutineCap({ ...running, state: "paused" })).toBeUndefined();
    expect(parkForRoutineCap({ ...running, routineRun: undefined })).toBeUndefined();
    expect(
      parkForRoutineCap({ ...running, routineRun: { ...RUN, usageCapLifted: true } }),
    ).toBeUndefined();
  });
});
