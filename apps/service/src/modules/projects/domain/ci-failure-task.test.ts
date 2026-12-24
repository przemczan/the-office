import { describe, expect, it } from "vitest";
import {
  asCode,
  ciFailureDescription,
  ciFailureTaskTitle,
  type CiFailureFacts,
} from "./ci-failure-task.js";

const FACTS: CiFailureFacts = {
  workflow: "Verify",
  branch: "main",
  runNumber: 41,
  url: "https://github.com/office/tools/actions/runs/7",
  commit: "c".repeat(40),
  jobs: [{ name: "test", failedSteps: ["Run tests"] }],
  commits: [
    { commit: "d".repeat(40), subject: "fix: a thing", task: { id: "task-1", title: "A thing" } },
  ],
  lastPassedCommit: "a".repeat(40),
  logMissing: null,
};

describe("a failed CI run's Task", () => {
  it("names the Workflow and branch, on one line", () => {
    expect(ciFailureTaskTitle(FACTS)).toBe("Verify fails on main");
    expect(ciFailureTaskTitle({ workflow: "Ver\nify", branch: "main" })).toBe(
      "Ver ify fails on main",
    );
  });

  it("holds the run's link, the failed jobs and steps, and the commits with their Tasks", () => {
    const description = ciFailureDescription(FACTS);
    expect(description).toContain("[#41](https://github.com/office/tools/actions/runs/7)");
    expect(description).toContain("- `test`, at `Run tests`");
    expect(description).toContain(
      "- `dddddddd` `fix: a thing`, landed by the Task `A thing` (task-1)",
    );
    expect(description).toContain("The log around the errors is attached.");
  });

  it("says why the log is missing and that no pass is known", () => {
    const description = ciFailureDescription({
      ...FACTS,
      lastPassedCommit: null,
      logMissing: "GitHub answered HTTP 403.",
    });
    expect(description).toContain("The log couldn't be attached: GitHub answered HTTP 403.");
    expect(description).toContain("no run that passed is known");
  });

  it("says when the commits couldn't be read, and when none came since the pass", () => {
    expect(ciFailureDescription({ ...FACTS, commits: null })).toContain("They couldn't be read.");
    expect(ciFailureDescription({ ...FACTS, commits: [] })).toContain(
      "None: the same code passed before.",
    );
  });

  it("shows the code host's text as code that it can't close", () => {
    expect(asCode("a `b` ``c``\n# d")).toBe("```a `b` ``c`` # d```");
    expect(asCode("`x`")).toBe("`` `x` ``");
  });
});
