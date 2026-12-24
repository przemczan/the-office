import { describe, expect, it } from "vitest";
import {
  afterPass,
  CI_FAILURE_TASKS_IN_A_ROW,
  countedOn,
  decideCiFailure,
  failedSince,
  NO_CI_WORKFLOW_STANDING,
  type CiFailureRun,
  type CiWorkflowStanding,
} from "./ci-failure.js";
import { changedCiFailureSettings, DEFAULT_CI_FAILURE_SETTINGS } from "./ci-failure-settings.js";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 24, 10, minute));
const ANN = { userId: "ann", name: "Ann" };

function aRun(fields: Partial<CiFailureRun> = {}): CiFailureRun & { commit: string } {
  return {
    number: 10,
    attempt: 1,
    trigger: "push",
    branch: "main",
    status: "failed",
    startedAt: at(10),
    updatedAt: at(12),
    commit: "c".repeat(40),
    ...fields,
  };
}

const standing = (fields: Partial<CiWorkflowStanding>) => ({
  ...NO_CI_WORKFLOW_STANDING,
  ...fields,
});

describe("which runs count", () => {
  it("counts the allowed triggers on the base branch, and asks for any other name to be a tag", () => {
    for (const trigger of ["push", "schedule", "workflow_dispatch", "release"]) {
      expect(countedOn({ trigger, branch: "main" }, "main")).toBe("base-branch");
      expect(countedOn({ trigger, branch: "v1.2.0" }, "main")).toBe("tag-to-confirm");
    }
    expect(countedOn({ trigger: "push", branch: null }, "main")).toBeUndefined();
  });

  it("leaves out a fork's run whose branch has the base branch's name", () => {
    for (const trigger of [
      "pull_request",
      "pull_request_target",
      "workflow_run",
      "issue_comment",
    ]) {
      expect(countedOn({ trigger, branch: "main" }, "main")).toBeUndefined();
    }
  });

  it("counts only a failed run that ended after the setting was switched on", () => {
    expect(failedSince(aRun(), at(12))).toBe(true);
    expect(failedSince(aRun(), at(13))).toBe(false);
    for (const status of ["cancelled", "skipped", "unknown", "succeeded", "running"] as const) {
      expect(failedSince(aRun({ status }), at(0))).toBe(false);
    }
  });
});

const passed = (number: number, attempt = 1) => ({ number, attempt, commit: "a", at: at(20) });

const afterTheFix = (runHoldsFix: boolean) =>
  decideCiFailure(aRun(), standing({}), { taskId: "t", standing: "landed", runHoldsFix }).kind;

describe("decideCiFailure", () => {
  it("opens nothing once a newer run, or a later attempt of the same, passed", () => {
    for (const lastPassed of [passed(11), passed(10, 2)]) {
      expect(decideCiFailure(aRun(), standing({ lastPassed }), undefined).kind).toBe(
        "passed-since",
      );
    }
    expect(decideCiFailure(aRun(), standing({ lastPassed: passed(9, 3) }), undefined).kind).toBe(
      "open",
    );
  });

  it("joins the open Task, and one whose pull request isn't merged yet, even at the limit", () => {
    const full = standing({ tasksSincePass: CI_FAILURE_TASKS_IN_A_ROW });
    for (const state of ["open", "landing"] as const) {
      expect(decideCiFailure(aRun(), full, { taskId: "t", standing: state })).toEqual({
        kind: "join",
        taskId: "t",
      });
    }
  });

  it("after a fix landed, opens a Task only for a run that holds it", () => {
    expect(afterTheFix(false)).toBe("join");
    expect(afterTheFix(true)).toBe("open");
  });

  it("after a Drop, opens a Task only for a run started since", () => {
    const decide = (endedAt: Date, startedAt: Date | null = at(10)) =>
      decideCiFailure(aRun({ startedAt }), standing({}), {
        taskId: "t",
        standing: "ended-without-fix",
        endedAt,
      }).kind;
    expect(decide(at(9))).toBe("open");
    expect(decide(at(11))).toBe("join");
    expect(decide(at(9), null)).toBe("join");
  });

  it("stops at the limit, notifying once", () => {
    const tasksSincePass = CI_FAILURE_TASKS_IN_A_ROW;
    expect(decideCiFailure(aRun(), standing({ tasksSincePass }), undefined)).toEqual({
      kind: "over-limit",
      notify: true,
    });
    expect(
      decideCiFailure(aRun(), standing({ tasksSincePass, limitNotifiedAt: at(1) }), undefined),
    ).toEqual({ kind: "over-limit", notify: false });
  });
});

describe("afterPass", () => {
  const stopped = standing({
    lastFailed: { number: 10, attempt: 1 },
    tasksSincePass: 3,
    limitNotifiedAt: at(1),
  });

  it("starts the count again on a run newer than every failure", () => {
    expect(afterPass(stopped, aRun({ number: 11, status: "succeeded" }))).toMatchObject({
      tasksSincePass: 0,
      limitNotifiedAt: null,
      lastPassed: { number: 11 },
    });
  });

  it("keeps the count when an older run passes on a re-run, and ignores one before the last pass", () => {
    const older = afterPass(stopped, aRun({ number: 9, attempt: 2, status: "succeeded" }));
    expect(older).toMatchObject({ tasksSincePass: 3, lastPassed: { number: 9, attempt: 2 } });
    expect(afterPass(older ?? stopped, aRun({ number: 8 }))).toBeUndefined();
  });
});

describe("changedCiFailureSettings", () => {
  it("keeps the moment and who switched it on, a new one each time, with Auto mode off once off", () => {
    const on = changedCiFailureSettings(
      DEFAULT_CI_FAILURE_SETTINGS,
      { createTasks: true, autoMode: false },
      ANN,
      at(1),
    );
    expect(on).toEqual({
      createTasks: true,
      autoMode: false,
      createTasksSince: at(1),
      createTasksSetBy: ANN,
    });
    const automatic = changedCiFailureSettings(
      on ?? DEFAULT_CI_FAILURE_SETTINGS,
      { createTasks: true, autoMode: true },
      { userId: "bob", name: "Bob" },
      at(2),
    );
    expect(automatic).toEqual({ ...on, autoMode: true });
    const off = { createTasks: false, autoMode: true };
    expect(
      changedCiFailureSettings(automatic ?? DEFAULT_CI_FAILURE_SETTINGS, off, ANN, at(3)),
    ).toEqual(DEFAULT_CI_FAILURE_SETTINGS);
    expect(changedCiFailureSettings(DEFAULT_CI_FAILURE_SETTINGS, off, ANN, at(3))).toBeUndefined();
  });
});
