import type { StatsDoneTask } from "../domain/estimates.js";

/** The Usage estimates Work's done Tasks started with; the composition root binds it. */
export abstract class TaskEstimates {
  /** The Tasks that are Done, since `since` when given, archived ones too. */
  abstract doneSince(since: Date | undefined): Promise<readonly StatsDoneTask[]>;
  /** When the Task of the oldest kept estimate started; undefined while none is kept. */
  abstract keptSince(): Promise<Date | undefined>;
}
