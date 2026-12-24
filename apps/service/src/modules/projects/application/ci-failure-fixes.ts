import { Injectable } from "@nestjs/common";
import type { LastCiFailureTask } from "../domain/ci-failure.js";
import type { Project } from "../domain/project.js";
import type { CodeHost } from "../ports/code-host.js";
import { Git } from "../ports/git.js";
import { PullRequestRepository } from "../ports/pull-request-repository.js";
import { CiFailureTasks } from "./ci-failure-tasks.js";
import { FetchedCommits } from "./fetched-commits.js";
import { Worktrees } from "./worktrees.js";

/** What became of a Task's fix: landed as a commit, still on its way, or ended with none. */
type Landing =
  | { readonly kind: "landed"; readonly commit: string }
  | { readonly kind: "landing" }
  | { readonly kind: "none"; readonly endedAt: Date | null };

/** Tells what became of the fix of the Task last made for a Workflow, for its next failure. */
@Injectable()
export class CiFailureFixes {
  constructor(
    private readonly tasks: CiFailureTasks,
    private readonly worktrees: Worktrees,
    private readonly pullRequests: PullRequestRepository,
    private readonly git: Git,
    private readonly commits: FetchedCommits,
  ) {}

  /** The Task as a run at `runCommit` finds it; undefined when it is gone. */
  async standingFor(
    project: Project,
    host: CodeHost,
    taskId: string,
    runCommit: string,
  ): Promise<LastCiFailureTask | undefined> {
    const task = await this.tasks.standingOf(taskId);
    if (task === undefined) return undefined;
    if (task.state === "open") return { taskId, standing: "open" };
    const { endedAt } = task;
    if (task.state === "dropped") return { taskId, standing: "ended-without-fix", endedAt };
    const landing = await this.landingOf(project, host, taskId);
    switch (landing.kind) {
      case "landing":
        return { taskId, standing: "landing" };
      case "none":
        return {
          taskId,
          standing: "ended-without-fix",
          endedAt: landing.endedAt ?? endedAt,
        };
      case "landed":
        return {
          taskId,
          standing: "landed",
          runHoldsFix: await this.holds(project, runCommit, landing.commit),
        };
    }
  }

  private async landingOf(project: Project, host: CodeHost, taskId: string): Promise<Landing> {
    const merged = await this.worktrees.landedOf(project, taskId);
    if (merged !== undefined) return { kind: "landed", commit: merged };
    const pullRequest = await this.pullRequests.ofTask(taskId);
    if (pullRequest === undefined) return { kind: "none", endedAt: null };
    const { state, endedAt, remoteUrl, number } = pullRequest;
    if (state === "open") return { kind: "landing" };
    if (state === "closed") return { kind: "none", endedAt };
    const commit = await host.mergeCommitOf(remoteUrl, number);
    return commit === undefined ? { kind: "landing" } : { kind: "landed", commit };
  }

  /** False too when either commit is nowhere to be found, such as after a force-push. */
  private async holds(project: Project, runCommit: string, fix: string): Promise<boolean> {
    if (!(await this.commits.has(project, runCommit))) return false;
    if (!(await this.commits.has(project, fix))) return false;
    return this.git.contains(project.path, runCommit, fix);
  }
}
