import { Injectable } from "@nestjs/common";
import {
  ProjectNotFound,
  type BranchState,
  type ProjectGitStateRead,
  type RepositoryWorktree,
  type TaskGitStateRead,
  type WorktreeLine,
} from "../../projects/index.js";
import { initiativeProjectIds, pipelineIn, type InitiativeState } from "../domain/initiative.js";
import { tasksByInitiative } from "../domain/initiative-changes.js";
import { initiativeBranchOf } from "../domain/short-name.js";
import type { TaskState, TaskSummary } from "../domain/task.js";
import { KnownProjects } from "../ports/known-projects.js";
import { ProjectGitStates } from "../ports/project-git-states.js";
import { TaskRepository } from "../ports/task-repository.js";
import { TaskStageRunsNow, type UnfinishedStageRun } from "../ports/task-stage-runs-now.js";
import { InitiativeService } from "./initiative-service.js";
import { TaskService } from "./task-service.js";

/** A Task's Stage run that hasn't ended, and whether it runs now. */
export interface StageRunNow {
  readonly number: number;
  readonly stageName: string;
  /** Whether the Task is In progress, rather than waiting on someone with the run open. */
  readonly running: boolean;
}

/** A Task as a git state names it. */
export interface GitStateTask {
  readonly id: string;
  readonly title: string;
  readonly state: TaskState;
  /** Null while no Stage run is open. */
  readonly stageRun: StageRunNow | null;
}

export interface GitStateProject {
  readonly id: string;
  readonly name: string;
}

export interface TaskGitState extends TaskGitStateRead {
  readonly task: GitStateTask;
  readonly project: GitStateProject;
}

export interface InitiativeTaskGitState extends GitStateTask {
  /** Null when the Task has no worktree. */
  readonly worktree: WorktreeLine | null;
}

export interface InitiativeProjectGitState {
  readonly project: GitStateProject;
  readonly lockHeld: boolean;
  readonly fetchProblem: string | null;
  /** The Initiative's branch in the Project; null while the Initiative has no Pipeline there. */
  readonly branch: BranchState | null;
  readonly tasks: readonly InitiativeTaskGitState[];
}

export interface InitiativeGitState {
  readonly initiative: {
    readonly id: string;
    readonly title: string;
    readonly state: InitiativeState;
  };
  /** One per Project the Initiative spans. */
  readonly projects: readonly InitiativeProjectGitState[];
}

export interface ProjectWorktreeGitState extends RepositoryWorktree {
  /** The Task whose worktree it is; null for every other kind, or a Task The Office doesn't know. */
  readonly task: GitStateTask | null;
}

export interface ProjectGitState extends Omit<ProjectGitStateRead, "worktrees"> {
  readonly project: GitStateProject;
  readonly worktrees: readonly ProjectWorktreeGitState[];
}

/**
 * A Task's, an Initiative's or a Project's git state (spec §5.5, "Git state by Office tools"):
 * Projects reads git, and Work names the Tasks in it with their state and open Stage run. Reads
 * change nothing but what `fetch` updates.
 */
@Injectable()
export class GitStateReading {
  constructor(
    private readonly tasks: TaskService,
    private readonly taskRepository: TaskRepository,
    private readonly initiatives: InitiativeService,
    private readonly projects: KnownProjects,
    private readonly gitStates: ProjectGitStates,
    private readonly stageRuns: TaskStageRunsNow,
  ) {}

  /** Throws TaskNotFound when there is no such Task. */
  async ofTask(taskId: string, { fetch }: { readonly fetch: boolean }): Promise<TaskGitState> {
    const task = await this.tasks.read(taskId);
    const [project, read, unfinished] = await Promise.all([
      this.projectOf(task.projectId),
      this.gitStates.ofTask(task.projectId, task.id, { fetch }),
      this.stageRuns.unfinishedOf([task.id]),
    ]);
    return { task: gitStateTask(task, unfinished), project, ...read };
  }

  /**
   * Per Project the Initiative spans, its branch when it has a Pipeline there and its Tasks'
   * worktrees in one line. Throws InitiativeNotFound when there is no such Initiative.
   */
  async ofInitiative(
    initiativeId: string,
    { fetch }: { readonly fetch: boolean },
  ): Promise<InitiativeGitState> {
    const initiative = await this.initiatives.read(initiativeId);
    const tasks =
      tasksByInitiative(await this.taskRepository.inInitiatives([initiative.id])).get(
        initiative.id,
      ) ?? [];
    const unfinished = await this.stageRuns.unfinishedOf(tasks.map(({ id }) => id));
    const projects = await Promise.all(
      initiativeProjectIds(tasks).map(async (projectId) => {
        const known = await this.projects.find(projectId);
        const project = { id: projectId, name: known?.name ?? projectId };
        const branch =
          initiative.shortName !== undefined && pipelineIn(initiative, projectId) !== undefined
            ? initiativeBranchOf(initiative.shortName)
            : undefined;
        const inProject = tasks.filter((task) => task.projectId === projectId);
        // A Project The Office no longer knows has no repository to read.
        const [repository, worktrees] =
          known === undefined
            ? [NOTHING_READ, inProject.map(() => null)]
            : await Promise.all([
                this.gitStates.ofBranch(projectId, branch ?? known.baseBranch, { fetch }),
                Promise.all(
                  inProject.map(({ id }) => this.gitStates.worktreeLineOf(projectId, id)),
                ),
              ]);
        return {
          project,
          lockHeld: repository.lockHeld,
          fetchProblem: repository.fetchProblem,
          // With no Pipeline there, the base branch was read only for the lock and the fetch.
          branch: branch === undefined ? null : repository.branch,
          tasks: inProject.map((task, index) => ({
            ...gitStateTask(task, unfinished),
            worktree: worktrees[index] ?? null,
          })),
        };
      }),
    );
    return {
      initiative: { id: initiative.id, title: initiative.name, state: initiative.state },
      projects,
    };
  }

  /** Throws ProjectNotFound when there is no such Project. */
  async ofProject(
    projectId: string,
    { fetch }: { readonly fetch: boolean },
  ): Promise<ProjectGitState> {
    const known = await this.projects.find(projectId);
    if (known === undefined) throw new ProjectNotFound(projectId);
    const read = await this.gitStates.ofProject(projectId, { fetch });
    const taskIds = [
      ...new Set(
        read.worktrees.flatMap(({ place }) => (place.taskId === null ? [] : [place.taskId])),
      ),
    ];
    const [tasks, unfinished] = await Promise.all([
      this.tasks.findAll(taskIds),
      this.stageRuns.unfinishedOf(taskIds),
    ]);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    return {
      project: { id: known.id, name: known.name },
      ...read,
      worktrees: read.worktrees.map((worktree) => {
        const task =
          worktree.place.kind === "task-worktree" && worktree.place.taskId !== null
            ? byId.get(worktree.place.taskId)
            : undefined;
        return { ...worktree, task: task === undefined ? null : gitStateTask(task, unfinished) };
      }),
    };
  }

  private async projectOf(projectId: string): Promise<GitStateProject> {
    const known = await this.projects.find(projectId);
    return { id: projectId, name: known?.name ?? projectId };
  }
}

/** What a Project The Office doesn't know answers for its repository. */
const NOTHING_READ = { lockHeld: false, fetchProblem: null, branch: null } as const;

function gitStateTask(
  task: Pick<TaskSummary, "id" | "title" | "state">,
  unfinished: ReadonlyMap<string, UnfinishedStageRun>,
): GitStateTask {
  const run = unfinished.get(task.id);
  return {
    id: task.id,
    title: task.title,
    state: task.state,
    stageRun:
      run === undefined
        ? null
        : { number: run.number, stageName: run.stageName, running: task.state === "in-progress" },
  };
}
