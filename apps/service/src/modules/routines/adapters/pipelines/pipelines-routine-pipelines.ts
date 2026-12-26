import { Injectable } from "@nestjs/common";
import { DUTIES, Duties, EngineCascade, RoleCards } from "../../../people/index.js";
import { agentStageWorkers, PipelineLibrary, type StageWorkers } from "../../../pipelines/index.js";
import { EngineUses } from "../../../work/index.js";
import type { RoutineEngine, RoutineStaffing } from "../../domain/routine-problems.js";
import { RoutinePipelines, type StaffedPipeline } from "../../ports/routine-pipelines.js";

/**
 * A Pipeline from Pipelines' library, its Stages' people from People, their engines from the engine
 * cascade in the Project, and each engine's caps and use from Work.
 */
@Injectable()
export class PipelinesRoutinePipelines extends RoutinePipelines {
  constructor(
    private readonly library: PipelineLibrary,
    private readonly duties: Duties,
    private readonly roleCards: RoleCards,
    private readonly cascade: EngineCascade,
    private readonly engineUses: EngineUses,
  ) {
    super();
  }

  async read(projectId: string, pipelineId: string): Promise<StaffedPipeline | undefined> {
    const [read, commands] = await Promise.all([
      this.library.read(pipelineId),
      this.library.commandsNamedBy(pipelineId),
    ]);
    if (!read || !commands) return undefined;
    if (read.projectId !== undefined && read.projectId !== projectId) return undefined;
    return {
      pipeline: { name: read.name, broken: read.broken, commandKeys: commands.keys },
      staffing: await this.staffing(projectId, agentStageWorkers(read.stages)),
    };
  }

  private async staffing(projectId: string, named: StageWorkers): Promise<RoutineStaffing> {
    const [holders, hired] = await Promise.all([this.duties.holders(), this.roleCards.hiredKeys()]);
    const duties = [...named.duties];
    const held = duties.flatMap((duty) => holders.get(duty) ?? []);
    const roles = [...named.roles];
    const working = new Set([...roles.filter((role) => hired.has(role)), ...held]);
    return {
      vacantRoles: roles.filter((role) => !hired.has(role)),
      unheldDuties: duties
        .filter((duty) => !holders.has(duty))
        .map((duty) => DUTIES.find(({ key }) => key === duty)?.label ?? duty),
      engines: await this.enginesOf(projectId, [...working]),
    };
  }

  private async enginesOf(
    projectId: string,
    roleKeys: readonly string[],
  ): Promise<RoutineEngine[]> {
    const places = await Promise.all(
      roleKeys.map((roleKey) => this.cascade.engineFor(roleKey, { projectId })),
    );
    return this.engineUses.of([
      ...new Set(places.flatMap((place) => (place ? [place.engineId] : []))),
    ]);
  }
}
