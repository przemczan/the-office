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
  TaskStateChanged,
  type TaskState,
} from "../../../work/index.js";
import { ToolEvents } from "../../application/tool-events.js";
import { ToolRuns } from "../../application/tool-runs.js";
import type { ToolEventKind } from "../../domain/tool-event.js";

/** The states a Task ends in, each with an event of its own beside `task.state-changed`. */
const ENDS: Readonly<Partial<Record<TaskState, ToolEventKind>>> = {
  done: "task.done",
  dropped: "task.dropped",
};

/** What happens in Work, as the tools are told of it, and its fire alarm, as their runs go by it. */
@Injectable()
export class WorkToolEvents implements OnModuleInit {
  constructor(
    private readonly bus: EventBus,
    private readonly events: ToolEvents,
    private readonly runs: ToolRuns,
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
    this.bus.subscribe(AllClearGiven, () => this.runs.wake());
  }

  private ideaEvent(kind: ToolEventKind, id: string, at: Date): Promise<void> {
    return this.events.happened({ kinds: [kind], record: { kind: "idea", id }, at });
  }
}
