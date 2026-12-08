import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { TaskStateChanged } from "../../work/index.js";
import { StartedTasks, type StartedTask } from "../ports/started-tasks.js";
import { TaskGit } from "../ports/task-git.js";
import { TaskRecords } from "../ports/task-records.js";
import { TaskThreadSessions } from "../ports/task-thread-sessions.js";
import { InitiativeBranchStages } from "./initiative-branch-stages.js";
import { ResolveStageGit } from "./resolve-stage-git.js";
import { StageRunsFiles } from "./stage-runs-files.js";

/**
 * A Task that ends, Done or Dropped, loses its worktree and keeps its branch (spec 5.5, "A worktree
 * per Task"), so no ended Task's worktree holds a branch another Task, such as a Publish a branch
 * Task, needs. A dropped Task's worktree is first given back from a merge left in progress, so its
 * branch stays as its last commit left it (`ResolveStageGit.abandonMerge`). A Publish a branch
 * Task's worktree goes as its source branch is released, which gives a held Task's worktree that
 * branch back (spec 2.1.3). A Publishing Task's goes holding its Initiative's branch, so no Stage
 * of it runs meanwhile. As The Office starts, the worktrees left of ended Tasks go the same way.
 */
@Injectable()
export class EndedTaskWorktrees implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(EndedTaskWorktrees.name);

  constructor(
    private readonly tasks: StartedTasks,
    private readonly records: TaskRecords,
    private readonly git: TaskGit,
    private readonly resolveGit: ResolveStageGit,
    private readonly branchStages: InitiativeBranchStages,
    private readonly events: EventBus,
    private readonly stageRunsFiles: StageRunsFiles,
    private readonly threadSessions: TaskThreadSessions,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(TaskStateChanged, async ({ taskId, to }) => {
      if (to !== "done" && to !== "dropped") return;
      // One after the other: the merge is aborted in the worktree before the worktree goes.
      if (to === "dropped") await this.resolveGit.abandonMerge(taskId);
      await this.release(taskId);
    });
  }

  /** Not awaited: the sweep runs in the background, as Stages start meanwhile. */
  onApplicationBootstrap(): void {
    this.sweep().catch((error: unknown) => {
      this.logger.warn(`The ended Tasks' worktrees weren't swept: ${reasonOf(error)}`);
    });
  }

  /** Removes every worktree an ended Task left, as an update or a crash may have kept them. */
  async sweep(): Promise<void> {
    const ended = await this.tasks.ended();
    for (const [projectId, tasks] of byProject(ended)) {
      await this.sweepProject(projectId, tasks);
    }
  }

  private async sweepProject(projectId: string, ended: readonly StartedTask[]): Promise<void> {
    const left = new Set(
      await this.git.tasksWithWorktrees(projectId).catch((error: unknown) => {
        this.logger.warn(`Project ${projectId}'s worktrees weren't listed: ${reasonOf(error)}`);
        return [];
      }),
    );
    for (const task of ended.filter(({ id }) => left.has(id))) {
      if (task.state === "dropped") await this.resolveGit.abandonMerge(task.id);
      await this.release(task.id);
    }
  }

  /** A worktree that stays is only logged: the next sweep tries again. */
  private async release(taskId: string): Promise<void> {
    try {
      const { madeFor } = await this.tasks.read(taskId);
      const task = await this.records.read(taskId);
      if (madeFor === "publish-branch") {
        const stays = await this.git.releaseSourceBranch(task.project.id, taskId);
        if (stays !== undefined)
          this.logger.warn(`Held worktree of ${taskId}'s source stays detached: ${stays}`);
      } else if (await this.git.exists(task.project.id, taskId)) {
        await this.threadSessions.endWaiting(taskId);
        const remove = () => this.git.removeWorktree(task.project.id, taskId);
        await (madeFor === "publishing" ? this.branchStages.holding(task, remove) : remove());
      }
      await this.stageRunsFiles.remove(taskId);
    } catch (error) {
      this.logger.warn(`Ended Task ${taskId}'s worktree stays: ${reasonOf(error)}`);
    }
  }
}

function byProject(tasks: readonly StartedTask[]): ReadonlyMap<string, readonly StartedTask[]> {
  const grouped = new Map<string, StartedTask[]>();
  for (const task of tasks)
    grouped.set(task.projectId, [...(grouped.get(task.projectId) ?? []), task]);
  return grouped;
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
