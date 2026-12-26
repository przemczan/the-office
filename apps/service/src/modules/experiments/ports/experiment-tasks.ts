import type { SetUpBy } from "../domain/experiment.js";
import type { TaskOfTry } from "../domain/try-task.js";

export interface TaskToMake {
  readonly id: string;
  readonly projectId: string;
  readonly title: string;
  readonly description: string;
  readonly experiment: { readonly id: string; readonly title: string };
  /** The try's number. */
  readonly number: number;
  readonly by: SetUpBy;
}

/** The Tasks made from Experiments' tries, which Work keeps. */
export abstract class ExperimentTasks {
  /** Throws ExperimentRefused for a Task that can't be, such as one with no title. */
  abstract make(task: TaskToMake): Promise<TaskOfTry>;
  /** Archived ones too, in no particular order. */
  abstract of(experimentId: string): Promise<readonly TaskOfTry[]>;
  /** The Experiment is removed: its Tasks stay, with its title and no link. */
  abstract forget(experimentId: string): Promise<void>;
}
