import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../../platform/events/event-bus.js";
import {
  RoutineTaskNotStarted,
  RoutineTasks,
  RoutineTaskStandings,
  TaskLeftQueue,
  TaskQueued,
  TaskQueueReasonsChanged,
  TaskService,
  TaskStarted,
  TaskStateChanged,
} from "../../../work/index.js";
import type { RunTaskStanding } from "../../domain/routine-run.js";
import type { Routine } from "../../domain/routine.js";
import {
  RoutineRunTasks,
  type RoutineRunOpened,
  type RoutineRunToOpen,
} from "../../ports/routine-run-tasks.js";

@Injectable()
export class WorkRoutineRunTasks extends RoutineRunTasks {
  constructor(
    private readonly routineTasks: RoutineTasks,
    private readonly tasks: TaskService,
    private readonly standings: RoutineTaskStandings,
    private readonly events: EventBus,
  ) {
    super();
  }

  open({ taskId, number, ranBy }: RoutineRunToOpen, routine: Routine): Promise<RoutineRunOpened> {
    const { confirmation } = routine;
    if (!confirmation) throw new Error(`The Routine ${routine.id} isn't confirmed.`);
    return this.routineTasks.open(
      {
        id: taskId,
        task: {
          title: routine.title,
          projectId: routine.projectId,
          description: routine.description,
          kind: routine.kind,
          priority: routine.priority,
        },
        pipelineId: routine.pipelineId,
        written: {
          plan: { plan: routine.plan, filesToChange: routine.filesToChange },
          definitionOfDone: routine.definitionOfDone,
        },
        autoMode: routine.autoMode,
        run: {
          routineId: routine.id,
          title: routine.title,
          number,
          publishing: routine.publishing,
          usageCap: routine.usageCap,
        },
        confirmedBy: { kind: "user", user: confirmation.by },
      },
      ranBy?.kind === "person" ? { kind: "person", roleKey: ranBy.roleKey } : ranBy,
    );
  }

  async openAmong(
    taskIds: readonly string[],
  ): Promise<{ readonly id: string; readonly title: string } | undefined> {
    const tasks = await this.tasks.findAll(taskIds);
    return tasks.find(({ state }) => state !== "done" && state !== "dropped");
  }

  standingsOf(taskIds: readonly string[]): Promise<readonly RunTaskStanding[]> {
    return this.standings.ofTasks(taskIds);
  }

  lastHandoverNoteOf(taskId: string): Promise<string | undefined> {
    return this.standings.lastHandoverNoteOf(taskId);
  }

  onMoved(tell: (taskId: string) => Promise<void>): void {
    for (const eventClass of [
      TaskStateChanged,
      TaskQueued,
      TaskLeftQueue,
      TaskQueueReasonsChanged,
    ]) {
      this.events.subscribe(eventClass, ({ taskId }) => tell(taskId));
    }
  }

  onStarted(tell: (taskId: string) => Promise<void>): void {
    this.events.subscribe(TaskStarted, ({ taskId }) => tell(taskId));
  }

  onNotStarted(tell: (taskId: string, reasons: readonly string[]) => Promise<void>): void {
    this.events.subscribe(RoutineTaskNotStarted, ({ taskId, reasons }) => tell(taskId, reasons));
  }
}
