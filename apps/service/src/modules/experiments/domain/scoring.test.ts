import { describe, expect, it } from "vitest";
import {
  checkResult,
  judgedStep,
  measured,
  stepsOf,
  type ScoringPlan,
  type ScoringStep,
  type StepEnd,
} from "./scoring.js";

const PLAN: ScoringPlan = {
  commandsBefore: [{ name: "Build", commandLine: "npm run build" }],
  scoreCommand: { name: "Benchmark", commandLine: "npm run bench" },
  scoreLabel: "score",
  runs: 2,
  timeLimitMinutes: 1,
  checks: [
    { check: { kind: "must-pass", command: "test" }, command: { name: "Test", commandLine: "t" } },
    {
      check: numberCheck("size", "size"),
      command: { name: "Size", commandLine: "s" },
    },
    { check: numberCheck(null, "memory"), command: null },
  ],
};

function numberCheck(command: string | null, label: string) {
  return { kind: "must-not-get-worse", command, label, better: "lower", mayGetWorseBy: 0 } as const;
}

function step(kind: ScoringStep["kind"]): ScoringStep {
  const found = stepsOf(PLAN).find((each) => each.kind === kind);
  if (!found) throw new Error(`The plan has no ${kind}.`);
  return found;
}

function passed(output: string): StepEnd {
  return { outcome: "passed", exitCode: 0, output };
}

function scored(...values: number[]) {
  return measured(
    values.map((value) => ({ check: null, value, unit: "s" })),
    null,
  );
}

describe("a scoring's steps", () => {
  it("run the commands before once, a must-pass check once and every number as often as the score", () => {
    expect(
      stepsOf(PLAN).map(({ command, run, runs, timeLimitMinutes }) => [
        command.name,
        `${run}/${runs}`,
        timeLimitMinutes,
      ]),
    ).toEqual([
      ["Build", "1/1", 30],
      ["Benchmark", "1/2", 1],
      ["Benchmark", "2/2", 1],
      ["Test", "1/1", 1],
      ["Size", "1/2", 1],
      ["Size", "2/2", 1],
    ]);
  });
});

describe("a step's judgement", () => {
  it("reads the score and the checks its output holds", () => {
    expect(judgedStep(PLAN, step("score"), passed("score: 1.2s\nmemory 40MB"), [])).toEqual({
      readings: [
        { check: null, value: 1.2, unit: "s" },
        { check: 2, value: 40, unit: "MB" },
      ],
    });
    expect(judgedStep(PLAN, step("check"), passed("nothing"), [])).toEqual({ readings: [] });
  });

  it.each([
    [{ ...passed("score: 1"), outcome: "failed", exitCode: 1 }, "Exited with code 1."],
    [{ ...passed("score: 1"), outcome: "timed-out" }, "Ran out of its 1 minute."],
    [{ ...passed(""), outcome: "could-not-run" }, "Couldn't run."],
    [passed("done"), "Printed no line with “score” and a number."],
    [passed("score: 950ms"), "Printed “score” in “ms” after “s”, and the two can't be compared."],
  ] satisfies [StepEnd, string][])("says why there is no score: %#", (end, reason) => {
    const earlier = [{ check: null, value: 1.2, unit: "s" }];
    expect(judgedStep(PLAN, step("score"), end, earlier).failure?.reason).toBe(reason);
  });
});

describe("what the runs say together", () => {
  it("is the median, steady when they are equal and else varying by their spread", () => {
    expect(scored(5, 5)).toEqual({ value: 5, unit: "s", spread: 0, varying: false });
    expect(scored(9, 10, 11)).toEqual({ value: 10, unit: "s", spread: 20, varying: true });
    expect(scored(-1, 1)).toMatchObject({ value: 0, spread: null, varying: true });
    expect(scored()).toBeUndefined();
  });
});

describe("a check's result", () => {
  const MEMORY = 2;
  const scoreRuns = stepsOf(PLAN).filter(({ kind }) => kind === "score");
  const [firstRun, secondRun] = scoreRuns as [ScoringStep, ScoringStep];
  const score = { check: null, value: 1.2, unit: "s" };
  const memory = { check: MEMORY, value: 40, unit: "MB" };

  it("read from the score's output passes once every run of the score command has it", () => {
    const first = { step: firstRun, end: { readings: [score, memory], failed: false } };
    expect(checkResult(PLAN, MEMORY, [first])).toBe("to-come");
    expect(checkResult(PLAN, MEMORY, [first, { step: secondRun, end: null }])).toBe("to-come");
    expect(checkResult(PLAN, MEMORY, [first, { ...first, step: secondRun }])).toBe("passed");
  });

  it("read from the score's output fails only when its own number is the one missing", () => {
    const failedWith = (readings: (typeof score)[]) =>
      checkResult(PLAN, MEMORY, [{ step: firstRun, end: { readings, failed: true } }]);
    expect(failedWith([score])).toBe("failed");
    expect(failedWith([])).toBe("to-come");
  });
});
