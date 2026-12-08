import { describe, expect, it } from "vitest";
import { type AskedIn, autoModeSwitchOf } from "./auto-mode-switch.js";
import { aThread } from "./thread.fixtures.js";

const TASK = "task-1";
const OTHER_TASK = "task-2";
const INITIATIVE = "initiative-1";

function askedIn(fields: Partial<AskedIn>): AskedIn {
  return {
    thread: aThread({ home: { kind: "task", taskId: TASK } }),
    taskId: undefined,
    initiativeThread: undefined,
    plansTheTask: false,
    ...fields,
  };
}

describe("the Auto mode switch a form follows", () => {
  it("is the Task's in a Stage Thread", () => {
    const thread = aThread({ home: { kind: "task", taskId: TASK }, stageThread: true });

    expect(autoModeSwitchOf(askedIn({ thread }))).toEqual({ kind: "task", taskId: TASK });
  });

  it("is the Task's in the Thread its planner plans it in, and none in another person's Thread on it", () => {
    expect(autoModeSwitchOf(askedIn({ plansTheTask: true }))).toEqual({
      kind: "task",
      taskId: TASK,
    });
    expect(autoModeSwitchOf(askedIn({ plansTheTask: false }))).toBeUndefined();
  });

  it("is none in a Consultation on the Task, even its planner's", () => {
    const thread = aThread({
      home: { kind: "task", taskId: TASK },
      consultation: {
        decisionId: "decision-1",
        askerThreadId: "stage-1",
        askerRoleKey: "developer",
      },
    });

    expect(autoModeSwitchOf(askedIn({ thread, plansTheTask: true }))).toBeUndefined();
  });

  it("in an Initiative's planning Thread is the named Task's, or the Initiative's on no Task", () => {
    const thread = aThread({ home: { kind: "initiative", initiativeId: INITIATIVE } });

    expect(
      autoModeSwitchOf(askedIn({ thread, initiativeThread: "planning", taskId: OTHER_TASK })),
    ).toEqual({ kind: "task", taskId: OTHER_TASK });
    expect(autoModeSwitchOf(askedIn({ thread, initiativeThread: "planning" }))).toEqual({
      kind: "initiative",
      initiativeId: INITIATIVE,
    });
  });

  it("is none in an Initiative's shaping Thread or in a chat", () => {
    const shaping = aThread({ home: { kind: "initiative", initiativeId: INITIATIVE } });
    const chat = aThread({ home: { kind: "chat", roleKey: "planner" } });

    expect(
      autoModeSwitchOf(askedIn({ thread: shaping, initiativeThread: "shaping" })),
    ).toBeUndefined();
    expect(autoModeSwitchOf(askedIn({ thread: chat }))).toBeUndefined();
  });
});
