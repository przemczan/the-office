import { Injectable } from "@nestjs/common";
import type { Project } from "../domain/project.js";
import {
  type CommitMessage,
  noRemoteError,
  type Publication,
  pullRequestBlockedError,
  pushFailure,
  type RemoteBranch,
} from "../domain/publication.js";
import { mergedBase } from "../domain/resolve.js";
import type { FreshInitiativeBranch, PublishBranchBase } from "../domain/task-base.js";
import { TestInstanceRefused } from "../domain/test-instance-refused.js";
import { CodeHostRefused } from "../ports/code-host.js";
import { Git, type GitVariables } from "../ports/git.js";
import { CodeHosts } from "./code-hosts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import {
  branchRef,
  conflicting,
  failure,
  PublishFailed,
  publishFailure,
  PublishSteps,
} from "./publish-steps.js";
import { TargetBranchCheckouts } from "./target-branch-checkouts.js";
import { TaskBases } from "./task-bases.js";
import { Worktrees } from "./worktrees.js";

/**
 * A Publish a branch Task's Publish (spec §2.3.4, "A Publish a branch Task's Publish"): its
 * worktree holds the source branch itself, which lands on the target branch, never the source, by
 * the Task's choice, under the repository's lock.
 * - Merge frees the target (`TargetBranchCheckouts`: The Office's clean clone is detached, any
 *   other checkout refuses it) and fast-forwards the local target to its freshly fetched copy,
 *   takes it into the source by one merge commit when it moved on (never a rebase), pushes the
 *   source when the base branch tracks a remote, then moves the target: Squash makes one commit of
 *   the source's tree on the target with the Task's commit message, Keep the commits fast-forwards
 *   the target to the source's tip. The target is pushed first when it tracks a remote, then moved
 *   locally from the commit it was read at.
 * - Open pull request pushes the source without force and opens a pull request into the target, or
 *   links the one already open, recording the Task's squash-or-keep choice as the recommended merge
 *   method, and worded by the Task's commit message (`pullRequestWords`); refused before the push
 *   when no pull request could be opened or the remote lacks the target.
 * A source that would conflict with the target ends Conflict, naming the files, with the target and
 * the source as they were. Never `Fixes #n` lines: the message is the one given.
 */
@Injectable()
export class BranchPublishing {
  constructor(
    private readonly git: Git,
    private readonly codeHosts: CodeHosts,
    private readonly commands: ProjectCommandRunner,
    private readonly worktrees: Worktrees,
    private readonly taskBases: TaskBases,
    private readonly steps: PublishSteps,
    private readonly targetCheckouts: TargetBranchCheckouts,
  ) {}

  async publish(
    project: Project,
    taskId: string,
    { source, target, action, commits }: PublishBranchBase,
    message: CommitMessage,
  ): Promise<Publication> {
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    if (action === "open-pull-request" && !upstream) {
      return { kind: "failed", error: noRemoteError(project.baseBranch) };
    }
    const variables = this.commands.variablesFor(project.environment);
    return this.git
      .exclusively(project.path, async (): Promise<Publication> => {
        const fresh = await this.taskBases
          .freshExistingBranch(project, target, variables, "chosen")
          .catch((error: unknown) => {
            throw failure(
              error,
              (said) => `Fetching ${target} of ${project.name} failed. git said: ${said}`,
            );
          });
        const ref = branchRef(source);
        const into = mergedBase(target, fresh.remote);
        if (await this.git.addsNothing(project.path, fresh.commit, ref)) {
          return { kind: "nothing-to-publish", branch: source, base: into };
        }
        const context = { project, taskId, branch: source, variables };
        return action === "merge"
          ? this.merge(context, fresh, upstream?.remote, commits, message)
          : this.openPullRequest(context, fresh, upstream?.remote ?? "", commits, message);
      })
      .catch(publishFailure);
  }

  /** Lands the source on the target by a merge: see the class. */
  private async merge(
    context: PublishContext,
    fresh: FreshInitiativeBranch,
    baseRemote: string | undefined,
    commits: "squash" | "keep",
    message: CommitMessage,
  ): Promise<Publication> {
    const { project, taskId, branch, variables } = context;
    const ref = branchRef(branch);
    const refusal = await this.targetCheckouts.free(
      project,
      fresh.branch,
      variables,
      "run Publish again",
    );
    if (refusal !== undefined) return { kind: "failed", error: refusal };
    // The local target catches up with the remote's first, so it is current whatever comes next.
    if (fresh.commit !== fresh.local) {
      await this.moveTarget(project, fresh.branch, fresh.commit, fresh.local);
    }
    // A target the remote lacks is the user's own, local branch: it tracks nothing to push to.
    const remote =
      fresh.remote && (await this.onRemote(project, fresh.remote, variables))
        ? fresh.remote
        : undefined;
    const into = mergedBase(fresh.branch, fresh.remote);
    const baseTakenIn = await this.steps.takeInByMerge(context, {
      commit: fresh.commit,
      name: into,
    });
    if (typeof baseTakenIn !== "string") return baseTakenIn;
    const head = await this.git.commitOf(project.path, ref);
    if (baseRemote !== undefined) {
      await this.steps.push(project, context, { remote: baseRemote, branch });
    }
    const commit =
      commits === "squash"
        ? await this.git.writeCommit(project.path, head, [fresh.commit], message.whole, variables)
        : head;
    if (remote) {
      this.steps.refusePush();
      await this.git.pushCommit(project.path, commit, remote, variables).catch((error: unknown) => {
        throw failure(error, (said) => pushFailure(branch, remote, said));
      });
    }
    await this.moveTarget(project, fresh.branch, commit, fresh.commit);
    await this.git.setRef(project.path, this.worktrees.landedRefOf(taskId), commit);
    // Forked from the target as taken in, so Changes shows the one commit that landed.
    await this.steps.recordPublished(project, {
      taskId,
      branch,
      baseCommit: fresh.commit,
      keepsPublishedTip: true,
    });
    return {
      kind: "merged",
      branch,
      into,
      commit,
      ...(commits === "squash" ? { subject: message.subject } : {}),
      head,
      baseTakenIn,
    };
  }

  /** Pushes the source and opens, or links, the pull request into the target: see the class. */
  private async openPullRequest(
    context: PublishContext,
    fresh: FreshInitiativeBranch,
    remote: string,
    commits: "squash" | "keep",
    message: CommitMessage,
  ): Promise<Publication> {
    const { project, taskId, branch, variables } = context;
    const base: RemoteBranch = { remote, branch: fresh.branch };
    const remoteUrl = await this.git.fetchUrlOf(project.path, remote);
    const cannotOpen = await this.codeHosts.whyCannotOpen(remoteUrl);
    if (cannotOpen !== undefined) {
      return { kind: "failed", error: pullRequestBlockedError(branch, base, cannotOpen) };
    }
    const notOnRemote = await this.steps.notOnRemote(project, base, variables);
    if (notOnRemote) return { kind: "failed", error: notOnRemote };
    const conflictedFiles = await this.git.conflictsOf(
      project.path,
      fresh.commit,
      branchRef(branch),
    );
    if (conflictedFiles.length > 0) return conflicting({ branch, base }, conflictedFiles);
    await this.steps.push(project, context, { remote, branch });
    await this.steps.recordPublished(project, {
      taskId,
      branch,
      baseCommit: fresh.commit,
      keepsPublishedTip: true,
    });
    const { subject, body } = await this.pullRequestWords(
      project,
      branch,
      fresh.commit,
      commits,
      message,
    );
    const request = { remoteUrl, baseBranch: base.branch, branch, title: subject, body };
    const pullRequest = await this.codeHosts.open(request).catch((error: unknown) => {
      if (error instanceof CodeHostRefused || error instanceof TestInstanceRefused) {
        throw new PublishFailed(error.message);
      }
      throw error;
    });
    await this.steps.recordPullRequest(project, taskId, {
      remoteUrl,
      number: pullRequest.number,
      url: pullRequest.url,
      title: subject,
      branch,
      baseBranch: base.branch,
      recommendedMergeMethod: commits === "squash" ? "squash" : "merge",
    });
    return { kind: "pull-request-opened", branch, url: pullRequest.url };
  }

  /**
   * The pull request's title and body: the Task's commit message, but for Keep the commits with no
   * message of the Task's own, the subject of the source's one commit the target lacks; with
   * several, the default stands, the Task's title.
   */
  private async pullRequestWords(
    project: Project,
    branch: string,
    targetCommit: string,
    commits: "squash" | "keep",
    message: CommitMessage,
  ): Promise<{ readonly subject: string; readonly body: string }> {
    if (commits === "squash" || message.written) return message;
    const { count, subjects } = await this.git.commitsNotIn(
      project.path,
      branchRef(branch),
      [targetCommit],
      1,
    );
    const [only] = subjects;
    return count === 1 && only !== undefined ? { subject: only, body: "" } : message;
  }

  /** Moves the local target from `from` to `to`; one moved meanwhile fails the Publish in words. */
  private async moveTarget(
    project: Project,
    target: string,
    to: string,
    from: string,
  ): Promise<void> {
    await this.git.moveRef(project.path, branchRef(target), to, from).catch((error: unknown) => {
      throw failure(
        error,
        (said) =>
          `${target} moved in ${project.name} while Publish ran, so it was left as it was. Run Publish again. git said: ${said}`,
      );
    });
  }

  /** Whether the remote has `branch`; asking it failing fails the Publish in words. */
  private onRemote(
    project: Project,
    branch: RemoteBranch,
    variables: GitVariables,
  ): Promise<boolean> {
    return this.git.remoteHasBranch(project.path, branch, variables).catch((error: unknown) => {
      throw failure(
        error,
        (said) => `Looking for ${branch.branch} on ${branch.remote} failed. git said: ${said}`,
      );
    });
  }
}

/** What a Publish a branch Task's Publish works with: the Task and its source branch. */
interface PublishContext {
  readonly project: Project;
  readonly taskId: string;
  readonly branch: string;
  readonly variables: GitVariables;
}
