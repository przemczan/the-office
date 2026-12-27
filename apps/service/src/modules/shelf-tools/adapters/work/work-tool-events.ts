import { Injectable, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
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
  TaskStartedOver,
  TaskStateChanged,
  type TaskState,
} from "../../../work/index.js";
import { ToolEvents } from "../../application/tool-events.js";
import { ToolQuestions } from "../../application/tool-questions.js";
import { ToolRuns } from "../../application/tool-runs.js";
import { ToolTokens } from "../../application/tool-tokens.js";
import type { ToolEventKind } from "../../domain/tool-event.js";

/** The states a Task ends in, each with an event of its own beside `task.state-changed`. */
const ENDS: Readonly<Partial<Record<TaskState, ToolEventKind>>> = {
  done: "task.done",
  dropped: "task.dropped",
};

/**
 * What happens in Work, as the tools are told of it, its fire alarm, as their runs and answers go by
 * it, and the Tasks started in the Threads they started, as their tokens count.
 */
@Injectable()
export class WorkToolEvents implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly events: ToolEvents,
    private readonly runs: ToolRuns,
    private readonly questions: ToolQuestions,
    private readonly tokens: ToolTokens,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(TaskCreated, ({ task, occurredAt: at }) =>
      this.events.happened({
        kinds: ["task.created"],
        record: { kind: "task", id: task.id },
        at,
      }),
    );
    this.bus.subscribe(TaskStateChanged, ({ taskId, from, to, occurredAt: at }) => {
      const ended = ENDS[to];
      return this.events.happened({
        kinds: ["task.state-changed", ...(ended ? [ended] : [])],
        record: { kind: "task", id: taskId },
        at,
        from,
        to,
      });
    });
    this.bus.subscribe(InitiativeStateChanged, ({ initiativeId, from, to, occurredAt: at }) =>
      this.events.happened({
        kinds: ["initiative.state-changed"],
        record: { kind: "initiative", id: initiativeId },
        at,
        from,
        to,
      }),
    );
    this.bus.subscribe(IdeaCaptured, ({ idea, occurredAt }) =>
      this.ideaEvent("idea.captured", idea.id, occurredAt),
    );
    this.bus.subscribe(IdeaShaped, ({ ideaId, occurredAt }) =>
      this.ideaEvent("idea.shaped", ideaId, occurredAt),
    );
    this.bus.subscribe(IdeaShapedIntoInitiative, ({ ideaId, occurredAt }) =>
      this.ideaEvent("idea.shaped", ideaId, occurredAt),
    );
    this.bus.subscribe(IdeaDropped, ({ ideaId, occurredAt }) =>
      this.ideaEvent("idea.dropped", ideaId, occurredAt),
    );
    this.bus.subscribe(AlarmSounded, ({ way }) => this.runs.alarmSounded(way === "asap"));
    this.bus.subscribe(AllClearGiven, () => {
      this.runs.wake();
      return this.questions.tellEnded();
    });
    this.countStartedTasks();
  }

  private countStartedTasks(): void {
    this.bus.subscribe(TaskQueued, ({ taskId, occurredAt }) =>
      this.tokens.taskQueued(taskId, occurredAt),
    );
    this.bus.subscribe(TaskLeftQueue, ({ taskId, why }) =>
      this.tokens.taskLeftQueue(taskId, why === "started"),
    );
    this.bus.subscribe(TaskStarted, ({ taskId, occurredAt }) =>
      this.tokens.taskStarted(taskId, occurredAt),
    );
    this.bus.subscribe(TaskStateChanged, ({ taskId, to, occurredAt }) =>
      ENDS[to] ? this.tokens.taskEnded(taskId, occurredAt) : undefined,
    );
    for (const eventClass of [TaskStartedOver, TaskReopened]) {
      this.bus.subscribe(eventClass, ({ taskId, occurredAt }) =>
        this.tokens.taskEnded(taskId, occurredAt),
      );
    }
  }

  private ideaEvent(kind: ToolEventKind, id: string, at: Date): Promise<void> {
    return this.events.happened({ kinds: [kind], record: { kind: "idea", id }, at });
  }
}
