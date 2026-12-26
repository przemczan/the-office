import type { TaskSummary } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import { initiativeBarWords, taskBarWords } from "./control-bar-words.ts";

function tasksIn(...states: TaskSummary["state"][]): Pick<TaskSummary, "state">[] {
  return states.map((state) => ({ state }));
}

const ACTIVE = { state: "active", pausedAt: null } as const;

describe("initiativeBarWords", () => {
  it("counts what waits in an active Initiative, each count only when it has any", () => {
    expect(initiativeBarWords(ACTIVE, tasksIn("ready", "backlog", "backlog"), {}).words).toBe(
      "1 Task is Ready to start, and 2 Tasks wait in Backlog for a Plan.",
    );
    expect(initiativeBarWords(ACTIVE, tasksIn("ready", "ready"), {}).words).toBe(
      "2 Tasks are Ready to start.",
    );
    expect(initiativeBarWords(ACTIVE, tasksIn("backlog", "in-progress"), {}).words).toBe(
      "1 Task waits in Backlog for a Plan.",
    );
    expect(initiativeBarWords(ACTIVE, tasksIn("in-progress"), {}).words).toBe(
      "Its Tasks are on their way.",
    );
  });

  it("says an active Initiative waiting for something not yet Done starts none of its Tasks", () => {
    const words = initiativeBarWords(ACTIVE, tasksIn("ready"), {
      waiting: "Waits for Billing and 1 more",
    });
    expect(words.lead).toBe("Waits for Billing and 1 more.");
    expect(words.words).toBe("None of its Tasks starts until it is Done.");
  });

  it("counts a Done Initiative's Tasks, leaving out its Dropped ones", () => {
    const words = initiativeBarWords(
      { state: "done", pausedAt: null },
      tasksIn("done", "dropped"),
      {},
    );
    expect(words.words).toBe("1 of 1 Task done.");
  });
});

describe("taskBarWords", () => {
  it("in Backlog, offers planning with the Planner, or talking it through once their Thread is open", () => {
    const backlog = { state: "backlog", pausedBy: null } as const;
    expect(taskBarWords(backlog, { planner: "Angela" }).words).toBe(
      "Plan it with Angela, or mark it Ready as it stands.",
    );
    expect(taskBarWords(backlog, { planner: "Angela", plannersThreadOpen: true }).words).toBe(
      "Talk it through with Angela, who moves it to Planning when you ask, or mark it Ready as it stands.",
    );
    expect(taskBarWords(backlog, { plannersThreadOpen: true }).words).toBe(
      "Mark it Ready as it stands.",
    );
  });

  it("names a Decision or a Gate while the Task waits on the user", () => {
    expect(taskBarWords({ state: "waiting-on-you", pausedBy: null }, {}).words).toBe(
      "A Decision or a Gate needs you; Pause or Stop hold it meanwhile.",
    );
  });
});

describe("taskBarWords for a Parked Task", () => {
  const parked = { state: "parked", pausedBy: null } as const;

  it("says it counts against no limit until unparked", () => {
    expect(taskBarWords(parked, {}).lead).toBe("Parked.");
  });

  it("names the Task it waits for, or how many", () => {
    expect(taskBarWords(parked, { waits: [{ title: "Add a shared CSV writer" }] }).lead).toBe(
      "Parked until “Add a shared CSV writer” is Done.",
    );
    expect(taskBarWords(parked, { waits: [{ title: "A" }, { title: "B" }] }).lead).toBe(
      "Parked until 2 Tasks are Done.",
    );
  });

  it("says its resume is queued, with its place", () => {
    expect(taskBarWords(parked, { queuedPlace: 1 }).lead).toBe(
      "Parked, its resume queued, place 1.",
    );
  });

  it("names the usage cap that holds its queued resume, and until when", () => {
    const usageReasons = ["Routine's cap (50% of the 5-hour window) · resumes 14:30"];
    expect(taskBarWords(parked, { queuedPlace: 2, usageReasons })).toMatchObject({
      lead: "Parked · Routine's cap (50% of the 5-hour window) · resumes 14:30.",
      words: "Its resume is queued, place 2, and goes on by itself.",
    });
  });
});
