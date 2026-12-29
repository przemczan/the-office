import { describe, expect, it } from "vitest";
import { agentStage, gate, publishStage, scriptStage } from "./stage.fixtures.js";
import { aStageRun } from "./stage-run.fixtures.js";
import type { StageRun } from "./stage-run.js";
import { taskTimeline, type TaskMove, type TimelineRecords } from "./task-timeline.js";

const at = (minute: number): Date => new Date(Date.UTC(2026, 11, 22, 9, minute));
const STAGES = [agentStage(), scriptStage(), gate(), publishStage()];

function run(number: number, stageKey: string, from: number, to?: number, more = {}): StageRun {
  return aStageRun({
    number,
    stageKey,
    startedAt: at(from),
    endedAt: to === undefined ? undefined : at(to),
    ...(to === undefined && { outcome: undefined }),
    runEnvironmentWaits: [],
    ...more,
  });
}

function move(from: string | undefined, to: string, minute: number, more = {}): TaskMove {
  return { from, to, at: at(minute), by: "the user Ann", byTheQueue: false, ...more };
}

function timeline(records: Partial<TimelineRecords> & { moves: readonly TaskMove[] }) {
  const { moves, ...rest } = records;
  return taskTimeline({
    stages: STAGES,
    runs: [],
    decisions: [],
    now: at(600),
    times: { moves, queueStays: [], publishingTask: false },
    ...rest,
  });
}

/** Each stretch as "kind stage round minutes". */
const told = (start: ReturnType<typeof timeline>[number] | undefined): string[] =>
  (start?.stretches ?? []).map(
    ({ kind, stageKey = "queue", round = 0, from, to }) =>
      `${kind} ${stageKey} ${round} ${(+to - +from) / 60_000}`,
  );

describe("a Task's Timeline", () => {
  it("has no start for a Task that hasn't started", () => {
    expect(
      timeline({ moves: [move(undefined, "backlog", 0), move("backlog", "ready", 1)] }),
    ).toEqual([]);
  });

  it("goes from the queue through the runs to the Gate, every minute once", () => {
    const [start] = timeline({
      times: {
        moves: [
          move("backlog", "planning", 0),
          move("planning", "ready", 5),
          move("ready", "in-progress", 30, { byTheQueue: true }),
          move("in-progress", "waiting-on-you", 50),
          move("waiting-on-you", "in-progress", 80),
          move("in-progress", "done", 95),
        ],
        queueStays: [{ joinedAt: at(10), leftAt: at(30), waits: [{ reasons: ["No desk."] }] }],
        publishingTask: false,
      },
      moves: [],
      runs: [
        run(1, "implement", 30, 40),
        run(2, "tests", 40, 50, {
          runEnvironmentWaits: [{ from: at(40).toISOString(), to: at(46).toISOString() }],
        }),
        run(3, "gate", 50, 50, { gateAction: { kind: "continue" } }),
        run(4, "publish", 80, 95),
      ],
    });
    expect(told(start)).toEqual([
      "queued queue 0 20",
      "working implement 1 10",
      "queued tests 1 6",
      "working tests 1 4",
      "waiting-on-you gate 1 30",
      "working publish 1 15",
    ]);
    expect(start?.stretches[0]?.what).toBe("No desk.");
    expect(start?.planning.map(({ from, to }) => [from, to])).toEqual([[at(0), at(5)]]);
    expect(start).toMatchObject({ running: false, partlyKept: false, from: at(10), to: at(95) });
  });

  it("keeps the round over a Decision, counts a pause first and tells the Decision as also", () => {
    const [start] = timeline({
      moves: [
        move("ready", "in-progress", 0),
        move("in-progress", "waiting-on-you", 10),
        move("waiting-on-you", "parked", 20),
        move("parked", "waiting-on-you", 40),
        move("waiting-on-you", "in-progress", 50),
      ],
      decisions: [
        {
          id: "decision-1",
          threadId: "thread-1",
          question: "Which date?",
          waits: [{ consultant: undefined, from: at(9), to: at(50) }],
        },
      ],
      runs: [run(1, "implement", 0, 10), run(2, "implement", 50)],
      now: at(55),
    });
    expect(told(start)).toEqual([
      "working implement 1 10",
      "waiting-on-you implement 1 10",
      "paused implement 1 20",
      "waiting-on-you implement 1 10",
      "working implement 1 5",
    ]);
    expect(start?.stretches[2]).toMatchObject({
      what: "Parked by the user Ann.",
      also: [{ kind: "waiting-on-you", from: at(20), to: at(40) }],
    });
    expect(start?.running).toBe(true);
  });

  it("says who parked a Task a used-up usage window had paused", () => {
    const refused = {
      windowWords: "5-hour window",
      engineName: "Claude Code",
      resetsAt: at(90).toISOString(),
    };
    const [start] = timeline({
      moves: [
        move("ready", "in-progress", 0),
        move("in-progress", "paused", 10, { by: "its engine's usage window" }),
        move("paused", "parked", 20),
      ],
      runs: [
        run(1, "implement", 0, 10, {
          outcome: { status: "failed", interrupted: "usage-window", refused },
        }),
      ],
      now: at(40),
    });
    expect(start?.stretches.slice(1).map(({ what }) => what)).toEqual([
      expect.stringContaining("The 5-hour window of Claude Code was used up until"),
      "Parked by the user Ann.",
    ]);
  });

  it("calls a Stage the work came back to Retrying, and a gap with no reason No record", () => {
    const [start] = timeline({
      moves: [move("ready", "in-progress", 0), move("in-progress", "done", 60)],
      runs: [
        run(1, "implement", 0, 10),
        run(2, "tests", 10, 15),
        run(3, "gate", 15, 15, {
          gateAction: { kind: "send-back", stageKey: "implement", feedback: "Again." },
        }),
        run(4, "implement", 25, 35),
        run(5, "tests", 47, 60, { runEnvironmentWaits: undefined }),
      ],
    });
    expect(told(start)).toEqual([
      "working implement 1 10",
      "working tests 1 5",
      "waiting-on-you gate 1 10",
      "retrying implement 2 10",
      "no-record tests 2 12",
      "retrying tests 2 13",
    ]);
    expect(start?.partlyKept).toBe(true);
  });

  it("tells a Consultation, then the user it was passed on to", () => {
    const [start] = timeline({
      moves: [move("ready", "in-progress", 0), move("in-progress", "waiting-on-you", 5)],
      decisions: [
        {
          id: "decision-1",
          threadId: "thread-1",
          question: "Which side?",
          waits: [
            { consultant: { name: "Marta", threadId: "thread-2" }, from: at(5), to: at(14) },
            { consultant: undefined, from: at(14), to: undefined },
          ],
        },
      ],
      runs: [run(1, "implement", 0, 5)],
      now: at(20),
    });
    expect(told(start)).toEqual([
      "working implement 1 5",
      "with-consultant implement 1 9",
      "waiting-on-you implement 1 6",
    ]);
    expect(start?.stretches[1]?.opens).toEqual({
      kind: "consultation",
      threadId: "thread-2",
      decisionId: "decision-1",
    });
  });

  it("gives each start its own figures after a Start over", () => {
    const startedOver = {
      number: 1,
      byUser: { userId: "user-1", name: "Ann" },
      at: at(30).toISOString(),
      resetTo: undefined,
      keptRef: undefined,
    };
    const starts = timeline({
      moves: [
        move("ready", "in-progress", 0),
        move("in-progress", "paused", 20),
        move("paused", "ready", 30),
        move("ready", "in-progress", 90),
      ],
      runs: [run(1, "implement", 0, 20, { startedOver }), run(2, "implement", 90)],
      now: at(100),
    });
    expect(starts.map(told)).toEqual([
      ["working implement 1 20", "paused implement 1 10"],
      ["working implement 1 10"],
    ]);
    expect(starts.map((start) => start.startedOver)).toEqual([
      undefined,
      { by: "Ann", at: at(30) },
    ]);
  });

  it("reads a Task from before its moves were kept from its runs alone", () => {
    const [start] = timeline({ moves: [], runs: [run(1, "implement", 3, 9)] });
    expect(told(start)).toEqual(["working implement 1 6"]);
  });
});
