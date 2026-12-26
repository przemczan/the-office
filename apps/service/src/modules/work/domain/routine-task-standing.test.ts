import { describe, expect, it } from "vitest";
import { routineTaskStandingOf, type RoutineStageRun } from "./routine-task-standing.js";
import type { StateChange } from "./state-change.js";
import type { TaskState } from "./task.js";
import { aTask } from "./work.fixtures.js";

const STARTED = new Date("2027-03-01T06:00:00Z");
const ENDED = new Date("2027-03-01T07:00:00Z");
const RAN: RoutineStageRun = {
  openOutOfTriesDecisionId: undefined,
  definitionOfDoneNotMet: false,
  published: undefined,
};
const MERGED = { kind: "merged", commit: "abc1234" } as const;

function change(to: TaskState, at: Date): StateChange {
  return { from: "ready", to, at, by: { kind: "user", user: { userId: "ann", name: "Ann" } } };
}

function standing(
  state: TaskState,
  {
    runs = [RAN],
    queueReasons,
  }: { runs?: RoutineStageRun[]; queueReasons?: readonly string[] } = {},
) {
  return routineTaskStandingOf(aTask({ state, endedAt: ENDED }), {
    runs,
    queueReasons,
    stateChanges: [
      change("in-progress", STARTED),
      change("waiting-on-you", STARTED),
      change("in-progress", ENDED),
    ],
    tokens: 1200,
  });
}

describe("routineTaskStandingOf", () => {
  it("is Queued with what holds it, and Ready once taken out of the queue", () => {
    expect(standing("ready", { queueReasons: ["Desk full"] }).status).toEqual({
      state: "queued",
      reasons: ["Desk full"],
    });
    expect(standing("ready").status).toEqual({ state: "ready" });
  });

  it("is Failed while a Stage is out of tries or the Definition of Done isn't met", () => {
    const outOfTries = { ...RAN, openOutOfTriesDecisionId: "decision-1" };
    const notMet = { ...RAN, definitionOfDoneNotMet: true };

    expect(standing("waiting-on-you", { runs: [outOfTries] }).status.state).toBe("failed");
    expect(standing("waiting-on-you", { runs: [RAN, notMet] }).status.state).toBe("failed");
    expect(standing("waiting-on-you").status.state).toBe("waiting-on-you");
  });

  it("is Published with what shipped last, and Done when nothing did", () => {
    const runs = [{ ...RAN, published: { ...MERGED, commit: "first" } }, RAN];
    expect(standing("done", { runs: [...runs, { ...RAN, published: MERGED }] }).status).toEqual({
      state: "published",
      published: MERGED,
    });
    expect(standing("done").status).toEqual({ state: "done" });
  });

  it("took from its first start to its end, which an open Task doesn't have", () => {
    expect(standing("done")).toMatchObject({ startedAt: STARTED, endedAt: ENDED, tokens: 1200 });
    expect(standing("in-progress").endedAt).toBeUndefined();
  });
});
