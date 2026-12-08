import type {
  GitStateOperation,
  GitStateOperationKind,
  GitStateSnapshot,
  NamedGitStateOperation,
  Role,
} from "@the-office/contracts";
import type { Tone } from "../../shell/tone-words.ts";
import { ALLOWED_BY_AUTHORITY } from "./environment-labels.ts";

export const NO_GIT_OPERATIONS = "No git operation has run for this Project yet.";

/** Each git-state operation as the Project page names it. */
export const GIT_OPERATION_NAMES: Readonly<Record<GitStateOperationKind, string>> = {
  "release-worktree": "Release worktree",
  "discard-task-changes": "Discard uncommitted changes in a Task's worktree",
  "discard-clone-changes": "Discard uncommitted changes in The Office's clone",
  "fast-forward-branch": "Fast-forward branch",
  "detach-office-clone": "Detach The Office's clone",
};

/** Each outcome's badge. */
export const GIT_OPERATION_OUTCOMES: Readonly<
  Record<GitStateOperation["outcome"], { readonly tone: Tone; readonly label: string }>
> = {
  started: { tone: "info", label: "Running" },
  done: { tone: "success", label: "Done" },
  failed: { tone: "danger", label: "Failed" },
  interrupted: { tone: "warning", label: "Didn't finish" },
};

export const INTERRUPTED_WORDS = "The Office stopped while it ran.";

/** A commit as the Project page shows it: its first 12 characters, as the service words it. */
export function shortCommit(commit: string): string {
  return commit.slice(0, 12);
}

function personNamed(roleKey: string, roles: readonly Role[] | undefined): string {
  return roles?.find((role) => role.key === roleKey)?.card.name ?? roleKey;
}

/** Who made it: a person by their Role's name now, a user by name ("a former user" when gone). */
export function madeByWords(
  operation: NamedGitStateOperation,
  roles: readonly Role[] | undefined,
): string {
  return operation.madeBy.kind === "person"
    ? personNamed(operation.madeBy.roleKey, roles)
    : (operation.madeByName ?? "a former user");
}

/**
 * Who allowed it: "Allowed by Ann Lee" for a user, "Allowed by Grace" for a Consultant, or
 * "Allowed by their Authority" when nobody had to. Undefined for a user's own operation.
 */
export function allowedByWords(
  operation: NamedGitStateOperation,
  roles: readonly Role[] | undefined,
): string | undefined {
  if (operation.allowedByName !== null) return `Allowed by ${operation.allowedByName}`;
  if (operation.allowedBy !== null) return `Allowed by ${personNamed(operation.allowedBy, roles)}`;
  return operation.madeBy.kind === "person" ? ALLOWED_BY_AUTHORITY : undefined;
}

/** A side of the operation: "office/1a2b at 1a2b3c4d5e6f", "detached at …", or "nothing". */
export function snapshotWords({ branch, head }: GitStateSnapshot): string {
  if (head === null) return branch ?? "nothing";
  const at = `at ${shortCommit(head)}`;
  return branch === null ? `detached ${at}` : `${branch} ${at}`;
}

/** "Before: main at 1a2b… → after: main at 3c4d…", or the before alone until it ended. */
export function beforeAfterWords(operation: GitStateOperation): string {
  const before = `Before: ${snapshotWords(operation.before)}`;
  if (operation.after === null) return before;
  if (operation.operation === "release-worktree") return `${before} → after: released`;
  return `${before} → after: ${snapshotWords(operation.after)}`;
}

/** The paths a discard listed before it, or dropped after; none for the other operations. */
export function pathsOf(operation: GitStateOperation): readonly string[] {
  return operation.before.paths ?? operation.after?.paths ?? [];
}

/** The lead of a git operation's line in the Project's Recent activity. */
export const GIT_ACTIVITY_LEAD = "Git:";

/** A git operation's line in Recent activity after its lead: "Release worktree by Nina". */
export function gitActivityWords(
  operation: NamedGitStateOperation,
  roles: readonly Role[] | undefined,
): string {
  return `${GIT_OPERATION_NAMES[operation.operation]} by ${madeByWords(operation, roles)}`;
}
