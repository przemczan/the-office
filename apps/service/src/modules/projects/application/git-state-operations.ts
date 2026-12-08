import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { GitStateOperationRecorded } from "../domain/git-state-operation-events.js";
import {
  DISCARD_PATHS_LIMIT,
  gitStateRefusals,
  INITIATIVE_BRANCH_PREFIX,
  namedRecordOf,
  TASK_BRANCH_PREFIX,
  userIdsOf,
  type GitStateOperationAuthor,
  type NamedGitStateOperationRecord,
  type GitStateOperationEnd,
  type GitStateOperationKind,
  type GitStateOperationRecord,
  type GitStateSnapshot,
  type TaskGitStateOperationKind,
} from "../domain/git-state-operation.js";
import type { Project } from "../domain/project.js";
import { existingBranchUnusable, ExistingBranchUnusable } from "../domain/task-base.js";
import { Git, GitCommandFailed, type GitVariables, type Head } from "../ports/git.js";
import { GitStateOperationRepository } from "../ports/git-state-operation-repository.js";
import { UserNames } from "../ports/user-names.js";
import { ProjectCommandRunner } from "./project-command-runner.js";
import { ProjectService } from "./project-service.js";
import {
  targetCheckedOutRefusal,
  TargetBranchCheckouts,
  type TargetBranchCheckout,
} from "./target-branch-checkouts.js";
import { TaskBases } from "./task-bases.js";
import { TaskRunEnvironments } from "./task-run-environments.js";
import { Worktrees } from "./worktrees.js";

/** Why an operation is made, and by whom: what its record keeps. */
export interface GitStateOperationRequest {
  readonly why: string;
  readonly author: GitStateOperationAuthor;
}

/** The state a release was read at. */
export interface ReleaseWorktreeInput {
  readonly expectedHead: string;
}

/** The state a discard was read at: HEAD and every uncommitted path, exactly. */
export interface DiscardChangesInput {
  readonly expectedHead: string;
  readonly paths: readonly string[];
}

/** The state a detach was read at. */
export interface DetachOfficeCloneInput {
  readonly expectedHead: string;
}

/** The branch to fast-forward, from its local commit to its remote's, both as read. */
export interface FastForwardBranchInput {
  readonly branch: string;
  readonly from: string;
  readonly to: string;
}

/** The row Work starts for a Task's operation, before it calls it. */
export interface TaskGitStateOperationRecordStart extends GitStateOperationRequest {
  readonly projectId: string;
  readonly taskId: string;
  readonly operation: TaskGitStateOperationKind;
  readonly expectedHead: string;
  /** A discard's paths, as the call lists them. */
  readonly paths?: readonly string[];
}

/**
 * How an operation ended: done, with the state before and after; refused, with nothing changed and
 * every reason in words that say what to do; or failed, git refusing the change itself, in git's
 * words. A refused or failed Task's operation has its row ended `failed` with those words.
 */
export type GitStateOperationAnswer =
  | {
      readonly outcome: "done";
      readonly operationId: string;
      readonly before: GitStateSnapshot;
      readonly after: GitStateSnapshot;
      /** A released Publish a branch Task's: why the held Task's worktree stays detached. */
      readonly heldWorktreeStays?: string;
    }
  | { readonly outcome: "refused"; readonly reasons: readonly string[] }
  | { readonly outcome: "failed"; readonly operationId: string; readonly detail: string };

/** A judgement: the reason the operation may not go, or the state it found. */
type Judged<State> = { readonly refused: string } | ({ readonly refused?: undefined } & State);

interface WorktreeFound {
  readonly folder: string;
  readonly head: Head;
}

interface DiscardFound extends WorktreeFound {
  readonly paths: readonly string[];
}

interface FastForwardFound {
  readonly checkout: TargetBranchCheckout;
}

/** What a change did: the state after it, and any words the answer carries. */
interface Changed {
  readonly after: GitStateSnapshot;
  readonly heldWorktreeStays?: string;
}

/** The rows a locked operation started or ended, whose events go out once the lock is released. */
type Touched = Map<string, GitStateOperationRecord>;

/**
 * The git-state operations (spec §5.5, "Git-state operations"; design agents-and-git-state §2–§7):
 * releasing a Task's worktree, discarding uncommitted changes in it or in The Office's own clone,
 * detaching that clone, and fast-forwarding a branch to its remote's copy. Projects judges git
 * (folders, cleanliness, fast-forward only, the state read); Work judges a Task's own rules and
 * starts its rows.
 *
 * Each `…Refusals` reads only, for a tool's check. Each change runs inside the repository's lock:
 * judged afresh against what the caller read, recorded `started`, changed, then ended, its event
 * published once the lock is released. No operation pushes, deletes a branch, resets or force-moves
 * a ref.
 */
@Injectable()
export class GitStateOperations {
  constructor(
    private readonly projects: ProjectService,
    private readonly git: Git,
    private readonly worktrees: Worktrees,
    private readonly commands: ProjectCommandRunner,
    private readonly taskBases: TaskBases,
    private readonly checkouts: TargetBranchCheckouts,
    private readonly runEnvironments: TaskRunEnvironments,
    private readonly records: GitStateOperationRepository,
    private readonly events: EventBus,
    private readonly userNames: UserNames,
  ) {}

  // Reading, for the tools' checks.

  async releaseWorktreeRefusals(
    projectId: string,
    taskId: string,
    input: ReleaseWorktreeInput,
  ): Promise<readonly string[]> {
    const project = await this.projects.read(projectId);
    return reasonsOf(await this.judgeRelease(project, taskId, input));
  }

  async discardTaskChangesRefusals(
    projectId: string,
    taskId: string,
    input: DiscardChangesInput,
  ): Promise<readonly string[]> {
    const project = await this.projects.read(projectId);
    return reasonsOf(await this.judgeTaskDiscard(project, taskId, input));
  }

  async discardCloneChangesRefusals(
    projectId: string,
    input: DiscardChangesInput,
  ): Promise<readonly string[]> {
    const project = await this.projects.read(projectId);
    return reasonsOf(await this.judgeCloneDiscard(project, input));
  }

  async detachOfficeCloneRefusals(
    projectId: string,
    input: DetachOfficeCloneInput,
  ): Promise<readonly string[]> {
    const project = await this.projects.read(projectId);
    return reasonsOf(await this.judgeDetach(project, input));
  }

  /** Judged on the remote-tracking ref known here, without fetching; the operation fetches. */
  async fastForwardBranchRefusals(
    projectId: string,
    input: FastForwardBranchInput,
  ): Promise<readonly string[]> {
    const project = await this.projects.read(projectId);
    return reasonsOf(await this.judgeFastForward(project, input, { fetch: false }));
  }

  // A Task's operations: Work starts the row, these end it.

  /**
   * Writes a Task's operation's row `started`, with its folder, its branch and the state the call
   * read, and announces it: Work calls it once it judged the Task's own rules, before the operation.
   */
  async startTaskRecord(start: TaskGitStateOperationRecordStart): Promise<GitStateOperationRecord> {
    const project = await this.projects.read(start.projectId);
    const branch = await this.worktrees.branchOf(project, start.taskId);
    const record = await this.records.start({
      id: randomUUID(),
      projectId: project.id,
      taskId: start.taskId,
      operation: start.operation,
      folder: this.worktrees.pathOf(project, start.taskId),
      branch,
      why: start.why,
      author: start.author,
      before: {
        head: start.expectedHead,
        branch,
        ...(start.paths !== undefined && { paths: start.paths }),
      },
      startedAt: new Date(),
    });
    await this.announce(record);
    return record;
  }

  /**
   * Ends a row still `started` and announces it, as Work does with a refusal of its own; a row that
   * already ended stays as it is.
   */
  async endRecord(id: string, end: GitStateOperationEnd): Promise<void> {
    const ended = await this.records.end(id, end, new Date());
    if (ended !== undefined) await this.announce(ended);
  }

  /**
   * Stops the Task's run environment, as its containers mount the folder, then removes the Task's
   * worktree with its ignored files; the branch and its commits stay. A Publish a branch Task's
   * goes as its source branch is released, which gives a held Task's worktree that branch back.
   * Ends the row `recordId` (`startTaskRecord`) as it ends.
   */
  async releaseWorktree(
    projectId: string,
    taskId: string,
    input: ReleaseWorktreeInput & { readonly recordId: string },
  ): Promise<GitStateOperationAnswer> {
    const project = await this.projects.read(projectId);
    return this.underLock(project, async (touched) => {
      const judged = await this.judgeRelease(project, taskId, input);
      if (judged.refused !== undefined) return this.refuse(touched, input.recordId, judged.refused);
      const snapshot = snapshotOf(judged.head);
      return this.change(touched, input.recordId, snapshot, async () => {
        await this.runEnvironments.stop(taskId);
        const taskBase = await this.taskBases.of(project, taskId);
        if (taskBase.kind === "publish-branch") {
          const stays = await this.worktrees.releaseSourceBranch(project, taskId);
          return { after: snapshot, ...(stays !== undefined && { heldWorktreeStays: stays }) };
        }
        await this.worktrees.remove(project, taskId);
        // The folder is gone; its branch stays at the commit it had.
        return { after: snapshot };
      });
    });
  }

  /**
   * Drops exactly the uncommitted changes the call lists, untracked files included, from the Task's
   * worktree; ignored files stay. Ends the row `recordId` as it ends.
   */
  async discardTaskChanges(
    projectId: string,
    taskId: string,
    input: DiscardChangesInput & { readonly recordId: string },
  ): Promise<GitStateOperationAnswer> {
    const project = await this.projects.read(projectId);
    return this.underLock(project, async (touched) => {
      const judged = await this.judgeTaskDiscard(project, taskId, input);
      if (judged.refused !== undefined) return this.refuse(touched, input.recordId, judged.refused);
      const before = { ...snapshotOf(judged.head), paths: judged.paths };
      return this.change(touched, input.recordId, before, async () => {
        const dropped = await this.worktrees.discard(project, taskId);
        return { after: { ...snapshotOf(judged.head), paths: dropped.toSorted() } };
      });
    });
  }

  // A Project's operations: each starts and ends its own row.

  /** The same as `discardTaskChanges`, in The Office's own clone of the Project. */
  async discardCloneChanges(
    projectId: string,
    input: DiscardChangesInput,
    request: GitStateOperationRequest,
  ): Promise<GitStateOperationAnswer> {
    const project = await this.projects.read(projectId);
    const variables = this.variablesOf(project);
    return this.underLock(project, async (touched) => {
      const judged = await this.judgeCloneDiscard(project, input);
      if (judged.refused !== undefined) return refused(judged.refused);
      const before = { ...snapshotOf(judged.head), paths: judged.paths };
      const id = await this.startRecord(touched, project, "discard-clone-changes", request, {
        folder: judged.folder,
        branch: judged.head.branch ?? null,
        before,
      });
      return this.change(touched, id, before, async () => {
        const dropped = await this.git.discard(judged.folder, variables);
        return { after: { ...snapshotOf(judged.head), paths: dropped.toSorted() } };
      });
    });
  }

  /** Detaches The Office's own clone at its commit, freeing its branch; its files stay. */
  async detachOfficeClone(
    projectId: string,
    input: DetachOfficeCloneInput,
    request: GitStateOperationRequest,
  ): Promise<GitStateOperationAnswer> {
    const project = await this.projects.read(projectId);
    const variables = this.variablesOf(project);
    return this.underLock(project, async (touched) => {
      const judged = await this.judgeDetach(project, input);
      if (judged.refused !== undefined) return refused(judged.refused);
      const before = snapshotOf(judged.head);
      const id = await this.startRecord(touched, project, "detach-office-clone", request, {
        folder: judged.folder,
        branch: judged.head.branch ?? null,
        before,
      });
      return this.change(touched, id, before, async () => {
        await this.git.detachHead(judged.folder, variables);
        return { after: { head: judged.head.commit, branch: null } };
      });
    });
  }

  /**
   * Fetches the branch and moves it from `from` to `to`, only forward: the ref alone where nothing
   * has it checked out, or The Office's own clean clone with its files where that has it.
   */
  async fastForwardBranch(
    projectId: string,
    input: FastForwardBranchInput,
    request: GitStateOperationRequest,
  ): Promise<GitStateOperationAnswer> {
    const project = await this.projects.read(projectId);
    const variables = this.variablesOf(project);
    const { branch, from, to } = input;
    return this.underLock(project, async (touched) => {
      const judged = await this.judgeFastForward(project, input, { fetch: true });
      if (judged.refused !== undefined) return refused(judged.refused);
      const { checkout } = judged;
      const before = { head: from, branch };
      const id = await this.startRecord(touched, project, "fast-forward-branch", request, {
        folder: checkout.kind === "office-clone" ? checkout.folder : null,
        branch,
        before,
      });
      return this.change(touched, id, before, async () => {
        if (checkout.kind === "office-clone")
          await this.git.fastForward(checkout.folder, to, variables);
        else await this.git.moveRef(project.path, `refs/heads/${branch}`, to, from);
        return { after: { head: to, branch } };
      });
    });
  }

  // The record.

  /**
   * As The Office starts, before anything resumes: every row still `started` is a change The
   * Office stopped during, so it becomes `interrupted`, and is announced.
   */
  async markInterrupted(): Promise<void> {
    for (const record of await this.records.markStartedInterrupted(new Date())) {
      await this.announce(record);
    }
  }

  /** The operation recorded as `id`; undefined when there is none. */
  find(id: string): Promise<GitStateOperationRecord | undefined> {
    return this.records.find(id);
  }

  // Reading, for the approval cards.

  /** The Project's own checkout: its folder and the branch it has checked out, null when detached. */
  async ownCheckoutOf(
    projectId: string,
  ): Promise<{ readonly folder: string; readonly branch: string | null }> {
    const project = await this.projects.read(projectId);
    try {
      return { folder: project.path, branch: (await this.git.head(project.path)).branch ?? null };
    } catch (error) {
      if (error instanceof GitCommandFailed) return { folder: project.path, branch: null };
      throw error;
    }
  }

  /**
   * The commits `to` has that `from` lacks, as known here without fetching: how many, and the
   * newest `limit` subjects; undefined when git doesn't know either commit.
   */
  async commitsBetween(
    projectId: string,
    { from, to }: { readonly from: string; readonly to: string },
    limit: number,
  ): Promise<{ readonly count: number; readonly subjects: readonly string[] } | undefined> {
    const project = await this.projects.read(projectId);
    try {
      return await this.git.commitsNotIn(project.path, to, [from], limit);
    } catch (error) {
      if (error instanceof GitCommandFailed) return undefined;
      throw error;
    }
  }

  /**
   * The Project's newest operations, newest first, at most `limit`, with their users named. Throws
   * ProjectNotFound when there is no such Project.
   */
  async newestOf(
    projectId: string,
    limit: number,
  ): Promise<readonly NamedGitStateOperationRecord[]> {
    const project = await this.projects.read(projectId);
    return this.named(await this.records.newest(project.id, limit));
  }

  /** The Task's operations, oldest first, with their users named, as its History merges them. */
  async ofTask(taskId: string): Promise<readonly NamedGitStateOperationRecord[]> {
    return this.named(await this.records.ofTask(taskId));
  }

  // Judging: the same for a check and inside the lock.

  /** The Task's worktree at the HEAD read. */
  private async judgeWorktree(
    project: Project,
    taskId: string,
    expectedHead: string,
  ): Promise<Judged<WorktreeFound>> {
    if (!(await this.worktrees.exists(project, taskId))) {
      return { refused: gitStateRefusals.noWorktree(taskId) };
    }
    const folder = this.worktrees.pathOf(project, taskId);
    const head = await this.git.head(folder);
    if (head.commit !== expectedHead) {
      return { refused: gitStateRefusals.changedSinceRead(`The HEAD of ${folder}`) };
    }
    return { folder, head };
  }

  private async judgeRelease(
    project: Project,
    taskId: string,
    { expectedHead }: ReleaseWorktreeInput,
  ): Promise<Judged<WorktreeFound>> {
    const judged = await this.judgeWorktree(project, taskId, expectedHead);
    if (judged.refused !== undefined) return judged;
    if (await this.git.hasUncommittedChanges(judged.folder, this.variablesOf(project))) {
      return { refused: gitStateRefusals.uncommitted(judged.folder, "discard_task_changes") };
    }
    return judged;
  }

  private async judgeTaskDiscard(
    project: Project,
    taskId: string,
    input: DiscardChangesInput,
  ): Promise<Judged<DiscardFound>> {
    const judged = await this.judgeWorktree(project, taskId, input.expectedHead);
    if (judged.refused !== undefined) return judged;
    return this.judgePaths(project, judged, input.paths);
  }

  private async judgeCloneDiscard(
    project: Project,
    input: DiscardChangesInput,
  ): Promise<Judged<DiscardFound>> {
    const clone = await this.officeCloneOf(project, "discard the changes there yourself.");
    if (clone.refused !== undefined) return clone;
    const head = await this.git.head(clone.folder);
    if (head.commit !== input.expectedHead) {
      return { refused: gitStateRefusals.changedSinceRead(`The HEAD of ${clone.folder}`) };
    }
    return this.judgePaths(project, { folder: clone.folder, head }, input.paths);
  }

  /** Exactly the paths uncommitted now, and no more than an approval can list. */
  private async judgePaths(
    project: Project,
    found: WorktreeFound,
    paths: readonly string[],
  ): Promise<Judged<DiscardFound>> {
    const now = await this.git.uncommittedPathsUnder(found.folder, ".", this.variablesOf(project));
    const count = Math.max(now.length, new Set(paths).size);
    if (count > DISCARD_PATHS_LIMIT) return { refused: gitStateRefusals.tooManyPaths(count) };
    if (now.length === 0) return { refused: gitStateRefusals.nothingToDiscard(found.folder) };
    const listed = new Set(paths);
    if (listed.size !== now.length || !now.every((path) => listed.has(path))) {
      return {
        refused: gitStateRefusals.changedSinceRead(`The uncommitted paths of ${found.folder}`),
      };
    }
    return { ...found, paths: now.toSorted() };
  }

  private async judgeDetach(
    project: Project,
    { expectedHead }: DetachOfficeCloneInput,
  ): Promise<Judged<WorktreeFound>> {
    const clone = await this.officeCloneOf(project, "check out another branch there yourself.");
    if (clone.refused !== undefined) return clone;
    const head = await this.git.head(clone.folder);
    if (head.branch === undefined) {
      return { refused: gitStateRefusals.alreadyDetached(clone.folder, head.commit) };
    }
    if (head.commit !== expectedHead) {
      return { refused: gitStateRefusals.changedSinceRead(`The HEAD of ${clone.folder}`) };
    }
    if (!clone.clean) {
      return { refused: gitStateRefusals.uncommitted(clone.folder, "discard_clone_changes") };
    }
    return { folder: clone.folder, head };
  }

  /** The Project's own checkout when it is The Office's clone; refused when it is the user's. */
  private async officeCloneOf(
    project: Project,
    whatToDo: string,
  ): Promise<Judged<{ readonly folder: string; readonly clean: boolean }>> {
    const checkout = await this.checkouts.checkoutIn(
      project,
      project.path,
      this.variablesOf(project),
    );
    if (checkout.kind !== "office-clone") {
      const folder = "folder" in checkout ? checkout.folder : project.path;
      return { refused: gitStateRefusals.outsideOfficeFolders(folder, whatToDo) };
    }
    return { folder: checkout.folder, clean: checkout.clean };
  }

  /**
   * The design's order: The Office's own branches; no local branch; no remote copy; the local
   * branch moved; checked out where a move would leave files behind; diverged; ahead or level;
   * the remote's copy moved. With `fetch`, inside the lock, the branch is fetched first
   * (`TaskBases.freshExistingBranch`); without, the remote-tracking ref known here is judged.
   */
  private async judgeFastForward(
    project: Project,
    { branch, from, to }: FastForwardBranchInput,
    { fetch }: { readonly fetch: boolean },
  ): Promise<Judged<FastForwardFound>> {
    const path = project.path;
    const variables = this.variablesOf(project);
    if (branch.startsWith(TASK_BRANCH_PREFIX)) {
      return { refused: gitStateRefusals.taskBranch(branch) };
    }
    if (branch.startsWith(INITIATIVE_BRANCH_PREFIX)) {
      return { refused: gitStateRefusals.initiativeBranch(branch) };
    }
    // Before freshExistingBranch, which would make a branch only on the remote here.
    const local = await this.git.findCommit(path, `refs/heads/${branch}`);
    if (local === undefined) {
      return { refused: gitStateRefusals.noLocalBranch(branch, project.name) };
    }
    const upstream = await this.git.upstreamOf(path, project.baseBranch);
    if (upstream === undefined) {
      return { refused: gitStateRefusals.noRemote(project.name, project.baseBranch) };
    }
    const { remote } = upstream;
    const trackingRef = `refs/remotes/${remote}/${branch}`;
    const onRemote = fetch
      ? await this.git.remoteHasBranch(path, { remote, branch }, variables)
      : (await this.git.findCommit(path, trackingRef)) !== undefined;
    if (!onRemote) return { refused: gitStateRefusals.noRemoteCopy(branch, remote) };
    if (local !== from) return { refused: gitStateRefusals.changedSinceRead(branch) };
    const checkout = await this.checkouts.of(project, branch, variables);
    const checkedOut = targetCheckedOutRefusal(project, branch, checkout, "try again");
    if (checkedOut !== undefined) return { refused: checkedOut };
    if (fetch) {
      try {
        await this.taskBases.freshExistingBranch(project, branch, variables, "fast-forward");
      } catch (error) {
        if (error instanceof ExistingBranchUnusable) return { refused: error.message };
        throw error;
      }
    }
    const fetched = await this.git.findCommit(path, trackingRef);
    if (fetched === undefined) return { refused: gitStateRefusals.noRemoteCopy(branch, remote) };
    if (fetched === local) {
      return { refused: gitStateRefusals.nothingToMove(branch, remote, local) };
    }
    if (!(await this.git.contains(path, fetched, local))) {
      if (await this.git.contains(path, local, fetched)) {
        return { refused: gitStateRefusals.localAhead(branch, remote) };
      }
      return {
        refused: existingBranchUnusable["fast-forward"].diverged(branch, remote, project.name)
          .message,
      };
    }
    if (fetched !== to) {
      return { refused: gitStateRefusals.changedSinceRead(`${remote}/${branch}`) };
    }
    return { checkout };
  }

  // Changing, under the lock, and recording.

  /** Runs `work` holding the repository's lock; then announces every row it started or ended. */
  private async underLock(
    project: Project,
    work: (touched: Touched) => Promise<GitStateOperationAnswer>,
  ): Promise<GitStateOperationAnswer> {
    const touched: Touched = new Map();
    try {
      return await this.git.exclusively(project.path, () => work(touched));
    } finally {
      for (const record of touched.values()) await this.announce(record);
    }
  }

  private async startRecord(
    touched: Touched,
    project: Project,
    operation: GitStateOperationKind,
    request: GitStateOperationRequest,
    acted: {
      readonly folder: string | null;
      readonly branch: string | null;
      readonly before: GitStateSnapshot;
    },
  ): Promise<string> {
    const record = await this.records.start({
      id: randomUUID(),
      projectId: project.id,
      taskId: null,
      operation,
      why: request.why,
      author: request.author,
      startedAt: new Date(),
      ...acted,
    });
    touched.set(record.id, record);
    return record.id;
  }

  private async endTouched(touched: Touched, id: string, end: GitStateOperationEnd): Promise<void> {
    const ended = await this.records.end(id, end, new Date());
    if (ended !== undefined) touched.set(ended.id, ended);
  }

  /** Refused inside the lock: nothing changes, and the row ends `failed` with the words. */
  private async refuse(
    touched: Touched,
    id: string,
    reason: string,
  ): Promise<GitStateOperationAnswer> {
    await this.endTouched(touched, id, { outcome: "failed", detail: reason });
    return refused(reason);
  }

  /** Makes the change, then ends its row: `done` with the state after, or `failed` with why. */
  private async change(
    touched: Touched,
    id: string,
    before: GitStateSnapshot,
    make: () => Promise<Changed>,
  ): Promise<GitStateOperationAnswer> {
    let changed: Changed;
    try {
      changed = await make();
    } catch (error) {
      const detail = error instanceof GitCommandFailed ? error.detail : reasonOf(error);
      await this.endTouched(touched, id, { outcome: "failed", detail });
      if (error instanceof GitCommandFailed) return { outcome: "failed", operationId: id, detail };
      throw error;
    }
    await this.endTouched(touched, id, { outcome: "done", after: changed.after });
    return {
      outcome: "done",
      operationId: id,
      before,
      after: changed.after,
      ...(changed.heldWorktreeStays !== undefined && {
        heldWorktreeStays: changed.heldWorktreeStays,
      }),
    };
  }

  /** The records with their users' names, read once for them all. */
  private async named(
    records: readonly GitStateOperationRecord[],
  ): Promise<readonly NamedGitStateOperationRecord[]> {
    if (records.length === 0) return [];
    const names = await this.userNames.namesOf([...new Set(records.flatMap(userIdsOf))]);
    return records.map((record) => namedRecordOf(record, names));
  }

  private async announce(record: GitStateOperationRecord): Promise<void> {
    await this.events.publish(
      new GitStateOperationRecorded(record.projectId, record.id, record.taskId),
    );
  }

  private variablesOf(project: Project): GitVariables {
    return this.commands.variablesFor(project.environment);
  }
}

function reasonsOf(judged: Judged<object>): readonly string[] {
  return judged.refused === undefined ? [] : [judged.refused];
}

function refused(reason: string): GitStateOperationAnswer {
  return { outcome: "refused", reasons: [reason] };
}

function snapshotOf(head: Head): GitStateSnapshot {
  return { head: head.commit, branch: head.branch ?? null };
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
