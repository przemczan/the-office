import { describe, expect, it } from "vitest";
import {
  changePriority,
  changeStartedTaskState,
  createTask,
  giveTaskAllClear,
  moveBackToBacklog,
  pauseTask,
  pauseTaskForAlarm,
  reorderTask,
  resumeTask,
  stopTask,
  undoPlanningMove,
} from "./task-changes.js";
import { TaskHeldAtAllClear, TaskPriorityChanged, TaskReordered } from "./task-events.js";
import { TaskRefused } from "./task-refused.js";
import { MADE_BY_THE_OFFICE_NOT_BACK_TO_BACKLOG } from "./task-states.js";
import type { Neighbours } from "./manual-order.js";
import type { Task } from "./task.js";
import { ANN_LEE, aTask } from "./work.fixtures.js";

const createdAt = new Date("2026-10-25T10:00:00.000Z");
const setting = {
  order: "a3",
  originIdeaId: undefined,
  initiativeId: undefined,
  createdBy: ANN_LEE,
};

describe("createTask", () => {
  it("keeps the user's Description, trimmed", () => {
    const { task } = createTask(
      "task-9",
      {
        title: "Fix the login redirect",
        description: "  After signing in, land on the page I came from.\n",
        projectId: "admin-panel",
        priority: "normal",
      },
      setting,
      createdAt,
    );

    expect(task.description).toBe("After signing in, land on the page I came from.");
  });

  it("refuses a title over two lines", () => {
    expect(() =>
      createTask(
        "task-9",
        { title: "One\ntwo", projectId: "admin-panel", priority: "normal" },
        setting,
        createdAt,
      ),
    ).toThrow(new TaskRefused(["A Task's title must be one line."]));
  });

  it("keeps a given Plan and Definition of Done, trimmed and unconfirmed, in Backlog", () => {
    const cto = { kind: "person", roleKey: "cto" } as const;
    const { task, stateChange } = createTask(
      "task-9",
      { title: "Fix the login redirect", projectId: "admin-panel", priority: "normal" },
      { ...setting, createdBy: cto },
      createdAt,
      "backlog",
      {
        plan: {
          plan: "  Keep the page in the sign-in link.\n",
          filesToChange: ["./src/login/", "src/login"],
          estimatedTokens: 30_000,
        },
        definitionOfDone: [" Signing in lands on the page I came from. "],
      },
    );

    expect(task).toMatchObject({
      state: "backlog",
      plan: "Keep the page in the sign-in link.",
      planConfirmed: false,
      filesToChange: ["src/login"],
      estimatedTokens: 30_000,
      definitionOfDone: ["Signing in lands on the page I came from."],
      definitionOfDoneConfirmed: false,
    });
    expect(stateChange).toEqual({ from: undefined, to: "backlog", at: createdAt, by: cto });
  });

  it("refuses a given Plan and Definition of Done that can't be kept, with the title's reasons", () => {
    expect(() =>
      createTask(
        "task-9",
        { title: " ", projectId: "admin-panel", priority: "normal" },
        setting,
        createdAt,
        "backlog",
        {
          plan: { plan: " ", filesToChange: ["../outside"], estimatedTokens: 0 },
          definitionOfDone: [],
        },
      ),
    ).toThrow(
      new TaskRefused([
        "Give the Task a title.",
        "The Plan can't be empty.",
        "Files to change stay inside the repository: ../outside.",
        "The token estimate must be a whole number above 0.",
        "A Definition of Done needs at least one statement.",
      ]),
    );
  });
});

describe("changePriority", () => {
  it("changes the priority and announces it", () => {
    const change = changePriority(aTask(), "low");

    expect(change?.task.priority).toBe("low");
    expect(change?.event).toBeInstanceOf(TaskPriorityChanged);
    expect(change?.event).toMatchObject({ taskId: "task-1", priority: "low" });
  });

  it("changes nothing when the priority is the same", () => {
    expect(changePriority(aTask(), "normal")).toBeUndefined();
  });
});

const first = aTask({ id: "first", order: "a1" });
const second = aTask({ id: "second", order: "a2" });
const last = aTask({ id: "last", order: "a5" });

/** Every key on a board of those three Tasks and `others`, but the moved Task's. */
function takenBesides(task: Task, others: readonly Task[] = []): string[] {
  return [first, second, last, ...others]
    .filter((other) => other.id !== task.id)
    .map((other) => other.order);
}

/** The Task once moved, failing the test when it didn't move. */
function moved(task: Task, neighbours: Neighbours, others: readonly Task[] = []): Task {
  const change = reorderTask(task, neighbours, takenBesides(task, others));
  if (!change) throw new Error(`${task.id} didn't move`);
  expect(change.event).toBeInstanceOf(TaskReordered);
  expect(change.event).toMatchObject({
    taskId: task.id,
    priority: change.task.priority,
    order: change.task.order,
  });
  return change.task;
}

describe("changeStartedTaskState", () => {
  it("refuses to start a Ready Task, which only Start does", () => {
    expect(() => changeStartedTaskState(aTask({ state: "ready" }), "in-progress")).toThrow(
      new TaskRefused(["Only a started Task moves along its Pipeline; this one is in Ready."]),
    );
  });

  it("refuses a Task that has ended", () => {
    expect(() => changeStartedTaskState(aTask({ state: "dropped" }), "done")).toThrow(TaskRefused);
  });

  it("leaves a Paused Task Paused: only Resume moves it on", () => {
    expect(changeStartedTaskState(aTask({ state: "paused" }), "waiting-on-you")).toBeUndefined();
    expect(changeStartedTaskState(aTask({ state: "paused" }), "done")).toBeUndefined();
  });
});

describe("Pause, Stop and Resume", () => {
  it("changes nothing on a Pause of a Paused Task, while a Stop still stops its running Stage", () => {
    expect(pauseTask(aTask({ state: "paused" }), ANN_LEE)).toBeUndefined();
    expect(stopTask(aTask({ state: "paused" }), ANN_LEE).event).toMatchObject({ from: "paused" });
  });

  it("keeps a Resume while the fire alarm is on as the alarm holding the Task, and refuses one it holds", () => {
    const resumed = resumeTask(
      aTask({ state: "paused" }),
      {
        alarmHoldsResume: true,
        initiativePaused: false,
      },
      ANN_LEE,
    );

    expect(resumed.task).toEqual(aTask({ state: "paused", pausedBy: "alarm" }));
    expect(resumed.event).toMatchObject({ from: "paused", by: "alarm" });
    expect(() =>
      resumeTask(resumed.task, { alarmHoldsResume: true, initiativePaused: false }, ANN_LEE),
    ).toThrow(new TaskRefused(["The fire alarm is on. The Task resumes with the all clear."]));
  });

  it("makes a Task the alarm paused the user's own once they stop it, or it resumes", () => {
    const heldByAlarm = aTask({ state: "paused", pausedBy: "alarm" });

    expect(stopTask(heldByAlarm, ANN_LEE).task.pausedBy).toBeUndefined();
    expect(
      resumeTask(heldByAlarm, { alarmHoldsResume: false, initiativePaused: false }, ANN_LEE).task,
    ).toEqual(aTask({ state: "in-progress" }));
  });

  it("keeps who or what made each move, and no move when the state stays", () => {
    const office = { kind: "office", reason: "nobody can work its next Stages." } as const;
    const held = pauseTask(aTask({ state: "in-progress" }), office);
    const alarm = pauseTaskForAlarm(aTask({ state: "in-progress" }));
    const keptAsAlarm = resumeTask(
      aTask({ state: "paused" }),
      {
        alarmHoldsResume: true,
        initiativePaused: false,
      },
      ANN_LEE,
    );

    expect(held?.stateChange).toEqual({
      from: "in-progress",
      to: "paused",
      at: held?.event.occurredAt,
      by: office,
    });
    expect(alarm?.stateChange).toMatchObject({ to: "paused", by: { kind: "fire-alarm" } });
    expect(stopTask(aTask({ state: "in-progress" }), ANN_LEE).stateChange?.by).toEqual(ANN_LEE);
    expect(stopTask(aTask({ state: "paused" }), ANN_LEE).stateChange).toBeUndefined();
    expect(keptAsAlarm.stateChange).toBeUndefined();
  });

  it("refuses a Task that isn't running, and a Resume of one that isn't Paused", () => {
    expect(() => pauseTask(aTask({ state: "ready" }), ANN_LEE)).toThrow(
      new TaskRefused(["Only a Task in progress can be paused; this one is in Ready."]),
    );
    expect(() => stopTask(aTask({ state: "done" }), ANN_LEE)).toThrow(
      new TaskRefused(["Only a Task in progress can be stopped; this one is in Done."]),
    );
    expect(() =>
      resumeTask(
        aTask({ state: "waiting-on-you" }),
        {
          alarmHoldsResume: false,
          initiativePaused: false,
        },
        ANN_LEE,
      ),
    ).toThrow(
      new TaskRefused(["Only a Paused Task can be resumed; this one is in Waiting on you."]),
    );
  });
});

describe("reorderTask", () => {
  it("takes a key between its neighbours", () => {
    const { order, priority } = moved(last, { above: first, below: second });

    expect(order > "a1" && order < "a2").toBe(true);
    expect(priority).toBe("normal");
  });

  it("takes a key no Task in another column has, as Tasks keep their keys across columns", () => {
    const planned = aTask({ id: "planned", state: "planning", order: "a1V" });

    const { order } = moved(last, { above: first, below: second }, [planned]);

    expect(order > "a1" && order < "a1V").toBe(true);
  });

  it("moves to the top and the bottom of its column", () => {
    expect(moved(last, { above: undefined, below: first }).order < "a1").toBe(true);
    expect(moved(first, { above: last, below: undefined }).order > "a5").toBe(true);
  });

  it("takes the priority of the Tasks it lands among", () => {
    const high = aTask({ id: "high", priority: "high", order: "a4" });

    const { order, priority } = moved(last, { above: undefined, below: high }, [high]);

    expect(priority).toBe("high");
    expect(order > "a2" && order < "a4").toBe(true);
  });

  it("changes nothing when it already stands there", () => {
    expect(
      reorderTask(second, { above: first, below: last }, takenBesides(second)),
    ).toBeUndefined();
  });

  it("refuses a drop into another column", () => {
    const planned = aTask({ id: "planned", state: "planning", order: "a3" });

    expect(() =>
      reorderTask(last, { above: planned, below: undefined }, takenBesides(last, [planned])),
    ).toThrow(
      new TaskRefused(["A Task changes state through its actions: Plan, Mark Ready, Start."]),
    );
  });

  it("refuses to move a Task that has started", () => {
    const running = aTask({ id: "running", state: "in-progress", order: "a3" });

    expect(() =>
      reorderTask(running, { above: undefined, below: undefined }, takenBesides(running)),
    ).toThrow(new TaskRefused(["A Task keeps its place on the board once it has started."]));
  });

  it("refuses neighbours that aren't next to each other in that order", () => {
    expect(() => reorderTask(last, { above: second, below: first }, takenBesides(last))).toThrow(
      TaskRefused,
    );
  });
});

describe("undoPlanningMove", () => {
  it("moves a Task in Planning back to Backlog and announces it", () => {
    const change = undoPlanningMove(aTask({ state: "planning", hasPlanningThread: true }));

    expect(change?.task).toMatchObject({ state: "backlog", hasPlanningThread: false });
    expect(change?.event).toMatchObject({ taskId: "task-1", from: "planning", to: "backlog" });
  });

  it("keeps the planning Thread a Task had before the move", () => {
    const change = undoPlanningMove(aTask({ state: "planning", hasPlanningThread: true }), true);

    expect(change?.task).toMatchObject({ state: "backlog", hasPlanningThread: true });
  });

  it("changes nothing once the Task has left Planning", () => {
    expect(undoPlanningMove(aTask({ state: "ready" }))).toBeUndefined();
  });
});

describe("moveBackToBacklog", () => {
  const planned = aTask({
    state: "planning",
    plan: "Keep the requested path.",
    planConfirmed: true,
    definitionOfDone: ["Signing in returns to the page asked for."],
    definitionOfDoneConfirmed: true,
    proposedPipeline: { pipelineId: "full", reason: "It changes code." },
    pipelineId: "quick-fix",
    tags: ["login"],
    markedPlanned: true,
    hasPlanningThread: true,
  });

  it("keeps the parts, the Pipeline and the Tags, Not confirmed, and the Task's own Thread", () => {
    const { task, event, stateChange } = moveBackToBacklog(planned, ANN_LEE);

    expect(task).toMatchObject({
      state: "backlog",
      plan: "Keep the requested path.",
      planConfirmed: false,
      definitionOfDone: ["Signing in returns to the page asked for."],
      definitionOfDoneConfirmed: false,
      proposedPipeline: { pipelineId: "full", reason: "It changes code." },
      pipelineId: "quick-fix",
      tags: ["login"],
      markedPlanned: false,
      hasPlanningThread: true,
    });
    expect(event).toMatchObject({ taskId: "task-1", from: "planning", to: "backlog" });
    expect(stateChange).toMatchObject({ from: "planning", to: "backlog", by: ANN_LEE });
  });

  it("takes a Task planned in its Initiative's planning Thread out of that Thread", () => {
    const inInitiative = {
      ...planned,
      initiativeId: "initiative-1",
      initiativePlanningThreadId: "thread-1",
    };

    const { task } = moveBackToBacklog(inInitiative, ANN_LEE);

    expect(task).toMatchObject({ state: "backlog", hasPlanningThread: false });
    expect(task.initiativePlanningThreadId).toBeUndefined();
  });

  it("takes a Ready Task back the same way, naming the state it left", () => {
    const { task, event, stateChange } = moveBackToBacklog(
      { ...planned, state: "ready", proposedPipeline: undefined },
      ANN_LEE,
    );

    expect(task).toMatchObject({
      state: "backlog",
      plan: "Keep the requested path.",
      planConfirmed: false,
      definitionOfDone: ["Signing in returns to the page asked for."],
      definitionOfDoneConfirmed: false,
      pipelineId: "quick-fix",
      tags: ["login"],
      markedPlanned: false,
      hasPlanningThread: true,
    });
    expect(event).toMatchObject({ taskId: "task-1", from: "ready", to: "backlog" });
    expect(stateChange).toMatchObject({ from: "ready", to: "backlog", by: ANN_LEE });
  });

  it("is refused once the Task has started, naming why", () => {
    expect(() => moveBackToBacklog(aTask({ state: "in-progress" }), ANN_LEE)).toThrow(
      new TaskRefused([
        "A Task in In progress can't go back to Backlog: only one in Planning or Ready does.",
      ]),
    );
  });

  it("is refused for a Ready Task The Office made for its own work", () => {
    expect(() =>
      moveBackToBacklog(aTask({ state: "ready", madeFor: "publishing" }), ANN_LEE),
    ).toThrow(new TaskRefused([MADE_BY_THE_OFFICE_NOT_BACK_TO_BACKLOG]));
  });
});

describe("giveTaskAllClear", () => {
  const pausedByAlarm = aTask({ state: "paused", pausedBy: "alarm" });

  it("holds it as the user's own Pause, or drops it", () => {
    const held = giveTaskAllClear(pausedByAlarm, "hold", ANN_LEE);
    const dropped = giveTaskAllClear(pausedByAlarm, "drop", ANN_LEE);

    expect(held?.task).toMatchObject({ state: "paused", pausedBy: undefined });
    expect(held?.event).toBeInstanceOf(TaskHeldAtAllClear);
    expect(dropped?.task).toMatchObject({ state: "dropped", pausedBy: undefined });
    expect(dropped?.event).toEqual(
      expect.objectContaining({ taskId: pausedByAlarm.id, from: "paused", to: "dropped" }),
    );
  });

  it("leaves every Task the alarm doesn't hold as it is", () => {
    for (const task of [
      aTask({ state: "paused", pausedBy: undefined }),
      aTask({ state: "in-progress" }),
    ]) {
      expect(giveTaskAllClear(task, "resume", ANN_LEE)).toBeUndefined();
      expect(giveTaskAllClear(task, "drop", ANN_LEE)).toBeUndefined();
    }
  });
});
