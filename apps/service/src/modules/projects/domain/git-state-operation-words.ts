import {
  shortCommit,
  type GitStateOperationAuthor,
  type GitStateOperationRecord,
} from "./git-state-operation.js";

/**
 * The words of the git-state operations' approval cards (design agents-and-git-state §6) and of
 * their answers to the Agent: what goes, where, and the state it is judged against.
 */

/** A discard's card lists this many paths, then how many more the call holds. */
export const DISCARD_PATHS_SHOWN = 20;

/** Where a discard acts, as the card's first line says it. */
export type DiscardPlace =
  | { readonly kind: "task"; readonly title: string }
  | { readonly kind: "office-clone"; readonly projectName: string };

export function discardApprovalLines(
  place: DiscardPlace,
  folder: string,
  {
    expectedHead,
    paths,
    why,
  }: {
    readonly expectedHead: string;
    readonly paths: readonly string[];
    readonly why: string;
  },
): readonly string[] {
  const where =
    place.kind === "task"
      ? `in ${place.title}'s worktree`
      : `in ${place.projectName}'s own checkout (The Office's clone)`;
  const more = paths.length - DISCARD_PATHS_SHOWN;
  return [
    `Discard the uncommitted changes ${where}`,
    `Folder: ${folder}`,
    `Stays at ${shortCommit(expectedHead)}`,
    ...paths.slice(0, DISCARD_PATHS_SHOWN),
    ...(more > 0 ? [`and ${more} more (every path is in the call below)`] : []),
    "Ignored files, such as dependencies, stay",
    whyLine(why),
  ];
}

export function releaseApprovalLines(
  folder: string,
  branch: string | null,
  { expectedHead, why }: { readonly expectedHead: string; readonly why: string },
): readonly string[] {
  return [
    `Folder: ${folder}`,
    `${branch ?? "The Task's branch"} stays at ${shortCommit(expectedHead)}`,
    "Ignored files, such as dependencies and screenshots, go with the folder",
    whyLine(why),
  ];
}

export function detachApprovalLines(
  folder: string,
  branch: string | null,
  { expectedHead, why }: { readonly expectedHead: string; readonly why: string },
): readonly string[] {
  return [
    `Folder: ${folder}`,
    `${branch ?? "Its branch"} is free; the checkout stays at ${shortCommit(expectedHead)}`,
    whyLine(why),
  ];
}

/** The commits a fast-forward brings, as known here: how many and the newest subjects. */
export interface FastForwardCommits {
  readonly count: number;
  readonly subjects: readonly string[];
}

/** The most subjects a fast-forward's card lists. */
export const FAST_FORWARD_SUBJECTS_SHOWN = 5;

export function fastForwardApprovalLines(
  {
    branch,
    from,
    to,
    why,
  }: {
    readonly branch: string;
    readonly from: string;
    readonly to: string;
    readonly why: string;
  },
  commits: FastForwardCommits | undefined,
): readonly string[] {
  const move = `${branch}: ${shortCommit(from)} → ${shortCommit(to)}`;
  if (commits === undefined) return [move, whyLine(why)];
  return [
    `${move}, ${commits.count} ${commits.count === 1 ? "commit" : "commits"}`,
    ...commits.subjects.slice(0, FAST_FORWARD_SUBJECTS_SHOWN),
    whyLine(why),
  ];
}

function whyLine(why: string): string {
  return `Why: ${why.trim()}`;
}

/**
 * What the Agent reads once an operation ran: what changed, with the operation's id; for a failed
 * one, git's words, nothing more changed.
 */
export function gitStateOperationWords(
  record: GitStateOperationRecord,
  heldWorktreeStays?: string,
): string {
  const id = `(operation ${record.id})`;
  if (record.outcome === "failed") {
    return `It failed, in git's words ${id}: ${record.detail ?? "git gave none"}`;
  }
  if (record.outcome !== "done") {
    return `It didn't finish ${id}: read the git state again.`;
  }
  const head = record.before.head === null ? "" : shortCommit(record.before.head);
  const branch = record.branch ?? "its branch";
  switch (record.operation) {
    case "release-worktree":
      return [
        `Released the worktree ${record.folder ?? ""}: ${branch} stays at ${head}, and the next Planning or Start makes the worktree again ${id}.`,
        ...(heldWorktreeStays === undefined ? [] : [heldWorktreeStays]),
      ].join(" ");
    case "discard-task-changes":
    case "discard-clone-changes": {
      const dropped = record.after?.paths?.length ?? record.before.paths?.length ?? 0;
      return `Discarded ${dropped} uncommitted ${dropped === 1 ? "path" : "paths"} in ${record.folder ?? ""}, which stays at ${head}; ignored files stayed ${id}.`;
    }
    case "detach-office-clone":
      return `Detached ${record.folder ?? ""} at ${head}: ${branch} is free, and the files stay ${id}.`;
    case "fast-forward-branch": {
      const to = record.after?.head == null ? "" : shortCommit(record.after.head);
      const where =
        record.folder === null ? "the ref alone moved" : `${record.folder} moved with it`;
      return `Fast-forwarded ${branch} from ${head} to ${to}; ${where} ${id}.`;
    }
  }
}

/**
 * The author with a Consultant's Allow once: the Consultant's Role key where no user allowed it.
 */
export function allowedByConsultant(
  author: GitStateOperationAuthor,
  consultant: string | undefined,
): GitStateOperationAuthor {
  if (consultant === undefined || author.allowedBy !== undefined) return author;
  return { ...author, allowedBy: consultant };
}
