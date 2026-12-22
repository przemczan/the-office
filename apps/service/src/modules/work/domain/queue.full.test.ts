import { describe, expect, it } from "vitest";
import type { Task } from "./task.js";
import { TaskQueued } from "./queue-events.js";
import {
  moveInQueue,
  moveUpInQueue,
  putBlockersFirst,
  queueOrder,
  releaseQueue,
  startOrQueue,
  type QueuedTask,
} from "./queue.js";
import { TaskRefused } from "./task-refused.js";
import type { StartConditions } from "./task-start.js";
import { nextMidnight } from "./cap-waits.js";
import {
  heldByOtherWork,
  reasonsOf,
  shortReasonsOf,
  usageShortReasonsOf,
  type Wait,
} from "./wait.js";
import { ANN_LEE, aTask, NO_USAGE_AT_START } from "./work.fixtures.js";
import { NO_STAND_INS } from "./stand-ins-at-start.js";

const NOW = new Date("2026-10-29T09:00:00.000Z");
const NO_CHOICE = { now: NOW, onOverlap: undefined, blockers: new Map(), by: ANN_LEE };

/** A Project limit high enough that only the tests about it reach it. */
const ROOMY_PROJECT = { name: "Admin panel", projectLimit: 12 };

function conditionsFor(role: string, taskLimit = 1, officeWideLimit = 3): StartConditions {
  return {
    stages: [{ name: "Implement", role }, { name: "Tests" }],
    person: { name: `The ${role}`, taskLimit },
    officeWideLimit,
    project: ROOMY_PROJECT,
    usage: NO_USAGE_AT_START,
    standIns: NO_STAND_INS,
    scheduledExitWait: undefined,
  };
}

const developer = conditionsFor("developer");
const developerFor = (): StartConditions => developer;

function ready(id: string, fields: Partial<Task> = {}): Task {
  return aTask({ id, title: `Task ${id}`, state: "ready", ...fields });
}

function started(id: string, personRole: string, fields: Partial<Task> = {}): Task {
  return aTask({ id, title: `Task ${id}`, state: "in-progress", personRole, ...fields });
}

function queued(
  taskId: string,
  place: number,
  waits: readonly Wait[] = [],
  behind: readonly string[] = [],
): QueuedTask {
  return {
    taskId,
    place,
    queuedAt: NOW,
    queuedBy: ANN_LEE,
    reasons: reasonsOf(waits),
    shortReasons: shortReasonsOf(waits),
    usageShortReasons: usageShortReasonsOf(waits),
    heldByOtherWork: heldByOtherWork(waits),
    behind,
  };
}

const blocker = aTask({ id: "b", title: "Queue schema", state: "ready" });
const BLOCKED: Wait = {
  reason: 'Blocked by "Queue schema", which must be Done first.',
  short: "Blocked",
  otherWork: true,
};
const AT_TASK_LIMIT: Wait = {
  reason: "The developer is at the Task limit (1).",
  short: "The developer's Task limit reached (1)",
};

describe("startOrQueue", () => {
  it("keeps a queued Task's place when Start is asked again, announcing nothing", () => {
    const held = {
      startedTasks: [started("x", "developer")],
      blockers: [],
      fireAlarmOn: false,
      initiativePaused: false,
      initiativeWaits: [],
    };

    const starting = startOrQueue(
      ready("a"),
      developer,
      held,
      [queued("a", 2), queued("b", 3)],
      NO_CHOICE,
    );

    expect(starting).toEqual({
      kind: "queued",
      queued: queued("a", 2, [AT_TASK_LIMIT]),
      replaced: [],
    });
  });
});

describe("startOrQueue with an Overlap", () => {
  const overlapping = started("x", "reviewer", { title: "Login", filesToChange: ["src/auth"] });
  const held = {
    startedTasks: [overlapping],
    blockers: [],
    fireAlarmOn: false,
    initiativePaused: false,
    initiativeWaits: [],
  };
  const task = ready("a", { filesToChange: ["src/auth/login.ts"] });
  const BEHIND_LOGIN: Wait = {
    reason: 'Queued behind "Login" until it is Done, Dropped or Parked.',
    short: 'Behind "Login"',
    otherWork: true as const,
  };

  it("refuses until the user chooses, naming the Task", () => {
    expect(() => startOrQueue(task, developer, held, [], NO_CHOICE)).toThrow(
      new TaskRefused([
        '"Login" is in progress and expects to change some of the same files: start anyway, or queue behind it.',
      ]),
    );
  });

  it("starts anyway when the user says so", () => {
    const starting = startOrQueue(task, developer, held, [], {
      now: NOW,
      onOverlap: "start-anyway",
      blockers: new Map(),
      by: ANN_LEE,
    });

    expect(starting.kind).toBe("started");
  });

  it("queues behind the overlapping Task, though a desk is free", () => {
    const starting = startOrQueue(task, developer, held, [queued("q", 1)], {
      now: NOW,
      onOverlap: "queue-behind",
      blockers: new Map(),
      by: ANN_LEE,
    });

    expect(starting).toEqual({
      kind: "queued",
      replaced: [],
      queued: queued("a", 2, [BEHIND_LOGIN], ["x"]),
      event: expect.any(TaskQueued) as TaskQueued,
    });
  });

  it("queues a blocked Task behind the overlapping Task too, for both to end", () => {
    const blocked = { ...held, blockers: [blocker] };

    const starting = startOrQueue(task, developer, blocked, [], {
      now: NOW,
      onOverlap: "queue-behind",
      blockers: new Map(),
      by: ANN_LEE,
    });

    expect(starting).toMatchObject({
      kind: "queued",
      queued: {
        reasons: [BLOCKED.reason, BEHIND_LOGIN.reason],
        shortReasons: [BLOCKED.short, BEHIND_LOGIN.short],
        behind: ["x"],
      },
    });
  });

  it("never starts a blocked Task, though the user says to start anyway", () => {
    const blocked = { ...held, blockers: [blocker] };

    const starting = startOrQueue(task, developer, blocked, [], {
      now: NOW,
      onOverlap: "start-anyway",
      blockers: new Map(),
      by: ANN_LEE,
    });

    expect(starting).toMatchObject({
      kind: "queued",
      queued: { reasons: [BLOCKED.reason], behind: [] },
    });
  });

  it("is released once the Task it is behind is Done or Dropped, and not before", () => {
    const queue = [queued("a", 1, [BEHIND_LOGIN], ["x"])];

    const waiting = releaseQueue(queue, alarmOff([overlapping, task]), developerFor);
    const done = releaseQueue(
      queue,
      alarmOff([{ ...overlapping, state: "done" }, task]),
      developerFor,
    );
    const dropped = releaseQueue(
      queue,
      alarmOff([{ ...overlapping, state: "dropped" }, task]),
      developerFor,
    );

    expect(waiting.waiting).toEqual(queue);
    expect(done.started.map(({ task: { id } }) => id)).toEqual(["a"]);
    expect(dropped.started.map(({ task: { id } }) => id)).toEqual(["a"]);
  });

  it("is released once the Task it is behind is Parked, which holds no desk", () => {
    const queue = [queued("a", 1, [BEHIND_LOGIN], ["x"])];

    const release = releaseQueue(
      queue,
      alarmOff([{ ...overlapping, state: "parked" }, task]),
      developerFor,
    );

    expect(release.started.map(({ task: { id } }) => id)).toEqual(["a"]);
    expect(release.waiting).toEqual([]);
  });

  it("stays queued behind a Task Waiting on you or Paused", () => {
    const queue = [queued("a", 1, [BEHIND_LOGIN], ["x"])];

    for (const state of ["waiting-on-you", "paused"] as const) {
      const release = releaseQueue(
        queue,
        alarmOff([{ ...overlapping, state }, task]),
        developerFor,
      );

      expect(release.started).toEqual([]);
      expect(release.waiting).toEqual(queue);
    }
  });

  it("starts without asking about a Parked Task that expects to change the same files", () => {
    const parked = { ...held, startedTasks: [{ ...overlapping, state: "parked" as const }] };

    const starting = startOrQueue(task, developer, parked, [], NO_CHOICE);

    expect(starting.kind).toBe("started");
  });
});

/** What a release holds while the fire alarm is off. */
function alarmOff(tasks: readonly Task[]): Parameters<typeof releaseQueue>[1] {
  return { tasks, fireAlarmOn: false, pausedInitiativeIds: new Set(), initiativeWaits: new Map() };
}

describe("releaseQueue", () => {
  const conditions = new Map([
    ["a", developer],
    ["b", developer],
    ["c", conditionsFor("reviewer")],
  ]);

  it("lets a Task whose person is free start past one waiting for a busy person", () => {
    const tasks = [started("x", "developer"), ready("a"), ready("c")];

    const release = releaseQueue([queued("a", 1), queued("c", 2)], alarmOff(tasks), (id) =>
      conditions.get(id),
    );

    expect(release.started.map(({ task }) => task.id)).toEqual(["c"]);
    expect(release.waiting.map(({ taskId }) => taskId)).toEqual(["a"]);
  });

  it("starts another Project's Task past one its Project limit holds", () => {
    const projectA = { ...conditionsFor("developer", 3), project: { name: "A", projectLimit: 1 } };
    const projectB = { ...conditionsFor("developer", 3), project: { name: "B", projectLimit: 1 } };
    const tasks = [
      started("x", "developer", { projectId: "a" }),
      ready("a", { projectId: "a" }),
      ready("b", { projectId: "b" }),
    ];

    const release = releaseQueue([queued("a", 1), queued("b", 2)], alarmOff(tasks), (id) =>
      id === "a" ? projectA : projectB,
    );

    expect(release.started.map(({ task }) => task.id)).toEqual(["b"]);
    expect(release.waiting).toEqual([
      queued("a", 1, [
        {
          reason: "The Project limit is reached: 1 of A's Tasks is started.",
          short: "Project limit reached (1)",
        },
      ]),
    ]);
  });

  it("takes out a Task whose turn meets a refusal, with the reasons", () => {
    const vacant = { ...developer, person: undefined };

    const release = releaseQueue([queued("a", 1)], alarmOff([ready("a")]), () => vacant);

    expect(release.refused).toEqual([
      {
        taskId: "a",
        refusals: ["Nobody fills the Role Implement needs: hire a person for it on People first."],
      },
    ]);
    expect(release.started).toEqual([]);
  });

  it("keeps a blocked Task waiting, reading its blockers from the Task itself", () => {
    const tasks = [ready("a", { blockedBy: ["b"] }), { ...blocker, state: "backlog" as const }];

    const release = releaseQueue([queued("a", 1)], alarmOff(tasks), (id) => conditions.get(id));

    expect(release.waiting).toEqual([queued("a", 1, [BLOCKED])]);
    expect(release.started).toEqual([]);
    expect(release.refused).toEqual([]);
  });

  it.each(["done", "dropped"] as const)("starts a Task once its blocker is %s", (state) => {
    const tasks = [ready("a", { blockedBy: ["b"] }), { ...blocker, state }];

    const release = releaseQueue([queued("a", 1, [BLOCKED])], alarmOff(tasks), (id) =>
      conditions.get(id),
    );

    expect(release.started.map(({ task }) => task.id)).toEqual(["a"]);
  });

  it("holds a Task free of its blockers for a limit, its reasons changed", () => {
    const tasks = [started("x", "developer"), ready("a", { blockedBy: ["b"] }), blocker];
    const free = [started("x", "developer"), ready("a"), blocker];

    const same = releaseQueue([queued("a", 1, [BLOCKED, AT_TASK_LIMIT])], alarmOff(tasks), (id) =>
      conditions.get(id),
    );
    const changed = releaseQueue([queued("a", 1, [BLOCKED, AT_TASK_LIMIT])], alarmOff(free), (id) =>
      conditions.get(id),
    );

    expect(same.reasonsChanged).toEqual([]);
    expect(changed.waiting).toEqual([queued("a", 1, [AT_TASK_LIMIT])]);
    expect(changed.reasonsChanged).toEqual(["a"]);
  });

  it("takes out a Task that is no longer Ready", () => {
    const release = releaseQueue(
      [queued("a", 1)],
      alarmOff([aTask({ id: "a", state: "planning" })]),
      (id) => conditions.get(id),
    );

    expect(release.refused.map(({ taskId }) => taskId)).toEqual(["a"]);
  });

  it("weighs each Task it starts against the windows of those after it, on the same reading", () => {
    const resetsAt = new Date(NOW.getTime() + 3 * 60 * 60 * 1000);
    const onTheReading: StartConditions = {
      ...conditionsFor("developer", 2),
      usage: {
        ...NO_USAGE_AT_START,
        now: NOW,
        measures: ["fiveHourWindow"],
        estimate: [
          { engineId: "claude-code", tokens: 1000, windows: { fiveHour: 6, sevenDay: 1 }, cost: 1 },
        ],
        windows: [
          {
            engineId: "claude-code",
            caps: { fiveHour: 90, sevenDay: 90 },
            reading: {
              readAt: NOW,
              fiveHour: { percentUsed: 80, resetsAt },
              sevenDay: { percentUsed: 10, resetsAt },
            },
            startedSinceReading: { fiveHour: 0, sevenDay: 0 },
          },
        ],
        daily: [],
      },
    };

    const release = releaseQueue(
      [queued("a", 1), queued("b", 2)],
      alarmOff([ready("a"), ready("b")]),
      () => onTheReading,
    );

    expect(release.started.map(({ task }) => task.id)).toEqual(["a"]);
    expect(release.waiting.map(({ reasons }) => reasons)).toEqual([
      [expect.stringContaining("80% used, 6% expected of the Tasks started since it was read")],
    ]);
    expect(release.waiting.map(({ shortReasons }) => shortReasons)).toEqual([
      [expect.stringMatching(/^5-hour window cap \(90%\) · resets /)],
    ]);
    expect(release.capResets).toEqual([resetsAt]);
  });

  it("weighs each Task it starts against the Daily caps of those after it, as in progress", () => {
    const today: StartConditions = {
      ...conditionsFor("developer", 2),
      usage: {
        ...NO_USAGE_AT_START,
        now: NOW,
        measures: ["tokens"],
        estimate: [
          { engineId: "claude-code", tokens: 1000, windows: { fiveHour: 6, sevenDay: 1 }, cost: 1 },
        ],
        windows: [],
        daily: [
          {
            engineId: "claude-code",
            caps: { tokens: 10_000, dollars: undefined },
            today: { tokens: 8000, dollars: 8 },
            inProgress: { tokens: 500, dollars: 0.5 },
          },
        ],
      },
    };

    const release = releaseQueue(
      [queued("a", 1), queued("b", 2)],
      alarmOff([ready("a"), ready("b")]),
      () => today,
    );

    expect(release.started.map(({ task }) => task.id)).toEqual(["a"]);
    expect(release.waiting.map(({ reasons }) => reasons)).toEqual([
      [expect.stringContaining("8,000 tokens used today, 1,500 tokens left of the estimates")],
    ]);
    expect(release.capResets).toEqual([nextMidnight(NOW)]);
  });

  it("leaves waiting a Task queued after its conditions were read", () => {
    const release = releaseQueue([queued("d", 1)], alarmOff([ready("d")]), (id) =>
      conditions.get(id),
    );

    expect(release.waiting).toEqual([queued("d", 1)]);
  });
});

function placesOf(replaced: readonly QueuedTask[]): Record<string, number> {
  return Object.fromEntries(replaced.map(({ taskId, place }) => [taskId, place]));
}

describe("moving in the queue", () => {
  const queue = [queued("c", 7), queued("a", 2), queued("b", 5)];

  it("orders the queue by place", () => {
    expect(queueOrder(queue).map(({ taskId }) => taskId)).toEqual(["a", "b", "c"]);
  });

  it("numbers the places from 1 as the order changes", () => {
    const { replaced } = moveUpInQueue(queue, new Map(), "c");

    expect(placesOf(replaced)).toEqual({ a: 1, c: 2, b: 3 });
  });

  it("gives no Task another place when the order stays", () => {
    const { replaced, stayedWith } = moveInQueue(queue, new Map([["b", ["a"]]]), ["b"], {
      before: "a",
    });

    expect(replaced).toEqual([]);
    expect(stayedWith).toEqual([{ taskId: "a", as: "blocker" }]);
  });

  it("puts a blocker saved below its waiting Task above it", () => {
    const { replaced } = putBlockersFirst(queue, new Map([["a", ["c"]]]));

    expect(placesOf(replaced)).toEqual({ c: 1, b: 3 });
  });
});

describe("startOrQueue in a queue with a Task waiting for it", () => {
  it("joins just above the first Task waiting for it, giving the others their new places", () => {
    const held = {
      startedTasks: [started("x", "developer")],
      blockers: [],
      fireAlarmOn: false,
      initiativePaused: false,
      initiativeWaits: [],
    };

    const starting = startOrQueue(
      ready("new"),
      developer,
      held,
      [queued("a", 1), queued("b", 2), queued("c", 3)],
      { ...NO_CHOICE, blockers: new Map([["b", ["new"]]]) },
    );

    expect(starting.kind === "queued" && starting.queued.place).toBe(2);
    expect(
      starting.kind === "queued" && starting.replaced.map(({ taskId, place }) => [taskId, place]),
    ).toEqual([
      ["b", 3],
      ["c", 4],
    ]);
  });
});
