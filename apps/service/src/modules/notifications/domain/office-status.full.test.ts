import { describe, expect, it } from "vitest";
import type { Now } from "./now.js";
import { officeStatusText } from "./office-status.js";
import { NO_TOKENS } from "./office-day.js";

const AN_HOUR_AGO = new Date("2026-10-27T09:00:00Z");

function nowWith(parts: Pick<Now, "needsYou" | "running">): Now {
  return {
    ...parts,
    waitingForYou: [],
    queue: [],
    shaping: [],
    tokensToday: NO_TOKENS,
    desks: { inUse: parts.running.length, limit: 3 },
    usageWindows: [],
    fireAlarm: undefined,
  };
}

describe("officeStatusText", () => {
  it("names what waits on the user and every started Task with its Stage and person", () => {
    const text = officeStatusText(
      nowWith({
        needsYou: [
          {
            kind: "decision",
            decisionId: "d1",
            taskId: "t1",
            projectId: "p1",
            waitingSince: AN_HOUR_AGO,
            offBoardTask: undefined,
          },
          {
            kind: "gate",
            taskId: "t2",
            projectId: "p1",
            stageKey: "review",
            waitingSince: AN_HOUR_AGO,
          },
          {
            kind: "gate",
            taskId: "t3",
            projectId: "p1",
            stageKey: "review",
            waitingSince: AN_HOUR_AGO,
          },
        ],
        running: [
          {
            taskId: "t1",
            title: "Rename dialog",
            projectId: "p1",
            state: "in-progress",
            pausedBy: undefined,
            resumesAt: undefined,
            stage: { key: "build", name: "Implement", role: "developer", since: AN_HOUR_AGO },
            madeFor: undefined,
          },
          {
            taskId: "t4",
            title: "Nightly export",
            projectId: "p1",
            state: "paused",
            pausedBy: undefined,
            resumesAt: undefined,
            stage: undefined,
            madeFor: undefined,
          },
        ],
      }),
    );

    expect(text).toBe(
      [
        "Waiting on the user: 1 Decision, 2 Gates.",
        "Started Tasks (whoever is on none is available):",
        "- Rename dialog (Task t1) · In progress · Stage Implement, worked by the Role developer",
        "- Nightly export (Task t4) · Paused, before its first Stage",
      ].join("\n"),
    );
  });

  it("counts a Decision on an Initiative with those on Tasks", () => {
    const text = officeStatusText(
      nowWith({
        needsYou: [
          {
            kind: "decision",
            decisionId: "d1",
            taskId: "t1",
            projectId: "p1",
            waitingSince: AN_HOUR_AGO,
            offBoardTask: undefined,
          },
          {
            kind: "initiative-decision",
            decisionId: "d2",
            initiativeId: "i1",
            threadId: "th1",
            projectIds: ["p1"],
            waitingSince: AN_HOUR_AGO,
          },
        ],
        running: [],
      }),
    );

    expect(text.split("\n")[0]).toBe("Waiting on the user: 2 Decisions.");
  });

  it("names the Stages waiting for a Stand-in Engine as one Decision, with how many wait", () => {
    const text = officeStatusText(
      nowWith({
        needsYou: [
          {
            kind: "gate",
            taskId: "t2",
            projectId: "p1",
            stageKey: "review",
            waitingSince: AN_HOUR_AGO,
          },
          {
            kind: "stand-in-choice",
            projectIds: ["p1", "p2"],
            waitingSince: AN_HOUR_AGO,
            count: 2,
          },
        ],
        running: [],
      }),
    );

    expect(text.split("\n")[0]).toBe(
      "Waiting on the user: 1 Gate, 1 Decision on Stages waiting for a Stand-in Engine (2 Stages).",
    );
  });

  it("counts the Tool versions that wait for the user's review", () => {
    const text = officeStatusText(
      nowWith({
        needsYou: [
          {
            kind: "tool-version",
            tool: { id: "tool1", name: "Bins", icon: "trash-2", colour: "green", isOn: true },
            version: 2,
            asksFor: ["read-tasks"],
            asksForSites: [],
            waitsFor: [],
            waitingSince: AN_HOUR_AGO,
          },
        ],
        running: [],
      }),
    );

    expect(text.split("\n")[0]).toBe("Waiting on the user: 1 Tool version.");
  });

  it("counts what waits in a Thread a tool started as a Decision", () => {
    const text = officeStatusText(
      nowWith({
        needsYou: [
          {
            kind: "tool-thread-decision",
            decisionId: "decision1",
            threadId: "thread1",
            roleKey: "cto",
            tool: { id: "tool1", name: "Morning report" },
            waitingSince: AN_HOUR_AGO,
          },
        ],
        running: [],
      }),
    );

    expect(text.split("\n")[0]).toBe("Waiting on the user: 1 Decision.");
  });

  it("counts what tools ask to create", () => {
    const request = {
      kind: "tool-request",
      requestId: "request1",
      tool: { id: "tool1", name: "Bins", icon: "trash-2", colour: "green" },
      content: { record: "task" },
      waitingSince: AN_HOUR_AGO,
    } as const;

    const text = officeStatusText(
      nowWith({ needsYou: [request, { ...request, requestId: "request2" }], running: [] }),
    );

    expect(text.split("\n")[0]).toBe("Waiting on the user: 2 tool requests.");
  });

  it("says when nothing waits and nothing is started", () => {
    expect(officeStatusText(nowWith({ needsYou: [], running: [] }))).toBe(
      "Nothing waits on the user.\nNo Task is started: everyone is available.",
    );
  });
});
