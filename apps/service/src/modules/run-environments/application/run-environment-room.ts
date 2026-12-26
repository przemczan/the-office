import { Injectable } from "@nestjs/common";
import { RunEnvironmentSlots } from "./run-environment-slots.js";

/**
 * Whether a run environment is free under Run environments at once, for an Experiment, which gives
 * way to whoever waits for one (spec §2.21, "Giving way").
 */
@Injectable()
export class RunEnvironmentRoom {
  constructor(private readonly slots: RunEnvironmentSlots) {}

  /**
   * The id of the Task, waiting for a run environment or having one, that `experimentId` gives way
   * to; undefined while there is one for it.
   */
  takenBy(experimentId: string): Promise<string | undefined> {
    return this.slots.takenFrom(experimentId);
  }

  onChange(listener: () => void): void {
    this.slots.onChange(listener);
  }
}
