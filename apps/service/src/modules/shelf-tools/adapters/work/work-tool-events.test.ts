import { beforeEach, describe, expect, it } from "vitest";
import { EventBus } from "../../../../platform/events/event-bus.js";
import type { DomainEvent } from "../../../../platform/events/domain-event.js";
import {
  AlarmSounded,
  AllClearGiven,
  IdeaCaptured,
  IdeaDropped,
  IdeaShaped,
  IdeaShapedIntoInitiative,
  InitiativeStateChanged,
  TaskCreated,
  TaskLeftQueue,
  TaskQueued,
  TaskReopened,
  TaskStarted,
  TaskStateChanged,
} from "../../../work/index.js";
import type { ToolEvents } from "../../application/tool-events.js";
import type { ToolQuestions } from "../../application/tool-questions.js";
import type { ToolRuns } from "../../application/tool-runs.js";
import type { ToolTokens } from "../../application/tool-tokens.js";
import { WorkToolEvents } from "./work-tool-events.js";

const AT = new Date("2026-12-26T10:00:00.000Z");
const TASK = { kind: "task", id: "task-1" };
const IDEA = { kind: "idea", id: "idea-1" };

type Happened = Parameters<ToolEvents["happened"]>[0];

let bus: EventBus;
let told: Happened[];
let runs: string[];
let counted: string[];

beforeEach(() => {
  bus = new EventBus();
  told = [];
  runs = [];
  counted = [];
  const events: Pick<ToolEvents, "happened"> = {
    happened: (event) => {
      told.push(event);
      return Promise.resolve();
    },
  };
  const toolRuns: Pick<ToolRuns, "alarmSounded" | "wake"> = {
    alarmSounded: (asSoonAsPossible) => void runs.push(asSoonAsPossible ? "stop now" : "let end"),
    wake: () => void runs.push("wake"),
  };
  const questions: Pick<ToolQuestions, "tellEnded"> = {
    tellEnded: () => {
      runs.push("tell the answers");
      return Promise.resolve();
    },
  };
  const count =
    (what: string) =>
    (taskId: string, ...rest: unknown[]): Promise<void> => {
      counted.push([what, taskId, ...rest.filter((each) => typeof each === "boolean")].join(" "));
      return Promise.resolve();
    };
  const tokens: Pick<ToolTokens, "taskQueued" | "taskLeftQueue" | "taskStarted" | "taskEnded"> = {
    taskQueued: count("queued"),
    taskLeftQueue: count("left"),
    taskStarted: count("started"),
    taskEnded: count("ended"),
  };
  new WorkToolEvents(
    bus,
    events as ToolEvents,
    toolRuns as ToolRuns,
    questions as ToolQuestions,
    tokens as ToolTokens,
  ).onModuleInit();
});

describe("what happens in Work, as the tools are told of it", () => {
  it.each<[string, DomainEvent, object]>([
    [
      "a new Task",
      new TaskCreated({ id: "task-1", createdAt: AT } as TaskCreated["task"]),
      { kinds: ["task.created"], record: TASK, at: AT },
    ],
    [
      "a Task's change of state",
      new TaskStateChanged("task-1", "ready", "in-progress"),
      { kinds: ["task.state-changed"], record: TASK, from: "ready", to: "in-progress" },
    ],
    [
      "a Task Done, once for both kinds",
      new TaskStateChanged("task-1", "in-progress", "done"),
      { kinds: ["task.state-changed", "task.done"], record: TASK, to: "done" },
    ],
    [
      "a Task Dropped, once for both kinds",
      new TaskStateChanged("task-1", "ready", "dropped"),
      { kinds: ["task.state-changed", "task.dropped"], record: TASK, to: "dropped" },
    ],
    [
      "an Initiative's change of state",
      new InitiativeStateChanged("initiative-1", "active", "done"),
      {
        kinds: ["initiative.state-changed"],
        record: { kind: "initiative", id: "initiative-1" },
        from: "active",
        to: "done",
      },
    ],
    [
      "a new Idea",
      new IdeaCaptured({ id: "idea-1", capturedAt: AT } as IdeaCaptured["idea"]),
      { kinds: ["idea.captured"], record: IDEA, at: AT },
    ],
    [
      "an Idea shaped into a Task",
      new IdeaShaped("idea-1", "project-1", "task-1", AT),
      { kinds: ["idea.shaped"], record: IDEA, at: AT },
    ],
    [
      "an Idea shaped into an Initiative",
      new IdeaShapedIntoInitiative("idea-1", "initiative-1", AT),
      { kinds: ["idea.shaped"], record: IDEA, at: AT },
    ],
    [
      "a dropped Idea",
      new IdeaDropped("idea-1", AT),
      { kinds: ["idea.dropped"], record: IDEA, at: AT },
    ],
  ])("tells of %s", async (_what, happening, event) => {
    await bus.publish(happening);

    expect(told).toEqual([expect.objectContaining(event)]);
    expect(runs).toEqual([]);
  });

  it("has the runs go by the fire alarm and its all clear", async () => {
    await bus.publish(new AlarmSounded("asap", AT, AT));
    await bus.publish(new AlarmSounded("after-stages", undefined, AT));
    await bus.publish(new AllClearGiven([], [], [], AT));

    expect(runs).toEqual(["stop now", "let end", "wake", "tell the answers"]);
    expect(told).toEqual([]);
  });

  it("has a Task count from its Start or its place in the queue until it ends or is reopened", async () => {
    const at = new TaskStateChanged("task-1", "dropped", "backlog");
    const user = { userId: "user-ann", name: "Ann Lee" };
    for (const event of [
      new TaskQueued("task-1", []),
      new TaskLeftQueue("task-1", "started"),
      new TaskStarted("task-1", "pipeline-1"),
      new TaskLeftQueue("task-2", "taken-out"),
      new TaskStateChanged("task-1", "in-progress", "paused"),
      new TaskStateChanged("task-1", "in-progress", "done"),
      new TaskReopened(
        "task-3",
        "backlog",
        false,
        false,
        undefined,
        undefined,
        user,
        at,
        undefined,
      ),
    ]) {
      await bus.publish(event);
    }

    expect(counted).toEqual([
      "queued task-1",
      "left task-1 true",
      "started task-1",
      "left task-2 false",
      "ended task-1",
      "ended task-3",
    ]);
  });
});
