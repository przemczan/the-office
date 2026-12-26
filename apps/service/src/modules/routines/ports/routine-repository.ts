import type { SettingChangedBy } from "../../projects/index.js";
import type { Routine } from "../domain/routine.js";

/** Who made a change and what it did, a phrase that follows them: "added the Routine Updates". */
export interface RoutineChangeRecord {
  readonly by: SettingChangedBy;
  readonly summary: string;
}

/**
 * The Routines. Each write keeps its Project setting change in the same transaction (spec 2.20,
 * "Who may do what").
 */
export abstract class RoutineRepository {
  /** The Project's, by title. */
  abstract listOf(projectId: string): Promise<readonly Routine[]>;
  /** The Routines of every Project that name the Pipeline, by title. */
  abstract namingPipeline(pipelineId: string): Promise<readonly Routine[]>;
  /** Every Project's that are On. */
  abstract listOn(): Promise<readonly Routine[]>;
  abstract find(id: string): Promise<Routine | undefined>;
  abstract add(routine: Routine, record: RoutineChangeRecord): Promise<void>;
  abstract save(routine: Routine, record: RoutineChangeRecord): Promise<void>;
  abstract remove(routine: Routine, record: RoutineChangeRecord): Promise<void>;
}
