import { Injectable } from "@nestjs/common";
import type { IssueUser } from "../domain/issue-settings.js";

/** The Bug Task a failed CI run is fixed by. */
export interface NewCiFailureTask {
  /** The id the Task is made with, claimed before it, so a try again never makes a second. */
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  /** Markdown, the code host's words in it escaped. */
  readonly description: string;
  /** The log around the errors, masked and marked as data; null when none could be read. */
  readonly log: string | null;
  /** The Task's own Auto mode, set explicitly both ways. */
  readonly autoMode: boolean;
  /** Who switched the setting on, named as the creator The Office made it for. */
  readonly createdBy: IssueUser;
}

/** Where a Task stands, as the next failure of its Workflow is decided by. */
export type CiFailureTaskStanding =
  { readonly state: "open" } | { readonly state: "done" | "dropped"; readonly endedAt: Date };

/** What Work does for a failed CI run's Task. */
export interface CiFailureTaskMaker {
  /** False while no Task can be made, as under the fire alarm, so nothing is read for one in vain. */
  canOpenNow(): Promise<boolean>;
  /**
   * Makes the Task with its id, attaches the log, sets its Auto mode and starts its Planner. Called
   * again for a Task made already, it does what is still missing. Throws when it can't be made now,
   * such as while the fire alarm is on; planning that can't start leaves it in Backlog instead.
   */
  open(task: NewCiFailureTask): Promise<void>;
  /** Undefined when there is no such Task. */
  standingOf(taskId: string): Promise<CiFailureTaskStanding | undefined>;
  /** The Tasks' titles by id; one that is gone is left out. */
  titlesOf(taskIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/**
 * Where a failed CI run's Task is made and read, registered by Work as it starts: Work reads
 * Projects, so Projects can't ask it directly (the module template's registry, as IssueTasks).
 */
@Injectable()
export class CiFailureTasks implements CiFailureTaskMaker {
  private maker: CiFailureTaskMaker | undefined;

  register(maker: CiFailureTaskMaker): void {
    this.maker = maker;
  }

  canOpenNow(): Promise<boolean> {
    return this.registered().canOpenNow();
  }

  open(task: NewCiFailureTask): Promise<void> {
    return this.registered().open(task);
  }

  standingOf(taskId: string): Promise<CiFailureTaskStanding | undefined> {
    return this.registered().standingOf(taskId);
  }

  titlesOf(taskIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return this.registered().titlesOf(taskIds);
  }

  private registered(): CiFailureTaskMaker {
    if (!this.maker) throw new Error("No maker of a failed CI run's Task is registered.");
    return this.maker;
  }
}
