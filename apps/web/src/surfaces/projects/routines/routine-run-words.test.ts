import { timeMark } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import {
  findingCountsWords,
  publishedAs,
  ranNowToast,
  runCostWords,
  runDueWords,
  runReasons,
  runsRowsOf,
  whyNotRunNow,
} from "./routine-run-words.ts";
import { aRoutine, aRoutineRun, NOT_CONFIRMED } from "./routines.fixtures.ts";

const ran = (number: number) => aRoutineRun({ number });
const skipped = (number: number) =>
  aRoutineRun({ number, result: { kind: "skipped", openTask: null } });

describe("a Routine's run in words", () => {
  it("says when it was due, who ran it by hand and what a catch-up stands for", () => {
    const now = new Date(2026, 11, 20);
    const dueAt = new Date(2026, 11, 14, 6).toISOString();
    const due = (fields: Parameters<typeof aRoutineRun>[0]) =>
      runDueWords(aRoutineRun({ dueAt, ...fields }), now);
    expect(due({})).toBe("Mon 14 Dec, 06:00");
    expect(due({ dueTimes: 3 })).toBe("Mon 14 Dec, 06:00 · catch-up for 3");
    expect(due({ ranBy: { name: "Ann Lee" } })).toBe("Mon 14 Dec, 06:00 · by Ann Lee");
  });

  it("says how long it took, or takes so far, and nothing before its Task started", () => {
    expect(runCostWords(aRoutineRun())).toBe("24 min · 182k tokens");
    const now = new Date("2026-12-14T06:05:05.000Z");
    expect(runCostWords(aRoutineRun({ endedAt: null }), now)).toBe("for 5 min · 182k tokens");
    expect(runCostWords(aRoutineRun({ startedAt: null, endedAt: null }))).toBe("");
  });

  it("names the pull request by its number, or the merged commit", () => {
    const commit = "4f1c2ab9d0";
    expect(publishedAs({ kind: "merged", commit, pullRequestUrl: null })).toBe("Merged as 4f1c2ab");
    const pullRequestUrl = "https://github.com/acme/admin/pull/42";
    expect(publishedAs({ kind: "pull-request-opened", commit, pullRequestUrl })).toBe(
      "Pull request #42",
    );
  });

  it("counts a run's findings, one that came back as opened", () => {
    const task = { id: "t", title: "T" };
    expect(findingCountsWords([{ how: "came-back", task }])).toBe("1 opened");
    expect(
      findingCountsWords([
        { how: "found-again", task },
        { how: "found-again", task },
      ]),
    ).toBe("2 found again");
  });

  it("folds only Skipped runs that are next to each other", () => {
    const rows = runsRowsOf([skipped(6), skipped(5), ran(4), skipped(3), ran(2), skipped(1)]);
    expect(
      rows.map((row) => (row.kind === "run" ? row.run.number : row.runs.map((run) => run.number))),
    ).toEqual([[6, 5], 4, 3, 2, 1]);
  });

  it("holds Run now off while the last Task is open, then while it isn't confirmed", () => {
    expect(whyNotRunNow(aRoutine())).toBeUndefined();
    expect(whyNotRunNow(aRoutine({ on: false }))).toBeUndefined();
    expect(whyNotRunNow(NOT_CONFIRMED)).toContain("confirm it first");
    expect(whyNotRunNow(aRoutine({ openRun: aRoutineRun() }))).toBe(
      'Its last Task, "Update the dependencies", is still open.',
    );
  });

  it("words what holds its Task in the reader's time, each reason once", () => {
    const reset = new Date();
    reset.setHours(14, 30, 0, 0);
    const reason = `Routine's cap (50% of the 5-hour window) · resumes ${timeMark(reset.toISOString(), "short")}`;
    expect(runReasons({ kind: "parked", reasons: [reason, reason] })).toEqual([
      "Routine's cap (50% of the 5-hour window) · resumes 14:30",
    ]);
  });

  it("tells a queued run from a started one", () => {
    const run = aRoutineRun({ result: { kind: "queued", reasons: [] } });
    expect(ranNowToast("Update", run)).toBe("Update, run 12, is queued.");
    expect(ranNowToast("Update", aRoutineRun({ result: { kind: "running" } }))).toBe(
      "Update, run 12, started.",
    );
  });
});
