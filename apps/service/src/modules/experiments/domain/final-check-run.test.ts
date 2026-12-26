import { describe, expect, it } from "vitest";
import { begunTry, type FinishedTry } from "./experiment-try.js";
import {
  finallyChecked,
  holdsUp,
  NO_FINAL_CHECK_RUN,
  runToCome,
  whyNotRunAgain,
  type FinalCheckRun,
} from "./final-check-run.js";
import type { TryResult } from "./tries-end.js";

function finished(number: number, result: TryResult, standing: number | null): FinishedTry {
  return { ...begunTry(number, "c0ffee", new Date(0)), state: "finished", result, standing };
}

const numbers = (tries: readonly FinishedTry[]) => tries.map(({ number }) => number);

describe("The final check's tries (spec 2.21)", () => {
  it("are the last 3 kept, the last one first", () => {
    const kept = [1, 2, 4, 6].map((number) => finished(number, "kept", 60 - number));
    expect(numbers(finallyChecked([...kept, finished(7, "undone", 1)]))).toEqual([6, 4, 2]);
    expect(finallyChecked([finished(1, "undone", 1)])).toEqual([]);
  });

  it("hold up only when their final score is better than the start's", () => {
    expect(holdsUp("higher", 101, 100)).toBe(true);
    expect(holdsUp("higher", 100, 100)).toBe(false);
    expect(holdsUp("lower", 101, 100)).toBe(false);
    expect(holdsUp("higher", -1, -2)).toBe(true);
  });
});

describe("Running it again on an ended Experiment (spec 2.21)", () => {
  const kept = [finished(1, "kept", 40)];
  const done: FinalCheckRun = { ...runToCome("run", null, "c0ffee"), endedAt: new Date(0) };
  const why = (...atEnd: FinalCheckRun[]) =>
    whyNotRunAgain("ended", kept, { ...NO_FINAL_CHECK_RUN, atEnd });

  it("is refused once every run ended without failing", () => {
    expect(why(done, done)).toBe("Its final check has already run.");
  });

  it("can be asked for when a run failed or broke off", () => {
    const failure = { reason: "Exited with code 1.", commandLine: null, labelNotFound: null };
    expect(why(done, { ...done, failure })).toBeUndefined();
    expect(why(done, runToCome("run", 1, "try-1"))).toBeUndefined();
  });
});
