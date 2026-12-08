import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { Injectable } from "@nestjs/common";
import type { Project } from "../domain/project.js";
import { Git, type GitVariables, type Upstream } from "../ports/git.js";
import { CodeHosts } from "./code-hosts.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { ProjectRemotes } from "./project-remotes.js";
import { ProjectService } from "./project-service.js";
import { TargetBranchCheckouts, targetCheckedOutRefusal } from "./target-branch-checkouts.js";
import { TaskBases } from "./task-bases.js";
import { Worktrees } from "./worktrees.js";

/** How a Publish a branch Task lands its source branch. */
export type BranchPublicationAction = "merge" | "open-pull-request";

/** The choices of one Publish a branch Task, as the repository checks them (spec §5.5). */
export interface BranchPublicationRequest {
  readonly projectId: string;
  readonly sourceBranch: string;
  readonly targetBranch: string;
  readonly action: BranchPublicationAction;
  readonly commits: "squash" | "keep";
  /**
   * The held Task whose `office/<id>` branch is the source: its own worktree may have it checked
   * out, which then doesn't refuse the source as checked out elsewhere.
   */
  readonly heldTaskId: string | undefined;
}

/** How a branch exists in a Project's repository. */
export type PublishableBranchKind = "local" | "remote" | "both";

/** What the Publish a branch window offers for a Project, as its repository shows it. */
export interface BranchPublicationChoices {
  readonly baseBranch: string;
  readonly branches: readonly {
    readonly name: string;
    readonly kind: PublishableBranchKind;
    /** Why it can't be the source, where that is cheap to tell; undefined when it may be. */
    readonly refusal: string | undefined;
  }[];
  /** Why the remote couldn't be fetched, so the list may be out of date; undefined when it could. */
  readonly fetchProblem: string | undefined;
  /** Why no pull request can be opened (no remote, no Sign in with GitHub); undefined when one can. */
  readonly pullRequestRefusal: string | undefined;
  /** The chosen pair's refusals and figures; undefined while source or target is left out. */
  readonly pair:
    | {
        readonly sourceRefusal: string | undefined;
        readonly targetRefusal: string | undefined;
        /** From the subjects of the commits on `target..source`. */
        readonly suggestedCommitMessage: string;
        readonly commitCount: number;
        /** The target has commits the source lacks, so a merge takes them in first. */
        readonly targetMovedSinceFork: boolean;
      }
    | undefined;
}

/** How many commits' subjects the suggested commit message reads. */
const SUGGESTION_SUBJECTS = 20;

/** A branch's local and remote copies, as known here once fetched. */
interface BranchCopies {
  readonly local: string | undefined;
  readonly remote: string | undefined;
}

/** What one check reads of the repository once, after the fetch. */
interface RepositoryState {
  readonly project: Project;
  readonly upstream: Upstream | undefined;
  /** Every local branch a worktree has checked out, with its folder. */
  readonly checkedOut: ReadonlyMap<string, string>;
  readonly ownCheckout: string;
}

/**
 * The repository side of Publish a branch (spec §5.5, "A Publish a branch Task's source branch";
 * §2.3.4, "A Publish a branch Task's Publish"): which branches may be published into which, in the
 * spec's words, and what the window suggests for a pair. Every read fetches the base branch's
 * remote first; a fetch that fails reads what is known here. Never run inside a database hold.
 * Work's `ProjectBranchPublications` is bound to it.
 */
@Injectable()
export class BranchPublicationChecks {
  constructor(
    private readonly projects: ProjectService,
    private readonly git: Git,
    private readonly commands: ProjectCommandRunner,
    private readonly remotes: ProjectRemotes,
    private readonly codeHosts: CodeHosts,
    private readonly worktrees: Worktrees,
    private readonly taskBases: TaskBases,
    private readonly targetCheckouts: TargetBranchCheckouts,
  ) {}

  /** Every reason the request is refused in the repository; none when it can go. */
  async check(request: BranchPublicationRequest): Promise<readonly string[]> {
    const project = await this.projects.read(request.projectId);
    await this.fetch(project);
    const state = await this.stateOf(project);
    const { sourceBranch: source, targetBranch: target, action } = request;
    const [sourceRefusal, targetRefusal, pullRequestRefusal] = await Promise.all([
      this.sourceRefusal(state, source, target, request.heldTaskId),
      this.targetRefusal(state, target, action),
      action === "open-pull-request" ? this.pullRequestRefusal(state) : undefined,
    ]);
    return [pullRequestRefusal, sourceRefusal, targetRefusal].filter(
      (reason): reason is string => reason !== undefined,
    );
  }

  /** The window's choices: every branch, then the chosen pair's refusals and figures. */
  async listChoices(
    projectId: string,
    chosen: {
      readonly source: string | undefined;
      readonly target: string | undefined;
      readonly action: BranchPublicationAction;
    },
  ): Promise<BranchPublicationChoices> {
    const project = await this.projects.read(projectId);
    const fetchProblem = await this.fetch(project);
    const state = await this.stateOf(project);
    const [branches, pullRequestRefusal, pair] = await Promise.all([
      this.branchesOf(state, chosen.target ?? project.baseBranch),
      this.pullRequestRefusal(state),
      chosen.source !== undefined && chosen.target !== undefined
        ? this.pairOf(state, chosen.source, chosen.target, chosen.action)
        : undefined,
    ]);
    return { baseBranch: project.baseBranch, branches, fetchProblem, pullRequestRefusal, pair };
  }

  private async pairOf(
    state: RepositoryState,
    source: string,
    target: string,
    action: BranchPublicationAction,
  ): Promise<NonNullable<BranchPublicationChoices["pair"]>> {
    const [sourceRefusal, targetRefusal] = await Promise.all([
      this.sourceRefusal(state, source, target, this.heldTaskOf(source)),
      this.targetRefusal(state, target, action),
    ]);
    const { path } = state.project;
    const [sourceCommit, targetCommit] = await Promise.all([
      this.newestOf(state, source),
      this.newestOf(state, target),
    ]);
    if (sourceCommit === undefined || targetCommit === undefined) {
      return {
        sourceRefusal,
        targetRefusal,
        suggestedCommitMessage: "",
        commitCount: 0,
        targetMovedSinceFork: false,
      };
    }
    const [commits, targetHeld] = await Promise.all([
      this.git.commitsNotIn(path, sourceCommit, [targetCommit], SUGGESTION_SUBJECTS),
      this.git.contains(path, sourceCommit, targetCommit),
    ]);
    return {
      sourceRefusal,
      targetRefusal,
      suggestedCommitMessage: suggestedMessage(commits.subjects, commits.count),
      commitCount: commits.count,
      targetMovedSinceFork: !targetHeld,
    };
  }

  /** Why `source` can't be published into `target`, in the window's words; undefined when it can. */
  private async sourceRefusal(
    state: RepositoryState,
    source: string,
    target: string,
    heldTaskId: string | undefined,
  ): Promise<string | undefined> {
    if (source === target) return "The source and the target are the same branch.";
    const copies = await this.copiesOf(state, source);
    if (copies.local === undefined && copies.remote === undefined) {
      return `${source} isn't a branch of ${state.project.name} or of its remote.`;
    }
    const diverged = await this.divergence(state, source, copies);
    if (diverged !== undefined) return diverged;
    const checkedOut = await this.checkedOutElsewhere(state, source, heldTaskId);
    if (checkedOut !== undefined) return checkedOut;
    const [sourceCommit, targetCommit] = await Promise.all([
      this.newestOf(state, source),
      this.newestOf(state, target),
    ]);
    if (sourceCommit === undefined || targetCommit === undefined) return undefined;
    if (await this.git.addsNothing(state.project.path, targetCommit, sourceCommit)) {
      return `Nothing to publish: ${target} already has every commit of ${source}.`;
    }
    return undefined;
  }

  /** Why `target` can't take the source by `action`; undefined when it can. */
  private async targetRefusal(
    state: RepositoryState,
    target: string,
    action: BranchPublicationAction,
  ): Promise<string | undefined> {
    const copies = await this.copiesOf(state, target);
    if (action === "open-pull-request") {
      return copies.remote === undefined ? `${target} isn't on the remote.` : undefined;
    }
    if (copies.local === undefined && copies.remote === undefined) {
      return `${target} isn't a branch of ${state.project.name} or of its remote.`;
    }
    const checkedOutIn = state.checkedOut.get(target);
    if (checkedOutIn === undefined) return undefined;
    const variables = this.commands.variablesFor(state.project.environment);
    const checkout = await this.targetCheckouts.checkoutIn(state.project, checkedOutIn, variables);
    return targetCheckedOutRefusal(state.project, target, checkout, "try again");
  }

  /** Why no pull request can be opened from the Project; undefined when one can. */
  private async pullRequestRefusal(state: RepositoryState): Promise<string | undefined> {
    const { project, upstream } = state;
    if (upstream === undefined) {
      return `${project.baseBranch} of ${project.name} tracks no remote branch, so no pull request can be opened.`;
    }
    const remoteUrl = await this.git.fetchUrlOf(project.path, upstream.remote);
    return this.codeHosts.whyCannotOpen(remoteUrl);
  }

  /**
   * Every branch of the Project, its base branch first, then by name, each once with where its
   * copies are, and why it can't be the source where that is cheap to tell: the target itself, a
   * diverged copy, a checkout elsewhere.
   */
  private async branchesOf(
    state: RepositoryState,
    target: string,
  ): Promise<BranchPublicationChoices["branches"]> {
    const { project, upstream } = state;
    const tips = await this.git.branchTips(project.path, upstream?.remote);
    const copies = new Map<string, { local?: string; remote?: string }>();
    for (const tip of tips) {
      const prefix = upstream === undefined ? undefined : `${upstream.remote}/`;
      if (tip.kind === "remote") {
        if (prefix === undefined || !tip.name.startsWith(prefix)) continue;
        const name = tip.name.slice(prefix.length);
        if (name === "HEAD") continue;
        copies.set(name, { ...copies.get(name), remote: tip.commit });
      } else {
        copies.set(tip.name, { ...copies.get(tip.name), local: tip.commit });
      }
    }
    const names = [...copies.keys()].toSorted((one, other) =>
      one === project.baseBranch ? -1 : other === project.baseBranch ? 1 : one.localeCompare(other),
    );
    return Promise.all(
      names.map(async (name) => {
        const { local, remote } = copies.get(name) ?? {};
        const kind: PublishableBranchKind =
          local !== undefined && remote !== undefined
            ? "both"
            : local !== undefined
              ? "local"
              : "remote";
        return {
          name,
          kind,
          refusal: await this.cheapRefusal(state, name, target, { local, remote }),
        };
      }),
    );
  }

  private async cheapRefusal(
    state: RepositoryState,
    source: string,
    target: string,
    copies: BranchCopies,
  ): Promise<string | undefined> {
    if (source === target) return "The source and the target are the same branch.";
    return (
      (await this.divergence(state, source, copies)) ??
      (await this.checkedOutElsewhere(state, source, this.heldTaskOf(source)))
    );
  }

  /** Words for a branch whose local copy and the remote's each have commits the other lacks. */
  private async divergence(
    { project, upstream }: RepositoryState,
    branch: string,
    { local, remote }: BranchCopies,
  ): Promise<string | undefined> {
    if (local === undefined || remote === undefined || local === remote) return undefined;
    if (upstream === undefined) return undefined;
    if (await this.git.contains(project.path, remote, local)) return undefined;
    if (await this.git.contains(project.path, local, remote)) return undefined;
    return `${branch} has diverged from ${branch} on ${upstream.remote}: each has commits the other doesn't. Bring them together by hand, then try again.`;
  }

  /**
   * Words for a branch a worktree has checked out, naming where, unless it is the held Task's own
   * worktree holding its own branch. An ended Task holds no worktree (spec 5.5), so a Task's
   * worktree named here is an open Task's, whose end frees the branch.
   */
  private async checkedOutElsewhere(
    state: RepositoryState,
    branch: string,
    heldTaskId: string | undefined,
  ): Promise<string | undefined> {
    const checkedOutIn = state.checkedOut.get(branch);
    if (checkedOutIn === undefined) return undefined;
    const taskOfWorktree = await this.worktrees.taskOfWorktree(state.project, checkedOutIn);
    if (
      heldTaskId !== undefined &&
      this.taskBases.taskOfBranch(branch) === heldTaskId &&
      taskOfWorktree === heldTaskId
    ) {
      return undefined;
    }
    if (taskOfWorktree !== undefined) {
      return `It is checked out in a Task's worktree (${checkedOutIn}). Once that Task is Done or Dropped, try again.`;
    }
    return `It is checked out in ${this.whereOf(state, checkedOutIn)}.`;
  }

  /** The Task whose own branch `branch` is, as a held Task's worktree may still hold it. */
  private heldTaskOf(branch: string): string | undefined {
    return this.taskBases.taskOfBranch(branch);
  }

  private whereOf(state: RepositoryState, folder: string): string {
    return folder === state.ownCheckout
      ? `${state.project.name}'s own checkout (${folder})`
      : folder;
  }

  private async copiesOf(
    { project, upstream }: RepositoryState,
    branch: string,
  ): Promise<BranchCopies> {
    const [local, remote] = await Promise.all([
      this.git.findCommit(project.path, `refs/heads/${branch}`),
      upstream === undefined
        ? undefined
        : this.git.findCommit(project.path, `refs/remotes/${upstream.remote}/${branch}`),
    ]);
    return { local, remote };
  }

  /** The newer of a branch's two copies, the local one when they diverged; undefined for none. */
  private async newestOf(state: RepositoryState, branch: string): Promise<string | undefined> {
    const { local, remote } = await this.copiesOf(state, branch);
    if (remote === undefined) return local;
    if (local === undefined) return remote;
    return (await this.git.contains(state.project.path, remote, local)) ? remote : local;
  }

  private async stateOf(project: Project): Promise<RepositoryState> {
    const [upstream, checkedOut, ownCheckout] = await Promise.all([
      this.git.upstreamOf(project.path, project.baseBranch),
      this.git.checkedOutBranches(project.path),
      realpath(project.path).catch(() => resolve(project.path)),
    ]);
    const real = new Map<string, string>();
    for (const [branch, folder] of checkedOut) {
      real.set(branch, await realpath(folder).catch(() => resolve(folder)));
    }
    return { project, upstream, checkedOut: real, ownCheckout };
  }

  /** Fetches the base branch's remote, pruning none; why it failed, or undefined. */
  private async fetch(project: Project): Promise<string | undefined> {
    const upstream = await this.git.upstreamOf(project.path, project.baseBranch);
    if (upstream === undefined) return undefined;
    const variables: GitVariables = this.commands.variablesFor(project.environment);
    try {
      await this.git.fetchRemote(project.path, upstream.remote, variables);
      return undefined;
    } catch (error) {
      // Any Error, as a fetch that times out is a plain one, not a GitCommandFailed.
      if (!(error instanceof Error)) throw error;
      return this.remotes.reasonOf(project, error);
    }
  }
}

/**
 * A commit message from the subjects of the commits a source has that the target lacks, newest
 * first: the one commit's subject, or the oldest's as the title and each as a line below it.
 */
export function suggestedMessage(subjects: readonly string[], count: number): string {
  if (subjects.length === 0) return "";
  const oldestFirst = subjects.toReversed();
  if (count === 1) return oldestFirst[0] ?? "";
  const more = count - subjects.length;
  const lines = [
    ...oldestFirst.map((subject) => `- ${subject}`),
    ...(more > 0 ? [`- and ${more} more ${more === 1 ? "commit" : "commits"}`] : []),
  ];
  return `${oldestFirst[0] ?? ""}\n\n${lines.join("\n")}`;
}
