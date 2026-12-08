import type { NamedGitStateOperationRecord } from "../../projects/index.js";

/**
 * A Task's git-state operation as Projects reads it back with its users named: a release made by
 * the person in the Role developer, done, at 2026-12-08T10:00Z, unless `changes` says otherwise.
 */
export function aNamedGitStateOperation(
  taskId: string,
  changes: Partial<NamedGitStateOperationRecord> = {},
): NamedGitStateOperationRecord {
  const branch = `office/${taskId}`;
  return {
    id: `operation-${taskId}`,
    projectId: "project",
    taskId,
    operation: "release-worktree",
    folder: `/worktrees/${taskId}`,
    branch,
    why: "Another Task needs the branch.",
    madeBy: { kind: "person", roleKey: "developer", taskId },
    askedBy: null,
    allowedBy: null,
    before: { head: "1a2b3c4d".repeat(5), branch },
    after: { head: "1a2b3c4d".repeat(5), branch: null },
    outcome: "done",
    detail: null,
    startedAt: new Date("2026-12-08T10:00:00.000Z"),
    endedAt: new Date("2026-12-08T10:00:01.000Z"),
    madeByName: null,
    askedByName: null,
    allowedByName: null,
    ...changes,
  };
}
