import type { Git } from "../ports/git.js";
import { TaskBases } from "./task-bases.js";

/**
 * TaskBases with Work's lookup stood in for: every Task starts from the base branch, unless a test
 * gives it an Initiative's branch, makes it a Publishing Task of one, or makes it a Conflict
 * resolution Task of another Task's pull request, or a Publish a branch Task of a source branch.
 */
export class TaskBasesForTests extends TaskBases {
  /** The Initiative's branch of each Task that has one, by its id. */
  readonly initiativeBranches = new Map<string, string>();
  /** The Target branch each Task has picked, by its id. */
  readonly chosenBranches = new Map<string, string>();
  /** The Initiative's branch each Publishing Task holds, by its id. */
  readonly publishingTasks = new Map<string, string>();

  /** The Task whose pull request each Conflict resolution Task resolves, by its id. */
  readonly pullRequestsResolved = new Map<string, string>();

  /** The source and target branches of each Publish a branch Task, by its id. */
  readonly branchPublications = new Map<
    string,
    {
      readonly source: string;
      readonly target: string;
      readonly action?: "merge" | "open-pull-request";
      readonly commits?: "squash" | "keep";
    }
  >();

  constructor(git: Git) {
    super(git);
    this.register(async (_projectId, taskId) => {
      const resolved = this.pullRequestsResolved.get(taskId);
      if (resolved !== undefined) return { kind: "pull-request", taskId: resolved };
      const publication = this.branchPublications.get(taskId);
      if (publication !== undefined) {
        return {
          kind: "publish-branch",
          source: publication.source,
          target: publication.target,
          action: publication.action ?? "merge",
          commits: publication.commits ?? "squash",
        };
      }
      const publishing = this.publishingTasks.get(taskId);
      if (publishing !== undefined) return { kind: "publishing-task", branch: publishing };
      const chosen = this.chosenBranches.get(taskId);
      if (chosen !== undefined)
        return { kind: "existing-branch", origin: "chosen", branch: chosen };
      const branch = this.initiativeBranches.get(taskId);
      return branch === undefined
        ? { kind: "base-branch" }
        : { kind: "existing-branch", origin: "initiative", branch };
    });
  }
}
