import type { FindingTask } from "../domain/routine-finding.js";
import type { RoutineTaskKind } from "../domain/routine.js";

export interface FindingToOpen {
  /** The id its Task is made with. */
  readonly taskId: string;
  readonly projectId: string;
  readonly title: string;
  readonly description: string;
  readonly kind: RoutineTaskKind;
  /** The Task of the run that found it. */
  readonly foundWhileWorkingOn: string;
}

/** The Tasks of Routines' findings, which Work makes. */
export abstract class RoutineFindingTasks {
  /** Makes the finding's Task in Backlog. Throws RoutineRefused when Work refuses it. */
  abstract open(finding: FindingToOpen): Promise<void>;
  /** Those of the Tasks there are, as they stand now. */
  abstract findAll(taskIds: readonly string[]): Promise<readonly FindingTask[]>;
}
