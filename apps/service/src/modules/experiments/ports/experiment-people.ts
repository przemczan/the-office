import type { ExperimentStaffing } from "../domain/experiment-problems.js";

/** What of an Experiment's set-up decides who makes its tries, and on what. */
export interface ChosenStaff {
  readonly roleKey: string | null;
  readonly engineId: string | null;
}

export type StaffingReader = (
  projectId: string,
  chosen: ChosenStaff,
) => Promise<ExperimentStaffing>;

export abstract class ExperimentPeople {
  /** The key of the Role holding Implements; undefined while nobody does. */
  abstract implementer(): Promise<string | undefined>;
  /** Who fills the Role, and the engine they would run on in the Project: `engineId` when given. */
  abstract staffing(projectId: string, chosen: ChosenStaff): Promise<ExperimentStaffing>;
  /** `staffing` for each of a list, reading what an engine's use is once for them all. */
  abstract staffingForEach(): StaffingReader;
}
