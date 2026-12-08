import { Injectable } from "@nestjs/common";
import type { Author } from "../domain/author.js";
import type { Task, TaskState } from "../domain/task.js";
import { TaskNotFound } from "../domain/task-not-found.js";
import { TaskRefused } from "../domain/task-refused.js";
import {
  ProjectGitStateOperations,
  type GitStateOperationAuthor,
  type GitStateSnapshot,
  type TaskGitStateAnswer,
} from "../ports/project-git-state-operations.js";
import { QueueRepository } from "../ports/queue-repository.js";
import { TaskRepository } from "../ports/task-repository.js";
import { TaskStageRunsNow } from "../ports/task-stage-runs-now.js";
import { ThreadTurns } from "../ports/thread-turns.js";
import { TaskLocks } from "./task-locks.js";
import { TaskWorktreeReleases, WorktreeReleaseRefused } from "./task-worktree-releases.js";

/** release_worktree's input: the worktree's HEAD as read, and why. */
export interface ReleaseWorktreeAsk {
  readonly expectedHead: string;
  readonly why: string;
}

/** discard_task_changes's input: HEAD and every uncommitted path exactly as read, and why. */
export interface DiscardTaskChangesAsk {
  readonly expectedHead: string;
  readonly paths: readonly string[];
  readonly why: string;
}

/**
 * How a Task's git-state operation ended once it ran: done, with the worktree's state before and
 * after and the record's id; or failed, git (or the release) refusing the change itself, in its
 * words, its record ended `failed`. A refusal is thrown as TaskRefused instead, nothing changed.
 */
export type TaskGitStateChange =
  | {
      readonly outcome: "done";
      readonly operationId: string;
      readonly before: GitStateSnapshot;
      readonly after: GitStateSnapshot;
      /** A released Publish a branch Task's: why the held Task's worktree stays detached. */
      readonly heldWorktreeStays?: string;
    }
  | { readonly outcome: "failed"; readonly operationId: string; readonly detail: string };

/** Kept edits a Paused or Parked Task's moves end, and no git-state operation does. */
export const KEPT_ON_PURPOSE =
  "Stop, Restart from… or Start over discards them as part of the move.";

/** Why a Task in `state` keeps its worktree from a git-state operation; undefined when it doesn't. */
function stateRefusal(state: TaskState): string | undefined {
  switch (state) {
    case "backlog":
    case "ready":
    case "done":
    case "dropped":
      return undefined;
    case "shaping":
      return "The Task is in Shaping and has no worktree yet: there is nothing to change.";
    case "planning":
      return "The Task is in Planning, and its Planner reads the worktree: move it Back to Backlog first.";
    case "in-progress":
      return "The Task is In progress, and its Stages work in the worktree: Stop it first, or wait until it is Done.";
    case "waiting-on-you":
      return "The Task is Waiting on you, and its Stage's work is in the worktree: answer it, or Stop it first.";
    case "paused":
      return `The Task is Paused, and its worktree keeps its edits and session on purpose: ${KEPT_ON_PURPOSE}`;
    case "parked":
      return `The Task is Parked, and its worktree keeps its edits and session on purpose: ${KEPT_ON_PURPOSE}`;
  }
}

export const QUEUED_REFUSAL =
  "The Task is queued to start, and its Start would open the worktree. Take it out of the queue first.";
export const TURN_RUNNING_REFUSAL =
  "A turn is running in a Thread on the Task, which works in its worktree. Ask from a chat, or once its turn ends.";

/**
 * The author of a git-state operation `by` the user or a person, from a Thread or a Stage run
 * (`fromTaskId`: the Task whose Thread a person acted from). Refused for a user unknown to the
 * record, as an operation always names who made it.
 */
export function gitStateAuthorOf(
  by: Author,
  from: {
    readonly fromTaskId?: string;
    readonly threadId?: string;
    readonly stageRunId?: string;
  } = {},
): GitStateOperationAuthor {
  if (by.kind === "user") {
    if (by.user === null) throw new Error("A git-state operation names the user who made it.");
    return { madeBy: { kind: "user", userId: by.user.userId } };
  }
  return {
    madeBy: {
      kind: "person",
      roleKey: by.roleKey,
      ...(from.fromTaskId !== undefined && { taskId: from.fromTaskId }),
      ...(from.threadId !== undefined && { threadId: from.threadId }),
      ...(from.stageRunId !== undefined && { stageRunId: from.stageRunId }),
    },
    ...(by.askedBy && { askedBy: by.askedBy.userId }),
    ...(by.allowedBy && { allowedBy: by.allowedBy.userId }),
  };
}

/**
 * release_worktree and discard_task_changes (spec §5.5, "Git-state operations"; design
 * agents-and-git-state §3, §5 rule 2): Work judges the Task's own rules (its state, the queue, its
 * Stage runs and its Threads' turns), Projects judges git. Each change runs holding the Task's lock
 * (`TaskLocks`), which Start, Make a plan and Plan with take too, so a Start asked meanwhile waits
 * and is judged on the Task's state after. Its record is started before the change and ended after
 * it, `failed` when any part of it fails; Projects publishes the record's events.
 */
@Injectable()
export class TaskGitState {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly queue: QueueRepository,
    private readonly stageRuns: TaskStageRunsNow,
    private readonly turns: ThreadTurns,
    private readonly git: ProjectGitStateOperations,
    private readonly releases: TaskWorktreeReleases,
    private readonly locks: TaskLocks,
  ) {}

  /** Why release_worktree would be refused now, reading only (a tool's check); empty when it may. */
  async refusalsOfRelease(
    taskId: string,
    { expectedHead }: Pick<ReleaseWorktreeAsk, "expectedHead">,
  ): Promise<readonly string[]> {
    const task = await this.read(taskId);
    const refusals = await this.taskRefusals(task);
    if (refusals.length > 0) return refusals;
    return this.git.releaseWorktreeRefusals(task.projectId, taskId, { expectedHead });
  }

  /** Why discard_task_changes would be refused now, reading only; empty when it may. */
  async refusalsOfDiscard(
    taskId: string,
    { expectedHead, paths }: Pick<DiscardTaskChangesAsk, "expectedHead" | "paths">,
  ): Promise<readonly string[]> {
    const task = await this.read(taskId);
    const refusals = await this.taskRefusals(task);
    if (refusals.length > 0) return refusals;
    return this.git.discardTaskChangesRefusals(task.projectId, taskId, { expectedHead, paths });
  }

  /**
   * Releases the Task's worktree: its run environment stopped, its idle Thread sessions ended, the
   * folder removed with its ignored files, its branch kept (Pipelines' release step). Refused with
   * TaskRefused, nothing changed and no record written, as the Task's rules or git say.
   */
  async release(
    taskId: string,
    { expectedHead, why }: ReleaseWorktreeAsk,
    author: GitStateOperationAuthor,
  ): Promise<TaskGitStateChange> {
    return this.locks.run(taskId, async () => {
      const task = await this.judged(taskId, (projectId) =>
        this.git.releaseWorktreeRefusals(projectId, taskId, { expectedHead }),
      );
      const { id } = await this.git.startTaskRecord({
        projectId: task.projectId,
        taskId,
        operation: "release-worktree",
        expectedHead,
        why,
        author,
      });
      try {
        const released = await this.releases.registered.release(taskId, {
          recordId: id,
          expectedHead,
        });
        await this.git.endRecord(id, { outcome: "done", after: released.after });
        return { outcome: "done", ...released, operationId: id };
      } catch (error) {
        if (error instanceof WorktreeReleaseRefused) {
          await this.git.endRecord(id, { outcome: "failed", detail: error.message });
          throw new TaskRefused(error.reasons);
        }
        const detail = reasonOf(error);
        await this.git.endRecord(id, { outcome: "failed", detail });
        return { outcome: "failed", operationId: id, detail };
      }
    });
  }

  /**
   * Drops exactly the listed uncommitted changes from the Task's worktree, untracked files
   * included, ignored ones kept. Refused with TaskRefused as the Task's rules or git say.
   */
  async discard(
    taskId: string,
    { expectedHead, paths, why }: DiscardTaskChangesAsk,
    author: GitStateOperationAuthor,
  ): Promise<TaskGitStateChange> {
    return this.locks.run(taskId, async () => {
      const task = await this.judged(taskId, (projectId) =>
        this.git.discardTaskChangesRefusals(projectId, taskId, { expectedHead, paths }),
      );
      const { id } = await this.git.startTaskRecord({
        projectId: task.projectId,
        taskId,
        operation: "discard-task-changes",
        expectedHead,
        paths,
        why,
        author,
      });
      let answer: TaskGitStateAnswer;
      try {
        answer = await this.git.discardTaskChanges(task.projectId, taskId, {
          expectedHead,
          paths,
          recordId: id,
        });
      } catch (error) {
        const detail = reasonOf(error);
        await this.git.endRecord(id, { outcome: "failed", detail });
        throw error;
      }
      switch (answer.outcome) {
        case "refused":
          await this.git.endRecord(id, { outcome: "failed", detail: answer.reasons.join(" ") });
          throw new TaskRefused(answer.reasons);
        case "failed":
          await this.git.endRecord(id, { outcome: "failed", detail: answer.detail });
          return answer;
        case "done":
          await this.git.endRecord(id, { outcome: "done", after: answer.after });
          return answer;
      }
    });
  }

  /**
   * The Task, read and judged holding its lock: its own rules, then git's read-only refusals, each
   * refusal thrown as TaskRefused before any record is written.
   */
  private async judged(
    taskId: string,
    gitRefusals: (projectId: string) => Promise<readonly string[]>,
  ): Promise<Task> {
    const task = await this.read(taskId);
    const refusals = await this.taskRefusals(task);
    if (refusals.length > 0) throw new TaskRefused(refusals);
    const fromGit = await gitRefusals(task.projectId);
    if (fromGit.length > 0) throw new TaskRefused(fromGit);
    return task;
  }

  /**
   * Why the Task's own rules keep its worktree as it is: its state, then the queue, a Stage run
   * that hasn't ended and a turn running in a Thread on it, the asking Thread's own among them.
   */
  private async taskRefusals(task: Task): Promise<readonly string[]> {
    const byState = stateRefusal(task.state);
    if (byState !== undefined) return [byState];
    if ((await this.queue.list()).some(({ taskId }) => taskId === task.id)) return [QUEUED_REFUSAL];
    const unfinished = (await this.stageRuns.unfinishedOf([task.id])).get(task.id);
    if (unfinished !== undefined) {
      return [
        `Its Stage run ${unfinished.number} (${unfinished.stageName}) hasn't ended: wait until it ends, or Stop the Task.`,
      ];
    }
    if (await this.turns.isTurnRunningOnTask(task.id)) return [TURN_RUNNING_REFUSAL];
    return [];
  }

  private async read(taskId: string): Promise<Task> {
    const task = await this.tasks.find(taskId);
    if (!task) throw new TaskNotFound(taskId);
    return task;
  }
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
