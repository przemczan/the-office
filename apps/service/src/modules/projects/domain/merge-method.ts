/** How a pull request's commits land on its base: a merge commit, squashed into one, or rebased. */
export const MERGE_METHODS = ["merge", "squash", "rebase"] as const;
export type MergeMethod = (typeof MERGE_METHODS)[number];

/** The merge method the Merge dialog picks first, and what it warns of. */
export interface RecommendedMergeMethod {
  /** Undefined only when the host allows no method at all. */
  readonly recommended: MergeMethod | undefined;
  /** Why the pick may not be what the user wants, in plain words; undefined when nothing is. */
  readonly warning: string | undefined;
}

const INITIATIVE_BRANCH = "initiative/";

/**
 * The method recorded at Publish (a Publish a branch Task's Squash or Keep the commits) when the
 * host allows it. Else a merge commit for an Initiative's branch (`initiative/<short name>`), which
 * keeps each of its Tasks' commits, and one squashed commit for anything else, a Task's branch among
 * them; when the host doesn't allow that, the first it allows. A pull request whose commits are to
 * be kept, an Initiative's or Keep the commits', that the host won't merge with a merge commit is
 * warned of, as squash and rebase rewrite them.
 */
export function recommendedMergeMethod(
  branch: string,
  allowed: readonly MergeMethod[],
  recorded: MergeMethod | null = null,
): RecommendedMergeMethod {
  if (recorded !== null && allowed.includes(recorded)) {
    return { recommended: recorded, warning: undefined };
  }
  const ofInitiative = branch.startsWith(INITIATIVE_BRANCH);
  const preferred: MergeMethod = ofInitiative ? "merge" : "squash";
  const recommended = allowed.includes(preferred) ? preferred : allowed[0];
  const warning = allowed.includes("merge") ? undefined : rewriteWarning(ofInitiative, recorded);
  return { recommended, warning };
}

/** Why a pull request whose commits are to be kept can't be merged as it should. */
function rewriteWarning(ofInitiative: boolean, recorded: MergeMethod | null): string | undefined {
  if (recorded === "merge") {
    return "The repository doesn't allow merge commits, so squashing or rebasing rewrites the commits Keep the commits was to carry unchanged.";
  }
  return ofInitiative
    ? "The repository doesn't allow merge commits, so squashing or rebasing rewrites the Initiative's commits: each Task's commit on the base branch is replaced by new ones."
    : undefined;
}
