import { describe, expect, it } from "vitest";
import { hasStarted, runAnswerIn, setupAnswerIn } from "./guard-answers.js";

const answered = (firstLine: string, rest: string, timedOut = false) =>
  ({ kind: "answered", firstLine, rest, cutBytes: 0, timedOut }) as const;

describe("what the guard answers", () => {
  it("reads the setup's version and each command's fingerprint", () => {
    expect(
      setupAnswerIn(
        answered("the-office-guard 1 check", "status abc\nback-up def\nthe-office-guard ended 0\n"),
      ),
    ).toEqual({ kind: "checked", version: 1, fingerprints: { status: "abc", "back-up": "def" } });
    expect(setupAnswerIn(answered("Welcome!", ""))).toEqual({ kind: "no-setup" });
  });

  it("tells a command that failed from one refused, lost or past its time limit", () => {
    const started = "the-office-guard 1 started";
    expect(runAnswerIn(answered(started, "one\nthe-office-guard ended 3\n"))).toEqual({
      kind: "ended",
      output: "one",
      exitCode: 3,
    });
    expect(runAnswerIn(answered(started, "the-office-guard ended 0\n"))).toEqual({
      kind: "ended",
      output: "",
      exitCode: 0,
    });
    expect(runAnswerIn(answered("the-office-guard 1 refused command-changed", ""))).toEqual({
      kind: "refused",
      why: "command-changed",
    });
    expect(runAnswerIn(answered(started, "one\nthe-office-guard gone\n"))).toEqual({
      kind: "gone",
      output: "one",
    });
    expect(runAnswerIn(answered(started, "half")).kind).toBe("lost");
    expect(runAnswerIn(answered(started, "half", true)).kind).toBe("timed-out");
  });

  it("says whether the command runs", () => {
    expect(hasStarted(answered("the-office-guard 2 started", ""))).toBe(true);
    expect(hasStarted(answered("the-office-guard 2 refused busy", ""))).toBe(false);
    expect(hasStarted(answered("", ""))).toBe(false);
  });

  it("takes only the last line as the guard's own end", () => {
    const answer = runAnswerIn(
      answered(
        "the-office-guard 1 started",
        "the-office-guard ended 0\nmore\nthe-office-guard ended 1\n",
      ),
    );
    expect(answer).toEqual({
      kind: "ended",
      output: "the-office-guard ended 0\nmore",
      exitCode: 1,
    });
  });
});
