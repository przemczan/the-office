import { describe, expect, it } from "vitest";
import {
  gitStateOperationWords,
  taskGitStateOperationsOf,
  type TaskGitStateOperation,
} from "./git-state-operation-words.js";
import { aNamedGitStateOperation } from "./git-state-operation-words.fixtures.js";
import { historyOf, taskHistoryLines } from "./record-edits.js";
import type { StateChange } from "./state-change.js";

const ANN = "00000000-0000-4000-8000-000000000001";
const BEN = "00000000-0000-4000-8000-000000000002";

function entryOf(
  changes: Parameters<typeof aNamedGitStateOperation>[1] = {},
): TaskGitStateOperation {
  const [entry] = taskGitStateOperationsOf([aNamedGitStateOperation("task", changes)]);
  if (!entry) throw new Error("No entry.");
  return entry;
}

const A_DISCARD = {
  operation: "discard-task-changes",
  before: { head: "abc", branch: "office/task", paths: ["src/a.ts", "src/b.ts"] },
} as const;

describe("a Task's git-state operation in its History", () => {
  it("names who made it, the user who asked and the one who allowed it", () => {
    expect(
      gitStateOperationWords(
        entryOf({ askedBy: ANN, askedByName: "Ann Lee", allowedBy: BEN, allowedByName: "Ben Ito" }),
      ),
    ).toBe(
      "Worktree released by the person in the Role developer, asked by the user Ann Lee, allowed by the user Ben Ito: Another Task needs the branch.",
    );
    expect(gitStateOperationWords(entryOf())).toBe(
      "Worktree released by the person in the Role developer: Another Task needs the branch.",
    );
  });

  it("names a Consultant who allowed it by their Role, and a removed user as a former user", () => {
    const entry = entryOf({
      askedBy: ANN,
      askedByName: "a former user",
      allowedBy: "cto",
      allowedByName: null,
    });
    expect(entry).toMatchObject({
      by: "the person in the Role developer",
      askedBy: "a former user",
      allowedBy: "the person in the Role cto",
    });
    expect(entryOf({ madeBy: { kind: "user", userId: ANN }, madeByName: "Ann Lee" }).by).toBe(
      "the user Ann Lee",
    );
  });

  it("counts a discard's files, one in the singular", () => {
    expect(gitStateOperationWords(entryOf(A_DISCARD))).toBe(
      "Uncommitted changes discarded (2 files) by the person in the Role developer: Another Task needs the branch.",
    );
    expect(
      gitStateOperationWords(
        entryOf({ ...A_DISCARD, before: { ...A_DISCARD.before, paths: ["src/a.ts"] } }),
      ),
    ).toBe(
      "Uncommitted changes discarded (1 file) by the person in the Role developer: Another Task needs the branch.",
    );
  });

  it("says one running, failed in git's words, or that didn't finish", () => {
    expect(gitStateOperationWords(entryOf({ outcome: "started", after: null }))).toBe(
      "Worktree release by the person in the Role developer: Another Task needs the branch. — running",
    );
    expect(
      gitStateOperationWords(
        entryOf({ ...A_DISCARD, outcome: "failed", detail: "error: unable to unlink src/a.ts" }),
      ),
    ).toBe(
      "Discard of uncommitted changes (2 files) by the person in the Role developer: Another Task needs the branch. — failed: error: unable to unlink src/a.ts",
    );
    expect(gitStateOperationWords(entryOf({ outcome: "interrupted", after: null }))).toBe(
      "Worktree release by the person in the Role developer: Another Task needs the branch. — didn't finish: The Office stopped while it ran",
    );
  });

  it("keeps a Task's own operations only, a release with no paths", () => {
    expect(
      taskGitStateOperationsOf([
        aNamedGitStateOperation("task", { operation: "fast-forward-branch" }),
        aNamedGitStateOperation("task"),
      ]),
    ).toEqual([
      {
        operation: "release-worktree",
        outcome: "done",
        at: new Date("2026-12-08T10:00:00.000Z"),
        by: "the person in the Role developer",
        askedBy: null,
        allowedBy: null,
        why: "Another Task needs the branch.",
        folder: "/worktrees/task",
        branch: "office/task",
        head: "1a2b3c4d".repeat(5),
        paths: [],
        detail: null,
      },
    ]);
  });

  it("merges by when each started, and lists a discard's paths under its line", () => {
    const created: StateChange = {
      from: undefined,
      to: "backlog",
      at: new Date("2026-12-08T09:00:00.000Z"),
      by: { kind: "person", roleKey: "cto" },
    };
    const started: StateChange = {
      from: "ready",
      to: "in-progress",
      at: new Date("2026-12-08T11:00:00.000Z"),
      by: { kind: "pipeline" },
    };
    const discard = entryOf(A_DISCARD);

    expect(
      historyOf([created, started], [], [], [], [], [], [discard]).map(({ kind }) => kind),
    ).toEqual(["state-change", "git-state-operation", "state-change"]);
    expect(taskHistoryLines([created, started], [], [], [], [], [discard])).toEqual([
      "History:",
      "- 2026-12-08T09:00:00.000Z: created in Backlog, by the person in the Role cto",
      "- 2026-12-08T10:00:00.000Z: Uncommitted changes discarded (2 files) by the person in the Role developer: Another Task needs the branch.",
      "  - src/a.ts",
      "  - src/b.ts",
      "- 2026-12-08T11:00:00.000Z: Ready → In progress, by its Pipeline",
    ]);
  });
});
