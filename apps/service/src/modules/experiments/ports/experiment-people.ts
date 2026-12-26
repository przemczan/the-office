import type { ExperimentStaffing } from "../domain/experiment-problems.js";

export abstract class ExperimentPeople {
  /** The key of the Role holding Implements; undefined while nobody does. */
  abstract implementer(): Promise<string | undefined>;
  /** Who fills the Role, and the engine they would run on in the Project: `engineId` when given. */
  abstract staffing(
    projectId: string,
    chosen: { readonly roleKey: string | null; readonly engineId: string | null },
  ): Promise<ExperimentStaffing>;
}
