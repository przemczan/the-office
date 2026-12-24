import { Injectable, Logger } from "@nestjs/common";
import type { Author } from "../domain/author.js";
import { FIRE_ALARM_ON } from "../domain/fire-alarm.js";
import type { Task } from "../domain/task.js";
import { TaskRefused } from "../domain/task-refused.js";
import { FireAlarmRepository } from "../ports/fire-alarm-repository.js";
import { AttachmentService } from "./attachment-service.js";
import { PlanningService } from "./planning-service.js";
import { TaskService } from "./task-service.js";

/** The Attachment a failed CI run's log is kept as. */
export const CI_LOG_FILE_NAME = "ci-log.txt";

/** A failed CI run's Bug Task to make, its words written by Projects. */
export interface CiFailureTaskOpening {
  /** Chosen before the Task is made, so opening it again never makes a second. */
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  readonly description: string;
  /** The log around the errors, masked and marked as data; null when none could be read. */
  readonly log: string | null;
  /** The Task's own Auto mode, set both ways. */
  readonly autoMode: boolean;
  readonly createdBy: Author;
}

/**
 * Makes a failed CI run's Bug Task whole (spec §2.1.1): the Task, its log and its own Auto mode, then
 * the Planner at work on it. Each step is taken only while it is missing, so a restart in between is
 * finished by opening it again.
 */
@Injectable()
export class CiFailureTaskOpenings {
  private readonly logger = new Logger(CiFailureTaskOpenings.name);

  constructor(
    private readonly tasks: TaskService,
    private readonly attachments: AttachmentService,
    private readonly planning: PlanningService,
    private readonly fireAlarm: FireAlarmRepository,
  ) {}

  /** False while the fire alarm is on, when `open` refuses. */
  async canOpenNow(): Promise<boolean> {
    return !(await this.fireAlarm.read()).on;
  }

  /**
   * Refused while the fire alarm is on, as nothing new starts then. Planning that can't start leaves
   * the Task in Backlog. A Task that has moved on, or was moved back or Dropped, is left as it is.
   */
  async open(opening: CiFailureTaskOpening): Promise<void> {
    const made = await this.tasks.find(opening.id);
    if (made && !(await this.isBeingOpened(made))) return;
    if (!(await this.canOpenNow())) throw new TaskRefused([FIRE_ALARM_ON]);
    if (!made) await this.make(opening);
    await this.attachLog(opening);
    // In Planning it was set already, and the user may have changed it since.
    if (made?.state !== "planning") {
      await this.tasks.setAutoMode(opening.id, opening.autoMode, opening.createdBy);
    }
    await this.startPlanning(opening);
  }

  /** In Backlog having never moved, or in Planning, where its Planner may not have started. */
  private async isBeingOpened({ id, state }: Task): Promise<boolean> {
    if (state === "planning") return true;
    if (state !== "backlog") return false;
    return (await this.tasks.stateChangesOf(id)).every(({ to }) => to === "backlog");
  }

  private async make({ id, projectId, title, description, createdBy }: CiFailureTaskOpening) {
    await this.tasks.create(
      { title, description, projectId, priority: "normal", kind: "bug" },
      createdBy,
      undefined,
      { createdByTheOffice: true },
      id,
    );
  }

  private async attachLog({ id, log, createdBy }: CiFailureTaskOpening): Promise<void> {
    if (log === null) return;
    const owner = { kind: "task", taskId: id } as const;
    const attached = await this.attachments.listOf(owner);
    if (attached.some(({ name }) => name === CI_LOG_FILE_NAME)) return;
    await this.attachments.addFile(
      owner,
      { name: CI_LOG_FILE_NAME, mediaType: "text/plain", content: new TextEncoder().encode(log) },
      createdBy,
    );
  }

  private async startPlanning({ id, createdBy }: CiFailureTaskOpening): Promise<void> {
    try {
      await this.planning.planInItsAutoMode(id, createdBy);
    } catch (error) {
      if (!(error instanceof TaskRefused)) throw error;
      this.logger.warn(`The failed CI run's Task ${id} isn't being planned: ${error.message}`);
    }
  }
}
