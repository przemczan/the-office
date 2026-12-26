import type { Experiment } from "../domain/experiment.js";

/** What normal Tasks leave free of desks and run environments (spec 2.21, "Giving way"). */
export abstract class ExperimentRoom {
  /** What it gives way to, by name, such as a Task's title; undefined while there is room for it. */
  abstract takenBy(experiment: Experiment): Promise<string | undefined>;
  /** Told when room may have been taken or freed. */
  abstract onChange(listener: () => void): void;
}
