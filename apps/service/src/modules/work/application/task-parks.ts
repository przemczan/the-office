import { Injectable } from "@nestjs/common";

/** Why a Task can't be parked now: what Pipelines' part of its work says; empty when nothing does. */
export type TaskParkRefusals = (taskId: string) => Promise<readonly string[]>;

/**
 * What Pipelines refuses a Park for (a Publish running its Stage), registered by Pipelines as it
 * starts: Pipelines reads Tasks through Work, so Work can't ask it directly (the module template's
 * registry).
 */
@Injectable()
export class TaskParks {
  private lookup: TaskParkRefusals | undefined;

  register(lookup: TaskParkRefusals): void {
    this.lookup = lookup;
  }

  /** Throws when nothing is registered: a Park can't know whether a Publish is running. */
  async refusals(taskId: string): Promise<readonly string[]> {
    if (!this.lookup) throw new Error("No refusals of a Park are registered.");
    return this.lookup(taskId);
  }
}
