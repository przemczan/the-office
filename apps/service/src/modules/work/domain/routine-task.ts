import type { Author } from "./author.js";
import { MAX_DROP_REASON_TEXT } from "./drop-reason.js";
import type { RoutineStarter, StateChange } from "./state-change.js";
import type { NewTask } from "./task.js";
import type { RoutineRunOfTask, Task } from "./task.js";
import { archiveTask } from "./task-archive.js";
import {
  completeTask,
  createTask,
  dropTask,
  withStateChange,
  type TaskChange,
} from "./task-changes.js";
import type { WrittenPlanAndDefinitionOfDone } from "./written-parts.js";
import { TaskCreated, TaskParked, TaskStateChanged, type TaskArchived } from "./task-events.js";

/** A Routine's run's Task to make: what the Routine holds as the run came due (spec 2.20). */
export interface RoutineTaskOpening {
  /** Chosen as the run was recorded, so opening it again never makes a second. */
  readonly id: string;
  readonly task: NewTask;
  readonly pipelineId: string;
  readonly written: WrittenPlanAndDefinitionOfDone;
  /** The Task's own Auto mode, set both ways. */
  readonly autoMode: boolean;
  readonly run: RoutineRunOfTask;
  /** The user who confirmed the Routine, whom the Task is created for. */
  readonly confirmedBy: Author;
}

/**
 * The Task of a Routine's run: Ready as it is made, its parts and Pipeline confirmed by the user who
 * confirmed the Routine, and created by The Office (spec 2.20, "The Routine's Task").
 */
export function createRoutineTask(
  opening: RoutineTaskOpening,
  order: string,
  createdAt: Date,
): TaskChange<TaskCreated> {
  const { id, pipelineId, autoMode, run, confirmedBy } = opening;
  const { task } = createTask(
    id,
    opening.task,
    {
      order,
      originIdeaId: undefined,
      initiativeId: undefined,
      createdBy: confirmedBy,
      createdByTheOffice: true,
    },
    createdAt,
    "backlog",
    opening.written,
  );
  const routineTask: Task = {
    ...task,
    state: "ready",
    pipelineId,
    planConfirmed: true,
    definitionOfDoneConfirmed: true,
    ownAutoMode: autoMode,
    routineRun: run,
  };
  return {
    task: routineTask,
    event: new TaskCreated(routineTask),
    stateChange: {
      from: undefined,
      to: "ready",
      at: createdAt,
      by: { kind: "office", reason: `for the Routine ${run.title}` },
    },
  };
}

/** The run's Routine as the one who asks for its Task's Start. */
export function byItsRoutine({ title, number }: RoutineRunOfTask): RoutineStarter {
  return { kind: "routine", title, runNumber: number };
}

/**
 * Parks a Task In progress as its Routine's cap is passed (spec 2.20, "Parked by the cap"), its
 * resume still to join the queue; undefined for any other, such as one the user holds or whose cap
 * they lifted.
 */
export function parkForRoutineCap(task: Task): TaskChange<TaskParked> | undefined {
  const { routineRun } = task;
  if (task.state !== "in-progress" || !routineRun || routineRun.usageCapLifted) return undefined;
  return withStateChange(
    {
      task: {
        ...task,
        state: "parked",
        routineRun: { ...routineRun, parkedByCap: "resume-to-queue" },
      },
      event: new TaskParked(task.id, task.state, [], undefined, true),
    },
    task,
    { kind: "office", reason: "the Routine's cap was passed" },
  );
}

/** Whether the cap parked the Task and its resume has yet to join the queue. */
export function hasResumeToQueue({
  state,
  routineRun,
}: Pick<Task, "state" | "routineRun">): boolean {
  return state === "parked" && routineRun?.parkedByCap === "resume-to-queue";
}

/** Its resume joined the queue; undefined once it isn't the one to join. */
export function resumeJoinedQueue(task: Task): Task | undefined {
  return hasResumeToQueue(task) && task.routineRun
    ? { ...task, routineRun: { ...task.routineRun, parkedByCap: "resume-queued" } }
    : undefined;
}

/**
 * The quiet end of a Routine's Task (spec 2.20): Done and archived in one change, with no Check
 * yourself list. Undefined, as `completeTask`, while the user holds it.
 */
export function endQuietly(task: Task, at: Date): TaskChange<TaskStateChanged> | undefined {
  const { routineRun } = task;
  if (!routineRun) throw new Error(`Task ${task.id} is no Routine's, so it can't end quietly.`);
  const done = completeTask(task, []);
  const archived = done && archiveTask(done.task, at, { kind: "office" });
  if (!archived) return undefined;
  return {
    ...done,
    task: { ...archived.task, routineRun: { ...routineRun, endedQuietly: true } },
    event: new TaskStateChanged(task.id, task.state, "done", true),
  };
}

/** Whether the Task is where it was made: never started, nor Dropped and brought back. */
export function hasNeverMoved(changes: readonly StateChange[]): boolean {
  return changes.every(({ to }) => to === "ready");
}

const START_REFUSED = "its Start was refused";

/** The Task of a run that couldn't start, Dropped by The Office; undefined once it isn't Ready. */
export function dropNotStarted(
  task: Task,
  reasons: readonly string[],
): TaskChange<TaskStateChanged> | undefined {
  if (task.state !== "ready") return undefined;
  const text = reasons.join(" ").slice(0, MAX_DROP_REASON_TEXT);
  return dropTask(task, { kind: "office", reason: START_REFUSED }, { kind: "other", text });
}

export function archiveNotStarted(task: Task, at: Date): TaskChange<TaskArchived> | undefined {
  return task.state === "dropped" ? archiveTask(task, at, { kind: "office" }) : undefined;
}

/** Why The Office Dropped the run's Task unstarted; undefined for one it didn't. */
export function whyNotStarted(task: Task, changes: readonly StateChange[]): string | undefined {
  const cause = changes.at(-1)?.by;
  const droppedByTheOffice =
    task.state === "dropped" && cause?.kind === "office" && cause.reason === START_REFUSED;
  return droppedByTheOffice && task.dropReason?.kind === "other" ? task.dropReason.text : undefined;
}
