import type { FindingTask } from "./domain/routine-finding.js";
import type { RoutineEngine, RoutineProject, RoutineStaffing } from "./domain/routine-problems.js";
import type { RunTaskStanding, RunTaskStatus } from "./domain/routine-run.js";
import type { Routine, RoutineTaskKind } from "./domain/routine.js";
import { RoutineFindingTasks, type FindingToOpen } from "./ports/routine-finding-tasks.js";
import { RoutinePipelines, type StaffedPipeline } from "./ports/routine-pipelines.js";
import { RoutineProjects } from "./ports/routine-projects.js";
import {
  RoutineRunTasks,
  type RoutineRunOpened,
  type RoutineRunToOpen,
} from "./ports/routine-run-tasks.js";

export const CAPPED_ENGINE: RoutineEngine = {
  engineId: "claude-max",
  name: "Claude Max",
  measure: { kind: "usage-windows", fiveHour: 38, sevenDay: 61 },
};

export const UNCAPPED_ENGINE: RoutineEngine = {
  engineId: "claude-api",
  name: "Claude API",
  measure: { kind: "daily-cap", tokens: undefined, dollars: undefined },
};

/** Projects a test sets, each new Task of theirs on the Pipeline "<kind>-default". */
export class RoutineProjectsStandIn extends RoutineProjects {
  readonly projects = new Map<string, RoutineProject>();
  /** The commit each Task's branch started from. */
  readonly startedFromCommits = new Map<string, string>();
  readonly goneCommits = new Set<string>();

  find(projectId: string): Promise<RoutineProject | undefined> {
    return Promise.resolve(this.projects.get(projectId));
  }

  defaultPipelineFor(_projectId: string, kind: RoutineTaskKind): Promise<string | undefined> {
    return Promise.resolve(`${kind}-default`);
  }

  startedFrom(_projectId: string, taskId: string): Promise<string | undefined> {
    return Promise.resolve(this.startedFromCommits.get(taskId));
  }

  startedAfter(_projectId: string, _taskId: string, commit: string): Promise<boolean> {
    return Promise.resolve(!this.goneCommits.has(commit));
  }

  commitUrls(_projectId: string, commits: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(commits.map((commit) => [commit, `https://git.example.com/commit/${commit}`])),
    );
  }
}

/** Pipelines a test sets by id, the same in every Project. */
export class RoutinePipelinesStandIn extends RoutinePipelines {
  readonly pipelines = new Map<string, StaffedPipeline>();

  put(
    id: string,
    {
      name = id,
      broken = [],
      commandKeys = [],
      ...staffing
    }: Partial<StaffedPipeline["pipeline"] & RoutineStaffing> = {},
  ): void {
    this.pipelines.set(id, {
      pipeline: { name, broken, commandKeys },
      staffing: { engines: [CAPPED_ENGINE], vacantRoles: [], unheldDuties: [], ...staffing },
    });
  }

  read(_projectId: string, pipelineId: string): Promise<StaffedPipeline | undefined> {
    return Promise.resolve(this.pipelines.get(pipelineId));
  }
}

/** Findings' Tasks, whose states a test sets, in place of Work's. */
export class RoutineFindingTasksStandIn extends RoutineFindingTasks {
  readonly opened = new Map<string, FindingToOpen>();
  /** Where a Task stands, as a test sets it; else open. */
  readonly states = new Map<string, FindingTask["state"]>();
  /** Fails the next open before its Task is made, as a restart would cut it off. */
  cutOff = false;

  open(finding: FindingToOpen): Promise<void> {
    const { cutOff } = this;
    this.cutOff = false;
    if (cutOff) return Promise.reject(new Error("Cut off."));
    this.opened.set(finding.taskId, finding);
    return Promise.resolve();
  }

  findAll(taskIds: readonly string[]): Promise<readonly FindingTask[]> {
    return Promise.resolve(
      taskIds.flatMap((id) => {
        const title = this.opened.get(id)?.title;
        return title === undefined ? [] : [{ id, title, state: this.states.get(id) ?? "open" }];
      }),
    );
  }
}

/** Tasks a test ends, refuses or breaks, in place of Work's. */
export class RoutineRunTasksStandIn extends RoutineRunTasks {
  readonly made = new Map<string, { readonly routine: Routine; readonly run: RoutineRunToOpen }>();
  readonly ended = new Set<string>();
  /** Where a Task stands, as a test sets it; else Running, or Done once ended. */
  readonly statuses = new Map<string, RunTaskStatus>();
  readonly endedQuietly = new Set<string>();
  readonly handoverNotes = new Map<string, string>();
  refusal: readonly string[] | undefined;
  /** Thrown by the next open, once its Task was made or before, as a restart would cut it off. */
  cutOff: "before-making" | "after-making" | undefined;
  private moved: (taskId: string) => Promise<void> = () => Promise.resolve();
  private started: (taskId: string) => Promise<void> = () => Promise.resolve();
  private notStarted: (taskId: string, reasons: readonly string[]) => Promise<void> = () =>
    Promise.resolve();

  open(run: RoutineRunToOpen, routine: Routine): Promise<RoutineRunOpened> {
    const { cutOff } = this;
    this.cutOff = undefined;
    if (cutOff === "before-making") return Promise.reject(new Error("Cut off."));
    if (this.refusal) return Promise.resolve({ kind: "not-started", reasons: this.refusal });
    this.made.set(run.taskId, { routine, run });
    if (cutOff === "after-making") return Promise.reject(new Error("Cut off."));
    return Promise.resolve({ kind: "opened" });
  }

  openAmong(taskIds: readonly string[]) {
    const id = taskIds.find((each) => this.made.has(each) && !this.ended.has(each));
    return Promise.resolve(id === undefined ? undefined : { id, title: "Updates" });
  }

  standingsOf(taskIds: readonly string[]): Promise<readonly RunTaskStanding[]> {
    return Promise.resolve(
      taskIds
        .filter((id) => this.made.has(id))
        .map((taskId) => ({
          taskId,
          title: "Updates",
          status: this.statuses.get(taskId) ?? {
            state: this.ended.has(taskId) ? ("done" as const) : ("running" as const),
          },
          startedAt: undefined,
          endedAt: undefined,
          tokens: 0,
          endedQuietly: this.endedQuietly.has(taskId),
        })),
    );
  }

  lastHandoverNoteOf(taskId: string): Promise<string | undefined> {
    return Promise.resolve(this.handoverNotes.get(taskId));
  }

  /** Ends the Task Done with nothing published. */
  endQuietly(taskId: string): void {
    this.ended.add(taskId);
    this.endedQuietly.add(taskId);
  }

  onMoved(tell: (taskId: string) => Promise<void>): void {
    this.moved = tell;
  }

  move(taskId: string, status: RunTaskStatus): Promise<void> {
    this.statuses.set(taskId, status);
    return this.moved(taskId);
  }

  onStarted(tell: (taskId: string) => Promise<void>): void {
    this.started = tell;
  }

  onNotStarted(tell: (taskId: string, reasons: readonly string[]) => Promise<void>): void {
    this.notStarted = tell;
  }

  start(taskId: string): Promise<void> {
    return this.started(taskId);
  }

  refuseInQueue(taskId: string, reasons: readonly string[]): Promise<void> {
    this.ended.add(taskId);
    return this.notStarted(taskId, reasons);
  }
}
