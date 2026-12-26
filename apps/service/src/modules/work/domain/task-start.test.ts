import { timeMark } from "@the-office/contracts";
import { describe, expect, it } from "vitest";
import type { Task } from "./task.js";
import { TaskResumed, TaskStarted } from "./task-events.js";
import { TaskRefused } from "./task-refused.js";
import {
  startReasons,
  startTask,
  waitsForADesk,
  type HeldAtStart,
  type StartConditions,
  type StartReasons,
} from "./task-start.js";
import type { Wait } from "./wait.js";
import { ANN_LEE, aTask, NO_USAGE_AT_START } from "./work.fixtures.js";
import { NO_STAND_INS } from "./stand-ins-at-start.js";
import { onWorkWithPersonal, onWorkWithStandIns } from "./stand-ins-at-start.fixtures.js";

const ready = aTask({ id: "task-ready", state: "ready", projectId: "admin-panel" });

const conditions: StartConditions = {
  stages: [
    { name: "Implement", role: "developer" },
    { name: "Tests" },
    { name: "Review & fix", role: "reviewer" },
  ],
  person: { name: "Ada", taskLimit: 2 },
  officeWideLimit: 3,
  project: { name: "Admin panel", projectLimit: 2 },
  usage: NO_USAGE_AT_START,
  standIns: NO_STAND_INS,
  scheduledExitWait: undefined,
};

/** Every engine but Lab has what the Task's Agent Stages need. */
const labIncapable = (engineId: string): boolean => engineId !== "lab";

/** A Task already started elsewhere, by default on another Project and another person. */
function started(id: string, fields: Partial<Task> = {}): Task {
  return aTask({
    id,
    title: `Task ${id}`,
    projectId: `project-${id}`,
    state: "in-progress",
    personRole: "planner",
    ...fields,
  });
}

function held(startedTasks: readonly Task[], blockers: readonly Task[] = []): HeldAtStart {
  return {
    startedTasks,
    blockers,
    fireAlarmOn: false,
    initiativePaused: false,
    initiativeWaits: [],
  };
}

function refused(...refusals: string[]): StartReasons {
  return { refusals, waits: [] };
}

function waiting(...waits: Wait[]): StartReasons {
  return { refusals: [], waits };
}

describe("startTask", () => {
  it("moves a Ready Task to In progress, counted against its first Agent Stage's Role", () => {
    const { task, event } = startTask(ready, conditions, held([]), ANN_LEE);

    expect(task).toEqual({ ...ready, state: "in-progress", personRole: "developer" });
    expect(event).toBeInstanceOf(TaskStarted);
    expect(event).toMatchObject({ taskId: "task-ready", pipelineId: ready.pipelineId });
  });

  it("starts on a Stand-in Engine when the cascade's would pass its Window cap", () => {
    const { task } = startTask(
      ready,
      { ...conditions, ...onWorkWithPersonal(60, 10) },
      held([]),
      ANN_LEE,
    );

    expect(task.engineStandIns).toEqual([
      expect.objectContaining({ engineId: "work", standInId: "personal" }),
    ]);
  });

  it("replaces the Stand-in Engines of an earlier run, trying the cascade's engine first", () => {
    const earlier = {
      ...ready,
      engineStandIns: [
        {
          engineId: "work",
          standInId: "personal",
          engineName: "Work",
          standInName: "Personal",
          reason: "",
          short: "",
        },
      ],
    };

    const { task } = startTask(
      earlier,
      { ...conditions, ...onWorkWithPersonal(10, 10) },
      held([]),
      ANN_LEE,
    );

    expect(task.engineStandIns).toEqual([]);
  });

  it("starts on a Stand-in Engine of another engine type", () => {
    const { task } = startTask(
      ready,
      { ...conditions, ...onWorkWithStandIns(60, [["lab", 10]]) },
      held([]),
      ANN_LEE,
    );

    expect(task.engineStandIns).toEqual([
      expect.objectContaining({ engineId: "work", standInId: "lab", standInName: "Lab" }),
    ]);
  });

  it("passes over a Stand-in Engine lacking what the Agent Stages need", () => {
    const { task } = startTask(
      ready,
      {
        ...conditions,
        ...onWorkWithStandIns(
          60,
          [
            ["lab", 10],
            ["personal", 10],
          ],
          { capable: labIncapable },
        ),
      },
      held([]),
      ANN_LEE,
    );

    expect(task.engineStandIns).toEqual([
      expect.objectContaining({ engineId: "work", standInId: "personal" }),
    ]);
  });

  it("starts on the first Stand-in Engine of the list that applies, the Project's own", () => {
    const listed = onWorkWithStandIns(60, [
      ["personal", 10],
      ["lab", 10],
    ]);
    const projectsOwn = { ...listed.standIns, order: ["lab"] };

    const { task } = startTask(
      ready,
      { ...conditions, ...listed, standIns: projectsOwn },
      held([]),
      ANN_LEE,
    );

    expect(task.engineStandIns).toEqual([expect.objectContaining({ standInId: "lab" })]);
  });

  it("waits with the added reason when no Stand-in Engine has room either", () => {
    const { waits } = startReasons(
      ready,
      { ...conditions, ...onWorkWithPersonal(60, 70) },
      held([]),
    );

    expect(waits.map(({ short }) => short)).toEqual([
      `5-hour window cap (80%) · resets ${timeMark(new Date("2026-10-29T12:00:00.000Z"), "short")}`,
      "No stand-in with room",
    ]);
  });

  it("waits for the reset under the Task's engine override, with no Stand-in Engine", () => {
    const forced = onWorkWithStandIns(60, [], { forcedBy: "task" });

    const { waits } = startReasons(ready, { ...conditions, ...forced }, held([]));

    expect(waits.map(({ short }) => short)).toEqual([
      `5-hour window cap (80%) · resets ${timeMark(new Date("2026-10-29T12:00:00.000Z"), "short")}`,
      `Work is set for this Task · resets ${timeMark(new Date("2026-10-29T12:00:00.000Z"), "short")}`,
    ]);
    expect(waits.at(-1)?.reason).toBe(
      `Work is set for this Task (it uses no Stand-in Engine) and waits for the reset ${timeMark(new Date("2026-10-29T12:00:00.000Z"), "sentence")}.`,
    );
  });

  it("lifts the Routine's cap for the rest of the run once started past the usage caps", () => {
    const routineRun = {
      routineId: "nightly",
      title: "Nightly",
      number: 3,
      publishing: "waits-for-you",
      usageCap: { fiveHour: 50, sevenDay: 80, dailyCap: 50 },
    } as const;
    const ofRoutine = {
      ...ready,
      routineRun: { ...routineRun, parkedByCap: "resume-queued" as const },
    };

    const waited = startTask(ofRoutine, conditions, held([]), ANN_LEE);
    const past = startTask(ofRoutine, conditions, held([]), ANN_LEE, "start-anyway");

    expect(waited.task.routineRun).toEqual(routineRun);
    expect(past.task.routineRun).toEqual({ ...routineRun, usageCapLifted: true });
  });

  it("is refused for a Routine's Ready Task on an engine nothing caps, and not for its resume", () => {
    const uncapped = {
      ...conditions,
      usage: {
        ...NO_USAGE_AT_START,
        engineNames: new Map([["api", "Claude API"]]),
        routineCap: {
          windows: [],
          daily: [],
          dailyPercent: 50,
          uncappedEngines: ["api"],
          resuming: false,
        },
      },
    };

    expect(startReasons(ready, uncapped, held([]))).toEqual(
      refused(
        "Claude API has no usage windows and no Daily cap, so nothing would cap this Routine.",
      ),
    );
    expect(startReasons({ ...ready, state: "parked" }, uncapped, held([]))).toEqual(refused());
  });

  it("waits naming the Initiative when its engine override gives the engine", () => {
    const forced = onWorkWithStandIns(60, [], { forcedBy: "initiative" });

    const { waits } = startReasons(ready, { ...conditions, ...forced }, held([]));

    expect(waits.at(-1)?.short).toBe(
      `Work is set for its Initiative · resets ${timeMark(new Date("2026-10-29T12:00:00.000Z"), "short")}`,
    );
  });

  it("starts on the forced engine with room, clearing the Stand-in Engines of an earlier run", () => {
    const earlier = {
      ...ready,
      engineStandIns: [
        {
          engineId: "work",
          standInId: "personal",
          engineName: "Work",
          standInName: "Personal",
          reason: "",
          short: "",
        },
      ],
    };

    const { task } = startTask(
      earlier,
      { ...conditions, ...onWorkWithStandIns(10, [], { forcedBy: "task" }) },
      held([]),
      ANN_LEE,
    );

    expect(task.engineStandIns).toEqual([]);
  });

  it("refuses with every reason, the refusals before the waits", () => {
    const others = [
      started("a"),
      started("b", { personRole: "developer" }),
      started("c", { personRole: "developer" }),
    ];
    const vacant = { ...conditions, person: undefined };

    expect(() => startTask(ready, vacant, held(others), ANN_LEE)).toThrow(
      new TaskRefused([
        "Nobody fills the Role Implement needs: hire a person for it on People first.",
        "The Office-wide limit is reached: all 3 desks are in use.",
      ]),
    );
  });

  it("refuses while a Task it waits for isn't Done or Dropped, though a blocker only waits", () => {
    const blockers = [aTask({ id: "b1", title: "Queue schema", state: "ready" })];

    expect(() => startTask(ready, conditions, held([], blockers), ANN_LEE)).toThrow(
      new TaskRefused(['Blocked by "Queue schema", which must be Done first.']),
    );
  });
});

describe("startReasons", () => {
  it("refuses a Task on a Broken Pipeline, naming it, why and where it is fixed", () => {
    const reasons = startReasons(
      ready,
      {
        ...conditions,
        brokenPipeline: {
          name: "Spec change",
          reasons: ["Changes Produce, which Document no longer has."],
        },
      },
      held([]),
    );

    expect(reasons).toEqual(
      refused(
        "Spec change was Broken before The Office updated: Changes Produce, which Document no longer has. Save it once in Admin panel's Pipelines, or choose another Pipeline.",
      ),
    );
  });

  it("starts a Task on a Project Pipeline that isn't Broken, or whose Stages were edited for it", () => {
    // Start conditions leave `brokenPipeline` out when the Task's own Stages were edited for it.
    expect(startReasons(ready, { ...conditions, brokenPipeline: undefined }, held([]))).toEqual(
      refused(),
    );
  });

  it("refuses a Task whose Initiative's branch is gone, naming it and the Project", () => {
    const gone = {
      ...conditions,
      initiativeBranch: { kind: "gone", branch: "initiative/x", origin: "initiative" },
    } as const;

    expect(startReasons(ready, gone, held([]))).toEqual(
      refused(
        "The Initiative's branch initiative/x is gone from Admin panel and from its remote, so the Task can't start.",
      ),
    );
  });

  it("refuses a Task whose Initiative's branch was never made, with why", () => {
    const reason = 'The Initiative "Usage exports" has no branch in Admin panel.';
    const notMade = { ...conditions, initiativeBranch: { kind: "not-made", reason } } as const;

    expect(startReasons(ready, notMade, held([]))).toEqual(refused(reason));
  });

  it("refuses a Task that isn't Ready", () => {
    expect(startReasons({ ...ready, state: "planning" }, conditions, held([]))).toEqual(
      refused("Only a Ready Task can start; this one is in Planning."),
    );
  });

  it("waits at a Project limit of 1 with one of the Project's Tasks started", () => {
    const one = { ...conditions, project: { name: "Admin panel", projectLimit: 1 } };

    expect(startReasons(ready, one, held([started("a", { projectId: "admin-panel" })]))).toEqual(
      waiting({
        reason: "The Project limit is reached: 1 of Admin panel's Tasks is started.",
        short: "Project limit reached (1)",
      }),
    );
  });

  it("counts a Parked Task against no limit, and weighs a Parked Task's resume as a Start", () => {
    const one = {
      ...conditions,
      officeWideLimit: 1,
      project: { name: "Admin panel", projectLimit: 1 },
    };
    const parked = started("a", { projectId: "admin-panel", state: "parked" });

    expect(startReasons(ready, one, held([parked]))).toEqual({ refusals: [], waits: [] });
    expect(
      startReasons(parked, one, held([started("b", { projectId: "admin-panel" })])).waits,
    ).toHaveLength(2);
    expect(startReasons(parked, one, held([])).waits).toEqual([]);
  });

  it("resumes a Parked Task's held Stage rather than starting its Stages", () => {
    const parked = aTask({ id: "task-parked", state: "parked", projectId: "admin-panel" });

    const resumed = startTask(parked, conditions, held([]), ANN_LEE);

    expect(resumed.task.state).toBe("in-progress");
    expect(resumed.event).toBeInstanceOf(TaskResumed);
  });

  it("waits when more Tasks are started than a lowered Office-wide limit allows", () => {
    const lowered = { ...conditions, officeWideLimit: 1 };

    expect(startReasons(ready, lowered, held([started("a"), started("b")]))).toEqual(
      waiting({
        reason: "The Office-wide limit is reached: the only desk is in use.",
        short: "Office-wide limit reached (1)",
      }),
    );
  });

  it("waits for a desk only while the Office-wide limit is among what holds it", () => {
    const busyProject = { ...conditions, project: { name: "Admin panel", projectLimit: 1 } };
    const others = held([started("a", { projectId: "admin-panel" })]);
    const [atBoth, atItsProject] = [1, 2].map((officeWideLimit) =>
      startReasons(ready, { ...busyProject, officeWideLimit }, others).waits.map(
        ({ short }) => short,
      ),
    );

    expect(waitsForADesk({ shortReasons: atBoth ?? [] })).toBe(true);
    expect(atItsProject).toHaveLength(1);
    expect(waitsForADesk({ shortReasons: atItsProject ?? [] })).toBe(false);
  });

  it("waits while its person is at the Task limit, naming them", () => {
    const busy = [
      started("a", { personRole: "developer" }),
      started("b", { personRole: "developer" }),
    ];

    expect(startReasons(ready, conditions, held(busy))).toEqual(
      waiting({
        reason: "Ada is at the Task limit (2).",
        short: "Ada's Task limit reached (2)",
      }),
    );
  });

  it("waits while a Task it waits for isn't Done or Dropped, naming each, before the other waits", () => {
    const blockers = [
      aTask({ id: "b1", title: "Queue schema", state: "in-progress" }),
      aTask({ id: "b2", title: "Sync protocol messages", state: "ready" }),
    ];

    const lowered = { ...conditions, officeWideLimit: 1 };

    expect(startReasons(ready, lowered, held([started("a")], blockers))).toEqual(
      waiting(
        {
          reason: 'Blocked by "Queue schema", which must be Done first.',
          short: "Blocked",
          otherWork: true as const,
        },
        {
          reason: 'Blocked by "Sync protocol messages", which must be Done first.',
          short: "Blocked",
          otherWork: true as const,
        },
        {
          reason: "The Office-wide limit is reached: the only desk is in use.",
          short: "Office-wide limit reached (1)",
        },
      ),
    );
  });

  it("waits while the fire alarm is on, before the limits", () => {
    const alarmOn = { ...held([]), fireAlarmOn: true };

    expect(startReasons(ready, conditions, alarmOn)).toEqual(
      waiting({ reason: "The fire alarm is on.", short: "Fire alarm on" }),
    );
  });

  it("waits while the Task's Initiative is paused, with the alarm's wait first", () => {
    const paused = { ...held([]), fireAlarmOn: true, initiativePaused: true };

    expect(startReasons(ready, conditions, paused)).toEqual(
      waiting(
        { reason: "The fire alarm is on.", short: "Fire alarm on" },
        {
          reason: "The Initiative is paused.",
          short: "Initiative paused",
          otherWork: true as const,
        },
      ),
    );
  });

  it("waits while the Task's Initiative waits for a record not yet Done, after its blockers", () => {
    const blocker = aTask({ id: "blocker", title: "Queue schema", state: "ready" });
    const waits: Wait[] = [
      {
        reason: "Waits for the Initiative Billing",
        short: "Waits for Billing",
        otherWork: true as const,
      },
      {
        reason: "Waits for the Idea Invoices, not yet shaped",
        short: "Waits for Invoices",
        otherWork: true as const,
      },
    ];
    const heldByWaits = { ...held([], [blocker]), initiativeWaits: waits };

    expect(startReasons(ready, conditions, heldByWaits)).toEqual(
      waiting(
        {
          reason: 'Blocked by "Queue schema", which must be Done first.',
          short: "Blocked",
          otherWork: true as const,
        },
        ...waits,
      ),
    );
  });

  it("weighs an Initiative's waits past the usage caps and past the limits too", () => {
    const wait = {
      reason: "Waits for the Initiative Billing",
      short: "Waits for Billing",
      otherWork: true as const,
    };
    const heldByWait = { ...held([]), initiativeWaits: [wait] };
    const capped = { ...conditions, ...onWorkWithPersonal(60, 70) };

    expect(startReasons(ready, capped, heldByWait, "start-anyway", "start-anyway")).toEqual(
      waiting(wait),
    );
    expect(() =>
      startTask(ready, capped, heldByWait, ANN_LEE, "start-anyway", "start-anyway"),
    ).toThrow(new TaskRefused([wait.reason]));
  });
});
