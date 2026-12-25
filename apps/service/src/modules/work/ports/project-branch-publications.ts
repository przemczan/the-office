/** The choices of one Publish a branch Task, as Projects checks them (spec 5.5, "Publish a branch"). */
export interface BranchPublicationRequest {
  readonly projectId: string;
  readonly sourceBranch: string;
  readonly targetBranch: string;
  readonly action: "merge" | "open-pull-request";
  readonly commits: "squash" | "keep";
  /**
   * The held Task whose `office/<id>` branch is the source: its own worktree may check it out
   * while the Task runs, so it doesn't refuse the source as checked out elsewhere.
   */
  readonly heldTaskId: string | undefined;
}

/** How a branch exists in a Project's repository. */
export type BranchKind = "local" | "remote" | "both";

/** What the Publish a branch window offers for a Project, as the repository shows it. */
export interface BranchPublicationChoices {
  readonly baseBranch: string;
  readonly branches: readonly {
    readonly name: string;
    readonly kind: BranchKind;
    readonly refusal: string | undefined;
  }[];
  /** Why no pull request can be opened (no Sign in with GitHub, no remote); undefined when one can. */
  readonly pullRequestRefusal: string | undefined;
  /** The chosen pair's refusals and figures; undefined while source or target is left out. */
  readonly pair:
    | {
        readonly sourceRefusal: string | undefined;
        readonly targetRefusal: string | undefined;
        /** From the subjects of the commits on `target..source`. */
        readonly suggestedCommitMessage: string;
        readonly commitCount: number;
        readonly targetMovedSinceFork: boolean;
      }
    | undefined;
}

/**
 * The repository side of Publish a branch, which the Projects module fills; the composition root
 * binds it. None of it runs inside a database hold.
 */
export abstract class ProjectBranchPublications {
  /**
   * Every reason the request is refused in the repository, its remote fetched first, in the spec's
   * words; none when it can go.
   */
  abstract check(request: BranchPublicationRequest): Promise<readonly string[]>;

  /** What the window offers, as known in the repository: the remote isn't fetched. */
  abstract listChoices(
    projectId: string,
    chosen: {
      readonly source: string | undefined;
      readonly target: string | undefined;
      readonly action: "merge" | "open-pull-request";
    },
  ): Promise<BranchPublicationChoices>;
}
