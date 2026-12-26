import { describe, expect, it } from "vitest";
import type { Measured, ScoringPlan } from "./scoring.js";
import { judgedChecks, judgedScore, type HeldAgainst } from "./try-judgement.js";

const LOWER_BY_1 = { better: "lower", smallestImprovement: 1 } as const;
const STEADY: HeldAgainst = {
  best: { value: 40, unit: "s" },
  bestStanding: 40,
  varying: false,
  spread: 0,
};

const score = (value: number): Measured => ({ value, unit: "s", spread: 0, varying: false });

const PLAN: ScoringPlan = {
  commandsBefore: [],
  scoreCommand: { name: "bench", commandLine: "bench" },
  scoreLabel: "score",
  runs: 1,
  timeLimitMinutes: 30,
  checks: [
    {
      check: {
        kind: "must-not-get-worse",
        command: null,
        label: "memory",
        better: "lower",
        mayGetWorseBy: 0,
      },
      command: null,
    },
    {
      check: { kind: "must-pass", command: "test" },
      command: { name: "Tests", commandLine: "npm test" },
    },
  ],
};
const memory = (value: number) => [{ check: 0, value, unit: "MB" }];

describe("a try's score", () => {
  it("improves by enough, by too little or not at all", () => {
    expect(judgedScore(LOWER_BY_1, score(38), STEADY)).toEqual({ improved: true, standing: 38 });
    expect(judgedScore(LOWER_BY_1, score(39.8), STEADY)).toMatchObject({
      why: "The score improved by less than the 1% that counts: 39.8s against the best's 40s.",
    });
    expect(judgedScore(LOWER_BY_1, score(40), STEADY)).toMatchObject({
      why: "The score didn't improve: 40s against the best's 40s.",
    });
  });

  it("is held against the best beside it while it varies, and stands beside the start", () => {
    const beside = { ...STEADY, best: { value: 44, unit: "s" }, varying: true, spread: 4 };
    const judged = judgedScore(LOWER_BY_1, score(39.8), beside);
    expect(judged.improved).toBe(true);
    expect(judged.standing).toBeCloseTo(36.18, 2);
    expect(judgedScore(LOWER_BY_1, score(43), beside).improved).toBe(false);
  });
});

describe("a try's checks", () => {
  it("name the one that got worse than at the start, those with a command not run yet", () => {
    expect(judgedChecks(PLAN, memory(500), memory(412), { checksRan: false })).toMatchObject({
      checks: [{ state: "got-worse" }, { state: "not-run" }],
      why: "The check “memory” got worse: 412MB → 500MB.",
    });
  });

  it("name the one that didn't pass", () => {
    const judged = judgedChecks(PLAN, memory(366), memory(412), { checksRan: true, failed: 1 });
    expect(judged).toMatchObject({
      checks: [{ state: "no-worse" }, { state: "failed" }],
      why: "The check “Tests” didn't pass.",
    });
  });

  it("let the try be kept when none is worse", () => {
    const judged = judgedChecks(PLAN, memory(412), memory(412), { checksRan: true });
    expect(judged.why).toBeUndefined();
    expect(judged.checks.map(({ state }) => state)).toEqual(["no-worse", "passed"]);
  });
});
