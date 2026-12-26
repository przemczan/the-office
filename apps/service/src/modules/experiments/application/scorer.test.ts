import { describe, expect, it } from "vitest";
import type { ScoringPlan } from "../domain/scoring.js";
import { keptOutput, Scorer, type ScoringLog } from "./scorer.js";

const KEPT_BYTES = 256 * 1024;

describe("a scoring", () => {
  it("ends the run whose place breaks, saying why in its output", async () => {
    const plan: ScoringPlan = {
      commandsBefore: [],
      scoreCommand: { name: "Benchmark", commandLine: "npm run bench" },
      scoreLabel: "score",
      runs: 2,
      timeLimitMinutes: 1,
      checks: [],
    };
    const ended: Parameters<ScoringLog["ended"]>[] = [];
    const log: ScoringLog = {
      began: (position) => Promise.resolve(`run-${position}`),
      ended: (...end) => {
        ended.push(end);
        return Promise.resolve();
      },
    };
    const place = {
      run: () => Promise.reject(new Error("The worktree is gone.")),
      installed: () => Promise.resolve(),
    };

    const end = await new Scorer().score(plan, place, log, new AbortController().signal);

    expect(end).toEqual({
      kind: "failed",
      runId: "run-0",
      readings: [],
      failure: { reason: "Couldn't run." },
    });
    expect(ended).toEqual([
      ["run-0", { exitCode: null, readings: [], failed: true, output: "The worktree is gone." }],
    ]);
  });
});

describe("the output kept", () => {
  it("has no colour codes and no NUL", () => {
    expect(keptOutput("\u001b[32mscore: 1\u001b[0m\0")).toBe("score: 1");
  });

  it("is its end alone when it is long, never from the middle of a character", () => {
    const kept = keptOutput(`start ${"é".repeat(KEPT_BYTES / 2)}!`);
    expect(Buffer.byteLength(kept)).toBe(KEPT_BYTES - 1);
    expect(kept.startsWith("é")).toBe(true);
    expect(kept.endsWith("é!")).toBe(true);
  });
});
