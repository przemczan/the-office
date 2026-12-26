import type { RoutinePipeline, RoutineStaffing } from "../domain/routine-problems.js";

export interface StaffedPipeline {
  readonly pipeline: RoutinePipeline;
  readonly staffing: RoutineStaffing;
}

/** The Pipelines, with who works their Stages and the engines they run on now. */
export abstract class RoutinePipelines {
  /** Undefined for a Pipeline the Project can't choose, another Project's included. */
  abstract read(projectId: string, pipelineId: string): Promise<StaffedPipeline | undefined>;
}
