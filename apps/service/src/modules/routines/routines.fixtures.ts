import type { RoutineEngine, RoutineProject, RoutineStaffing } from "./domain/routine-problems.js";
import type { RoutineTaskKind } from "./domain/routine.js";
import { RoutinePipelines, type StaffedPipeline } from "./ports/routine-pipelines.js";
import { RoutineProjects } from "./ports/routine-projects.js";

export const CAPPED_ENGINE: RoutineEngine = {
  engineId: "claude-max",
  name: "Claude Max",
  measure: { kind: "usage-windows", fiveHour: 38, sevenDay: 61 },
};

export const UNCAPPED_ENGINE: RoutineEngine = {
  engineId: "claude-api",
  name: "Claude API",
  measure: { kind: "daily-cap", tokens: undefined, dollars: undefined },
};

/** Projects a test sets, each new Task of theirs on the Pipeline "<kind>-default". */
export class RoutineProjectsStandIn extends RoutineProjects {
  readonly projects = new Map<string, RoutineProject>();

  find(projectId: string): Promise<RoutineProject | undefined> {
    return Promise.resolve(this.projects.get(projectId));
  }

  defaultPipelineFor(_projectId: string, kind: RoutineTaskKind): Promise<string | undefined> {
    return Promise.resolve(`${kind}-default`);
  }
}

/** Pipelines a test sets by id, the same in every Project. */
export class RoutinePipelinesStandIn extends RoutinePipelines {
  readonly pipelines = new Map<string, StaffedPipeline>();

  put(
    id: string,
    {
      name = id,
      broken = [],
      commandKeys = [],
      ...staffing
    }: Partial<StaffedPipeline["pipeline"] & RoutineStaffing> = {},
  ): void {
    this.pipelines.set(id, {
      pipeline: { name, broken, commandKeys },
      staffing: { engines: [CAPPED_ENGINE], vacantRoles: [], unheldDuties: [], ...staffing },
    });
  }

  read(_projectId: string, pipelineId: string): Promise<StaffedPipeline | undefined> {
    return Promise.resolve(this.pipelines.get(pipelineId));
  }
}
