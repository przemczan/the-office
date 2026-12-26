import type { Stage, StageRun, TaskStage } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  continueLabel,
  continueNotesPlaceholder,
  defaultSendBackTarget,
  sendBackWords,
  waitingGateOf,
} from "./gate-words.ts";
import { NO_TOKENS } from "../token-words.ts";

function agentStage(key: string, name: string): Stage {
  return {
    kind: "agent",
    key,
    name,
    optional: false,
    role: "developer",
    brief: "Do it.",
    session: "fresh",
    budget: 100_000,
  };
}

const implement = agentStage("implement", "Implement");
const tests: Stage = {
  kind: "script",
  key: "tests",
  name: "Tests",
  optional: false,
  command: "test",
};
const review = agentStage("review", "Review & fix");
const look: Stage = { kind: "gate", key: "look", name: "UI acceptance", optional: false };
const publish: Stage = {
  kind: "publish",
  key: "publish",
  name: "Publish",
  optional: false,
};

function aRun(gateAction: StageRun["gateAction"]): StageRun {
  return {
    id: "8f0b1a52-3c1e-4a4e-9d0e-1f5b6c7d8e9f",
    number: 1,
    startedAt: "2026-10-26T10:00:00.000Z",
    endedAt: "2026-10-26T10:00:00.000Z",
    waitingSince: null,
    threadId: null,
    session: null,
    engine: null,
    engineSwitches: [],
    tokens: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
    context: null,
    carriedFailure: null,
    route: null,
    choice: null,
    sentBack: null,
    restart: null,
    restarted: null,
    startedOver: null,
    earlierStart: false,
    commandRuns: [],
    gateAction,
    outcome: null,
  };
}

/** The Stage in `state`, its one run with `gateAction`: none acted on by default. */
function at(
  stage: Stage,
  state: TaskStage["state"],
  gateAction: StageRun["gateAction"] = null,
): TaskStage {
  return { stage, state, tokens: NO_TOKENS, wentBack: null, runs: [aRun(gateAction)] };
}

const NO_ROUTINE = { routineRun: null };

/** The Gate waited at in Stages none of which is the Definition of Done check. */
function gateIn(stages: TaskStage[]) {
  return waitingGateOf(NO_ROUTINE, { stages, gatesCheckingDefinitionOfDone: [] });
}

describe("waitingGateOf", () => {
  it("is the Gate the Task waits at, with the Stage after it and the Stages it may send back to", () => {
    const firstLook: Stage = { ...look, key: "first-look", name: "First look" };
    const earlyPublish: Stage = { ...publish, key: "early-publish" };
    const waiting = gateIn([
      at(implement, "done"),
      at(tests, "done"),
      at(firstLook, "done", { kind: "continue" }),
      at(earlyPublish, "done"),
      at(review, "skipped"),
      at(look, "waiting-on-you"),
      at(publish, "pending"),
    ]);

    expect(waiting?.gate).toBe(look);
    expect(waiting?.next).toBe(publish);
    // Neither a Gate, which would only wait again, nor a Publish, whose work has left.
    expect(waiting?.sendBackTargets).toEqual([implement, tests, review]);
    expect(waiting?.earlier.map(({ stage }) => stage.key)).toEqual([
      "implement",
      "tests",
      "first-look",
      "early-publish",
      "review",
    ]);
    expect(waiting && continueLabel(waiting)).toBe("Continue to Publish");
  });

  it("is a Routine's wait at its Definition of Done check alone, when it waits for the user", () => {
    const run = {
      routineId: "00000000-0000-4000-8000-000000000001",
      title: "Update the dependencies",
      number: 12,
    };
    const readyWith = (publishing: "waits-for-you" | "on-its-own", checks: string[]) =>
      waitingGateOf(
        { routineRun: { ...run, publishing } },
        {
          stages: [at(implement, "done"), at(look, "waiting-on-you"), at(publish, "pending")],
          gatesCheckingDefinitionOfDone: checks,
        },
      );

    const ready = readyWith("waits-for-you", ["look"]);
    expect(ready?.readyToPublish).toBe(true);
    expect(ready && continueLabel(ready)).toBe("Publish");
    expect(readyWith("on-its-own", ["look"])?.readyToPublish).toBe(false);
    expect(readyWith("waits-for-you", [])?.readyToPublish).toBe(false);
  });

  it("is undefined for a Gate acted on whose run waits on a Decision", () => {
    expect(
      gateIn([at(implement, "done"), at(look, "waiting-on-you", { kind: "continue" })]),
    ).toBeUndefined();
  });

  it("is undefined while no Gate waits, and Continue names nothing after the last Stage", () => {
    expect(gateIn([at(implement, "running"), at(look, "pending")])).toBeUndefined();
    const last = gateIn([at(implement, "done"), at(look, "waiting-on-you")]);
    expect(last && continueLabel(last)).toBe("Continue");
  });

  it("names the first Agent Stage after the Gate, which notes reach, or none when no Agent Stage follows", () => {
    const beforeReview = gateIn([
      at(implement, "done"),
      at(look, "waiting-on-you"),
      at(tests, "pending"),
      at(review, "pending"),
    ]);
    const beforePublish = gateIn([
      at(implement, "done"),
      at(look, "waiting-on-you"),
      at(publish, "pending"),
    ]);

    expect(beforeReview?.nextAgentStage).toBe(review);
    expect(beforePublish?.nextAgentStage).toBeUndefined();
    expect(continueNotesPlaceholder("Jim")).toBe("What should Jim know as the work goes on?");
  });
});

describe("the send-back chooser", () => {
  it("starts at the last Agent Stage, or the last Stage when no Agent works one", () => {
    expect(defaultSendBackTarget([implement, review, tests])).toBe(review);
    expect(defaultSendBackTarget([tests])).toBe(tests);
    expect(defaultSendBackTarget([])).toBeUndefined();
  });

  it("asks the Agent what to change, and tells a Script Stage just runs again", () => {
    expect(sendBackWords(implement, "Adam")).toEqual({
      placeholder: "What should Adam change?",
      sent: "Sent back to Adam.",
    });
    expect(sendBackWords(tests, "the Agent")).toEqual({
      placeholder: "What should change? Tests runs again; your feedback stays on its run.",
      sent: "Sent back to Tests: it runs again.",
      scriptNote: "Tests is a script: it can't read your feedback, it only runs again.",
    });
  });
});
