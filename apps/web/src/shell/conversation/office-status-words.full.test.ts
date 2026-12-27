import type { NeedsYouItem, RunningTask, TaskState } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { pausedWords, waitingWords } from "./office-status-words.ts";

const SINCE = "2026-10-27T09:00:00.000Z";

function aDecision(): NeedsYouItem {
  return {
    kind: "decision",
    decisionId: crypto.randomUUID(),
    taskId: crypto.randomUUID(),
    projectId: "p1",
    waitingSince: SINCE,
    offBoardTask: null,
  };
}

function aGate(): NeedsYouItem {
  return {
    kind: "gate",
    taskId: crypto.randomUUID(),
    projectId: "p1",
    stageKey: "review",
    waitingSince: SINCE,
  };
}

function aRunningTask(state: TaskState): RunningTask {
  return {
    taskId: crypto.randomUUID(),
    title: "Build cache",
    projectId: "p1",
    state,
    pausedBy: null,
    resumesAt: null,
    stage: null,
    madeFor: null,
  };
}

describe("waitingWords", () => {
  it("counts the Decisions and Gates that wait on the user", () => {
    expect(waitingWords([aDecision(), aGate(), aGate()])).toBe(
      "Waiting on you: 1 Decision, 2 Gates",
    );
    expect(waitingWords([aGate()])).toBe("Waiting on you: 1 Gate");
  });

  it("counts a Decision on an Initiative among the Decisions", () => {
    const onInitiative: NeedsYouItem = {
      kind: "initiative-decision",
      decisionId: crypto.randomUUID(),
      initiativeId: crypto.randomUUID(),
      threadId: crypto.randomUUID(),
      projectIds: ["p1", "p2"],
      waitingSince: SINCE,
    };
    expect(waitingWords([aDecision(), onInitiative, aGate()])).toBe(
      "Waiting on you: 2 Decisions, 1 Gate",
    );
  });

  it("counts the Stand-in choice, the Tool versions and the Tool requests that wait", () => {
    const standInChoice: NeedsYouItem = {
      kind: "stand-in-choice",
      projectIds: ["p1"],
      waitingSince: SINCE,
      count: 2,
    };
    const toolVersion: NeedsYouItem = {
      kind: "tool-version",
      tool: {
        id: crypto.randomUUID(),
        name: "Release radar",
        icon: "wrench",
        colour: "blue",
        state: "on",
      },
      version: 8,
      asksFor: ["read-tasks"],
      asksForSites: [],
      waitsFor: [],
      waitingSince: SINCE,
    };
    const toolRequest: NeedsYouItem = {
      kind: "tool-request",
      tool: toolVersion.tool,
      requestId: crypto.randomUUID(),
      content: { record: "idea", title: "Try it", notes: "", projectId: null },
      waitingSince: SINCE,
    };
    const inToolThread: NeedsYouItem = {
      kind: "tool-thread-decision",
      decisionId: crypto.randomUUID(),
      threadId: crypto.randomUUID(),
      roleKey: "cto",
      tool: { id: toolVersion.tool.id, name: "Release radar" },
      waitingSince: SINCE,
    };
    expect(waitingWords([standInChoice, toolVersion, toolRequest, inToolThread])).toBe(
      "Waiting on you: 1 Decision, 1 Stand-in choice, 1 Tool version, 1 Tool request",
    );
  });

  it("says when nothing waits", () => {
    expect(waitingWords([])).toBe("Nothing waits on you.");
  });
});

describe("pausedWords", () => {
  it("counts the paused Tasks, and is undefined with none", () => {
    expect(pausedWords([aRunningTask("paused"), aRunningTask("in-progress")])).toBe(
      "Paused: 1 Task",
    );
    expect(pausedWords([aRunningTask("waiting-on-you")])).toBeUndefined();
  });
});
