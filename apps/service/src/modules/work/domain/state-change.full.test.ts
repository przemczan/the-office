import { describe, expect, it } from "vitest";
import { taskHistoryLines } from "./record-edits.js";
import type { StateChange } from "./state-change.js";
import { ANN_LEE, BEN_ITO } from "./work.fixtures.js";

const CREATED: StateChange = {
  from: undefined,
  to: "backlog",
  at: new Date("2026-10-30T09:00:00.000Z"),
  by: { kind: "person", roleKey: "cto" },
};
const STARTED: StateChange = {
  from: "ready",
  to: "in-progress",
  at: new Date("2026-10-30T10:00:00.000Z"),
  by: { kind: "queue", queuedBy: BEN_ITO },
};
const HELD: StateChange = {
  from: "in-progress",
  to: "paused",
  at: new Date("2026-10-30T11:00:00.000Z"),
  by: { kind: "office", reason: "nobody can work its next Stages." },
};

const accepted = (by: StateChange["by"]): StateChange => ({
  from: "planning",
  to: "ready",
  at: new Date("2026-10-30T12:00:00.000Z"),
  by,
});

describe("a Task's History on its record", () => {
  it("names the user who made each change, and only says the user for one from before users", () => {
    expect(
      taskHistoryLines(
        [
          { ...STARTED, by: ANN_LEE },
          { ...HELD, by: BEN_ITO },
          { ...STARTED, by: { kind: "user", user: null } },
          { ...STARTED, by: { kind: "queue", queuedBy: null } },
          { ...STARTED, by: { kind: "queue", queuedBy: { kind: "auto-mode" } } },
          { ...STARTED, by: { kind: "auto-mode", confirmed: [] } },
        ],
        [],
      ).slice(1),
    ).toEqual([
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by the user Ann Lee",
      "- 2026-10-30T11:00:00.000Z: In progress → Paused, by the user Ben Ito",
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by the user",
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by the queue, as its turn came",
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by the queue, as its turn came (queued by auto mode)",
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by auto mode",
    ]);
  });

  it("lists each from its creation, with who or what made it", () => {
    expect(taskHistoryLines([CREATED, STARTED, HELD], [])).toEqual([
      "History:",
      "- 2026-10-30T09:00:00.000Z: created in Backlog, by the person in the Role cto",
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by the queue, as its turn came (queued by the user Ben Ito)",
      "- 2026-10-30T11:00:00.000Z: In progress → Paused, by The Office: nobody can work its next Stages.",
    ]);
  });

  it("names what auto mode confirmed as it marked the Task Ready, and only that", () => {
    expect(
      taskHistoryLines(
        [
          accepted({
            kind: "auto-mode",
            confirmed: [
              { part: "plan" },
              { part: "definition-of-done" },
              { part: "pipeline", pipelineId: "full" },
            ],
          }),
          accepted({ kind: "auto-mode", confirmed: [{ part: "definition-of-done" }] }),
          accepted({ kind: "auto-mode", confirmed: [] }),
        ],
        [],
      ).slice(1),
    ).toEqual([
      "- 2026-10-30T12:00:00.000Z: Planning → Ready, by auto mode, which confirmed the Plan, the Definition of Done and the Pipeline full",
      "- 2026-10-30T12:00:00.000Z: Planning → Ready, by auto mode, which confirmed the Definition of Done",
      "- 2026-10-30T12:00:00.000Z: Planning → Ready, by auto mode",
    ]);
  });

  it("lists each Decision routed in Auto mode in time order, with who it went to and who answered", () => {
    const lines = taskHistoryLines(
      [CREATED, STARTED],
      [],
      [],
      [
        {
          decisionId: "decision-1",
          at: new Date("2026-10-30T10:30:00.000Z"),
          topicWords: "design and architecture",
          putTo: "Michael",
          passedOn: [
            {
              name: "Michael",
              at: new Date("2026-10-30T10:40:00.000Z"),
              criticalWords: "an irreversible action",
            },
          ],
          answered: { at: new Date("2026-10-30T11:00:00.000Z"), by: "the user Ann Lee" },
        },
      ],
    );

    const decision = lines.find((line) => line.includes("Decision about"));
    expect(decision).toContain("2026-10-30T10:30:00.000Z");
    expect(decision).toContain("put to Michael in Auto mode");
    expect(decision).toContain("passed on by Michael");
    expect(decision).toContain("to the user as critical, an irreversible action");
    expect(decision).toContain("answered by the user Ann Lee");
    expect(lines.indexOf(decision ?? "")).toBeGreaterThan(
      lines.findIndex((line) => line.includes("Ready → In progress")),
    );
  });

  it("says the earlier ones weren't kept for a Task from before they were", () => {
    expect(taskHistoryLines([{ ...STARTED, by: ANN_LEE }], [])).toEqual([
      "History since The Office began keeping it (earlier changes weren't kept):",
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by the user Ann Lee",
    ]);
    expect(taskHistoryLines([], [])).toEqual([
      "History since The Office began keeping it (earlier changes weren't kept):",
      "None kept yet.",
    ]);
  });

  it("merges the edits with the state changes oldest first, a state change first of two at once", () => {
    expect(
      taskHistoryLines(
        [CREATED, STARTED],
        [
          { field: "title", at: CREATED.at, by: ANN_LEE },
          { field: "definition-of-done", at: new Date("2026-10-30T09:30:00.000Z"), by: BEN_ITO },
          {
            field: "priority",
            at: new Date("2026-10-30T10:30:00.000Z"),
            by: { kind: "person", roleKey: "planner" },
          },
        ],
      ),
    ).toEqual([
      "History:",
      "- 2026-10-30T09:00:00.000Z: created in Backlog, by the person in the Role cto",
      "- 2026-10-30T09:00:00.000Z: Title edited, by the user Ann Lee",
      "- 2026-10-30T09:30:00.000Z: Definition of Done edited, by the user Ben Ito",
      "- 2026-10-30T10:00:00.000Z: Ready → In progress, by the queue, as its turn came (queued by the user Ben Ito)",
      "- 2026-10-30T10:30:00.000Z: Priority edited, by the person in the Role planner",
    ]);
  });
});
