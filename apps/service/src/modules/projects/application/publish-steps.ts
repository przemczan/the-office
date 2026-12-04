import { randomUUID } from "node:crypto";
import { Injectable, Logger, Optional } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import type { MergeMethod } from "../domain/merge-method.js";
import type { Project } from "../domain/project.js";
import { openedPullRequest } from "../domain/pull-request.js";
import { PullRequestOpened } from "../domain/pull-request-events.js";
import {
  baseMovedError,
  type BaseTakenIn,
  type Publication,
  pushFailure,
  type RemoteBranch,
} from "../domain/publication.js";
import { mergeMessage } from "../domain/resolve.js";
import { ExistingBranchUnusable, type FreshBase } from "../domain/task-base.js";
import { refuseInTestInstance, TestInstanceRefused } from "../domain/test-instance-refused.js";
import { Git, GitCommandFailed, type GitVariables } from "../ports/git.js";
import { PullRequestRepository } from "../ports/pull-request-repository.js";
import { Worktrees } from "./worktrees.js";

/** Who has a branch Publish moves checked out: no worktree, or this Project's Publishing Task's. */
export type BranchHolder =
  | { readonly kind: "none" }
  | { readonly kind: "publishing-task"; readonly taskId: string; readonly path: string };

/** What a take-in of a base into a Task's branch works with. */
export interface TakeInContext {
  readonly project: Project;
  readonly taskId: string;
  readonly branch: string;
  readonly variables: GitVariables;
}

/** Where a Publish leaves a Task's branch for Changes: its fork point and, when kept, its tip. */
export interface PublishedBranch {
  readonly taskId: string;
  readonly branch: string;
  /** The base's commit the branch is compared with; its merge base with the tip is the fork point. */
  readonly baseCommit: string;
  /** The tip is kept too (`Worktrees.publishedRefOf`), for a branch Publish doesn't own. */
  readonly keepsPublishedTip?: boolean;
}

/** A pull request Publish opened, for the list of them. */
export interface OpenedPullRequestRecord {
  readonly remoteUrl: string;
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly branch: string;
  readonly baseBranch: string;
  readonly recommendedMergeMethod?: MergeMethod;
}

/** A step of Publish that failed in a way the Stage's on-failure target or the user handles. */
export class PublishFailed extends Error {}

/** A failed step as a failed Publish; anything else is a fault and stays as it is. */
export function publishFailure(error: unknown): Publication {
  if (
    error instanceof PublishFailed ||
    error instanceof ExistingBranchUnusable ||
    error instanceof TestInstanceRefused
  ) {
    return { kind: "failed", error: error.message };
  }
  throw error;
}

/** git's refusal as a PublishFailed in `words`; anything else is a fault and stays as it is. */
export function failure(error: unknown, words: (said: string) => string): unknown {
  return error instanceof GitCommandFailed ? new PublishFailed(words(error.detail)) : error;
}

/**
 * The branch would conflict with the base: Publish ends Conflict (spec §2.3.4, "Publish's results").
 */
export function conflicting(
  { branch, base }: { readonly branch: string; readonly base: RemoteBranch },
  conflictedFiles: readonly string[],
): Publication {
  return {
    kind: "base-moved",
    error: baseMovedError(branch, base, conflictedFiles),
    base,
    conflictedFiles,
  };
}

export function targetBranchNotOnRemoteError(target: RemoteBranch): string {
  return `The Target branch ${target.branch} isn't on ${target.remote}, so a pull request can't be opened into it. Push it there first, then run Publish again.`;
}

export function branchRef(branch: string): string {
  return `refs/heads/${branch}`;
}

/**
 * The steps every Publish shares (`Publishing`, `BranchPublishing`): pushes that a test instance
 * refuses, a take-in of a base by a merge, the refusal of a Target branch checked out somewhere,
 * and the records a Publish leaves (the published refs, the pull request it opened).
 */
@Injectable()
export class PublishSteps {
  private readonly logger = new Logger(PublishSteps.name);

  constructor(
    private readonly git: Git,
    private readonly worktrees: Worktrees,
    private readonly pullRequests: PullRequestRepository,
    private readonly events: EventBus,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  /**
   * Checked before every `Git.push` and `Git.pushCommit`: a test instance of The Office pushes
   * nothing (spec §6, "Test instances"), its Publish failing in those words.
   */
  refusePush(): void {
    refuseInTestInstance(this.testInstance.on, "push");
  }

  /** Pushes the Task's branch to `into` without force. */
  async push(
    project: Project,
    { branch, variables }: { readonly branch: string; readonly variables: GitVariables },
    into: RemoteBranch,
  ): Promise<void> {
    this.refusePush();
    await this.git.push(project.path, branch, into, variables).catch((error: unknown) => {
      throw failure(error, (said) => pushFailure(branch, into, said));
    });
  }

  /**
   * Why Publish can't go into the Target branch `target` on the remote: the remote doesn't have it,
   * and Publish never pushes the user's branch itself, or asking the remote failed. Undefined when
   * the remote has it.
   */
  async notOnRemote(
    project: Project,
    target: RemoteBranch,
    variables: GitVariables,
  ): Promise<string | undefined> {
    try {
      const onRemote = await this.git.remoteHasBranch(project.path, target, variables);
      return onRemote ? undefined : targetBranchNotOnRemoteError(target);
    } catch (error) {
      if (!(error instanceof GitCommandFailed)) throw error;
      return `Looking for ${target.branch} on ${target.remote} failed. git said: ${error.detail}`;
    }
  }

  /**
   * A Target branch is the user's own, so it is moved only while no worktree has it checked out,
   * the Project's own checkout among them: a ref moved under a working copy would corrupt it.
   */
  async chosenBranchHolder(
    project: Project,
    targetBranch: string,
  ): Promise<BranchHolder | { readonly kind: "failed"; readonly error: string }> {
    const checkedOutIn = await this.git.worktreeOf(project.path, targetBranch);
    if (checkedOutIn === undefined) return { kind: "none" };
    return {
      kind: "failed",
      error: `The Target branch ${targetBranch} is checked out in ${checkedOutIn}, so Publish can't move it. Check out another branch there, then run Publish again.`,
    };
  }

  /**
   * Takes `base` into the Task's branch in its worktree: a fast-forward when the branch has nothing
   * `base` lacks, else one merge commit; the conflict that would keep it from doing so, before
   * anything changes, otherwise.
   */
  async takeInByMerge(
    { project, taskId, branch, variables }: TakeInContext,
    base: FreshBase,
  ): Promise<BaseTakenIn | Publication> {
    const ref = branchRef(branch);
    if (await this.git.contains(project.path, ref, base.commit)) return "not-needed";
    const conflictedFiles = await this.git.conflictsOf(project.path, base.commit, ref);
    if (conflictedFiles.length > 0)
      return conflicting({ branch, base: base.name }, conflictedFiles);
    const worktreePath = this.worktrees.pathOf(project, taskId);
    const merged = (said: string): string =>
      `Merging ${base.name.branch} into ${branch} failed. git said: ${said}`;
    if (await this.git.contains(project.path, base.commit, ref)) {
      await this.git.fastForward(worktreePath, base.commit, variables).catch((error: unknown) => {
        throw failure(error, merged);
      });
      return "by-merge";
    }
    const merge = await this.git
      .merge(worktreePath, base.commit, mergeMessage(base.name, branch), variables)
      .catch((error: unknown) => {
        throw failure(error, merged);
      });
    if (merge.kind === "merged") return "by-merge";
    await this.git.abortMerge(worktreePath, variables);
    return conflicting({ branch, base: base.name }, merge.conflictedFiles);
  }

  /**
   * Keeps where the published branch forked from the base, so Changes shows what Publish shipped
   * after the base takes it (the user's answer of 2026-10-26).
   */
  async recordPublished(
    project: Project,
    { taskId, branch, baseCommit, keepsPublishedTip }: PublishedBranch,
  ): Promise<void> {
    const tip = await this.git.commitOf(project.path, branchRef(branch));
    const forkedAt = await this.git.mergeBase(project.path, baseCommit, tip);
    await this.git.setRef(project.path, this.worktrees.publishedFromRefOf(taskId), forkedAt);
    if (keepsPublishedTip) {
      await this.git.setRef(project.path, this.worktrees.publishedRefOf(taskId), tip);
    }
  }

  /** Whether the Task has a pull request open from an earlier Publish. */
  async hasOpenPullRequest(taskId: string): Promise<boolean> {
    const pullRequest = await this.pullRequests.ofTask(taskId);
    return pullRequest !== undefined && pullRequest.endedAt === null;
  }

  /**
   * Keeps the pull request just opened for the list of them, then announces it. It is already open
   * on the code host, so a failure to keep it is logged and never fails the Publish; the watch
   * adopts it from the host's list by its branch.
   */
  async recordPullRequest(
    project: Project,
    taskId: string,
    opened: OpenedPullRequestRecord,
  ): Promise<void> {
    const openedAt = new Date();
    try {
      await this.pullRequests.record(
        openedPullRequest({ id: randomUUID(), projectId: project.id, taskId, openedAt, ...opened }),
      );
    } catch (error) {
      this.logger.error(
        `Pull request ${opened.url} of ${project.name} was opened but couldn't be recorded: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    await this.events.publish(
      new PullRequestOpened(project.id, taskId, opened.number, opened.url, openedAt),
    );
  }
}
