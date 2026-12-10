import { Injectable } from "@nestjs/common";
import { tasksByInitiative } from "../domain/initiative-changes.js";
import { initiativeProjectIds } from "../domain/initiative.js";
import {
  FilesSpaceLinkRepository,
  type FilesSpaceLinkOwner,
} from "../ports/files-space-link-repository.js";
import { ProjectWorktrees } from "../ports/project-worktrees.js";
import { SessionInitiatives } from "../ports/session-initiatives.js";
import { SessionTasks } from "../ports/session-tasks.js";
import { TaskRepository } from "../ports/task-repository.js";
import type { Task } from "../domain/task.js";

/** A Thread's work: its Task or its Initiative (spec §2.17, "The work's places"). */
export interface ThreadWork {
  readonly kind: "task" | "initiative";
  readonly id: string;
}

/** A file or folder a user linked to the work, in a Files space. */
export interface ThreadWorkLinkedEntry {
  readonly filesSpaceId: string;
  readonly entryId: string;
}

/**
 * What a Thread's work's places are made of: the Projects whose Project spaces count and the
 * entries users linked. Files' `WorkPlaces` port has this shape; the composition root binds it.
 */
export interface ThreadWorkPlacesOfWork {
  readonly work: ThreadWork;
  readonly projectIds: readonly string[];
  readonly linkedEntries: readonly ThreadWorkLinkedEntry[];
}

/**
 * The work of an engine session's Thread and its places, for Files (spec §2.17): a Task's Project,
 * or every Project its Initiative spans; an Initiative's Projects alike; and what users linked to
 * the Task or its Initiative, read at each call, never an Agent's link.
 */
@Injectable()
export class ThreadWorkPlaces {
  constructor(
    private readonly sessionTasks: SessionTasks,
    private readonly sessionInitiatives: SessionInitiatives,
    private readonly tasks: TaskRepository,
    private readonly links: FilesSpaceLinkRepository,
  ) {}

  /** The session's Thread's work and its places; undefined for a chat or a Thread on no work. */
  async ofSession(sessionId: string): Promise<ThreadWorkPlacesOfWork | undefined> {
    const taskId = await this.sessionTasks.taskInSession(sessionId);
    if (taskId !== undefined) return this.ofWork({ kind: "task", id: taskId });
    const initiativeId = await this.sessionInitiatives.initiativeInSession(sessionId);
    if (initiativeId !== undefined) return this.ofWork({ kind: "initiative", id: initiativeId });
    return undefined;
  }

  /** The places of a Task's or an Initiative's work; no Projects for an unknown one. */
  async ofWork(work: ThreadWork): Promise<ThreadWorkPlacesOfWork> {
    const task = work.kind === "task" ? await this.tasks.find(work.id) : undefined;
    const [projectIds, linkedEntries] = await Promise.all([
      this.projectIdsOf(work, task),
      this.linkedEntriesOf(work, task),
    ]);
    return { work: { kind: work.kind, id: work.id }, projectIds, linkedEntries };
  }

  private async projectIdsOf(work: ThreadWork, task: Task | undefined): Promise<readonly string[]> {
    if (work.kind === "initiative") return this.projectsOfInitiative(work.id);
    if (task === undefined) return [];
    if (task.initiativeId === undefined) return [task.projectId];
    const spanned = await this.projectsOfInitiative(task.initiativeId);
    return spanned.includes(task.projectId) ? spanned : [task.projectId, ...spanned];
  }

  /** What users linked to the Task and its Initiative, or to the Initiative; none for neither. */
  private async linkedEntriesOf(
    work: ThreadWork,
    task: Task | undefined,
  ): Promise<readonly ThreadWorkLinkedEntry[]> {
    const owners: FilesSpaceLinkOwner[] =
      work.kind === "initiative"
        ? [{ kind: "initiative", initiativeId: work.id }]
        : task === undefined
          ? []
          : [
              { kind: "task", taskId: task.id },
              ...(task.initiativeId === undefined
                ? []
                : [{ kind: "initiative", initiativeId: task.initiativeId } as const]),
            ];
    if (owners.length === 0) return [];
    const linked = await this.links.userLinksOf(owners);
    return linked.map(({ filesSpaceId, entryId }) => ({ filesSpaceId, entryId }));
  }

  private async projectsOfInitiative(initiativeId: string): Promise<readonly string[]> {
    const tasks = await this.tasks.inInitiatives([initiativeId]);
    return initiativeProjectIds(tasksByInitiative(tasks).get(initiativeId) ?? []);
  }
}

/** A Task's worktree on this machine, by its absolute path. */
export interface ThreadWorktree {
  readonly path: string;
}

/**
 * The Task's worktree an engine session's Thread works in, for Files' `WorkWorktrees` port (spec
 * §2.17, "Reaching a Files space from a worktree"). It never makes one.
 */
@Injectable()
export class ThreadWorktrees {
  constructor(
    private readonly sessionTasks: SessionTasks,
    private readonly tasks: TaskRepository,
    private readonly worktrees: ProjectWorktrees,
  ) {}

  /** The worktree of the session's Task when it is on disk; undefined otherwise. */
  async ofSession(sessionId: string): Promise<ThreadWorktree | undefined> {
    const taskId = await this.sessionTasks.taskInSession(sessionId);
    if (taskId === undefined) return undefined;
    const task = await this.tasks.find(taskId);
    if (task === undefined) return undefined;
    if (!(await this.worktrees.exists(task.projectId, taskId))) return undefined;
    const { path } = await this.worktrees.find(task.projectId, taskId);
    return { path };
  }
}
