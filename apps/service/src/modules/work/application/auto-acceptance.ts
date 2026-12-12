import { Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  TaskAddedToInitiative,
  TaskAutoModeSet,
  TaskInitiativeAutoModeChanged,
} from "../domain/task-events.js";
import { TaskRefused } from "../domain/task-refused.js";
import { TaskDecisions } from "../ports/task-decisions.js";
import { TaskRepository } from "../ports/task-repository.js";
import { AutoModes } from "./auto-modes.js";
import { PlanningService } from "./planning-service.js";

/**
 * Auto mode reaching a Task already marked planned (spec 2.1.5, "Auto mode"): by its own switch,
 * its Initiative's, or its joining an Initiative in Auto mode, a Task in Planning, marked planned,
 * with no Decision open on it, is accepted at once as `mark_planned` in Auto mode accepts it, and
 * `AutoStarts` then starts it from Ready. One with a Decision open waits for the answer and the
 * Planner's next `mark_planned`; a refusal leaves it in Planning for the user.
 */
@Injectable()
export class AutoAcceptance implements OnModuleInit {
  private readonly logger = new Logger(AutoAcceptance.name);

  constructor(
    private readonly autoModes: AutoModes,
    private readonly tasks: TaskRepository,
    private readonly decisions: TaskDecisions,
    private readonly planning: PlanningService,
    private readonly events: EventBus,
  ) {}

  onModuleInit(): void {
    this.events.subscribe(TaskAutoModeSet, ({ taskId }) => this.acceptPlanned(taskId));
    this.events.subscribe(TaskInitiativeAutoModeChanged, ({ taskId }) =>
      this.acceptPlanned(taskId),
    );
    this.events.subscribe(TaskAddedToInitiative, ({ taskId }) => this.acceptPlanned(taskId));
  }

  /** Accepts the Task when it is in Planning, marked planned, in Auto mode and free of Decisions. */
  private async acceptPlanned(taskId: string): Promise<void> {
    try {
      const task = await this.tasks.find(taskId);
      if (task?.state !== "planning" || !task.markedPlanned) return;
      if (!(await this.autoModes.ofTask(taskId)).on) return;
      if ((await this.decisions.awaitingTheUsersAnswerOn(taskId)) > 0) return;
      await this.planning.acceptInAutoMode(task);
    } catch (error) {
      if (error instanceof TaskRefused) {
        this.logger.warn(`Auto mode couldn't accept Task ${taskId}: ${error.reasons.join(" ")}`);
      } else {
        this.logger.error(`Auto mode couldn't accept Task ${taskId}: ${String(error)}`);
      }
    }
  }
}
