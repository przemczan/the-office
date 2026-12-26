import { Injectable } from "@nestjs/common";
import { UsageWindowsNow } from "../../../engine/index.js";
import { DUTIES, Duties, EngineCascade, RoleCards } from "../../../people/index.js";
import { agentStageWorkers, PipelineLibrary, type StageWorkers } from "../../../pipelines/index.js";
import { DailyCaps, OfficeLimits } from "../../../work/index.js";
import type {
  DailyMeasure,
  RoutineEngine,
  RoutineStaffing,
} from "../../domain/routine-problems.js";
import { RoutinePipelines, type StaffedPipeline } from "../../ports/routine-pipelines.js";

/**
 * A Pipeline from Pipelines' library, its Stages' people from People, their engines from the engine
 * cascade in the Project, and each engine's caps and use from Work and the Engine.
 */
@Injectable()
export class PipelinesRoutinePipelines extends RoutinePipelines {
  constructor(
    private readonly library: PipelineLibrary,
    private readonly duties: Duties,
    private readonly roleCards: RoleCards,
    private readonly cascade: EngineCascade,
    private readonly limits: OfficeLimits,
    private readonly dailyCaps: DailyCaps,
    private readonly windows: UsageWindowsNow,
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
    const names = new Map(
      places.flatMap((place) => (place ? [[place.engineId, place.engineName] as const] : [])),
    );
    if (names.size === 0) return [];
    const [windows, { caps }, { engines: usedToday }] = await Promise.all([
      this.windows.list(),
      this.limits.usageSettings(),
      this.dailyCaps.usageToday([...names.keys()]),
    ]);
    return [...names].map(([engineId, name]) => {
      const now = windows.find((each) => each.engineId === engineId)?.windows;
      if (now && now.state !== "none") {
        const reading = now.state === "read" ? now : undefined;
        return {
          engineId,
          name,
          measure: {
            kind: "usage-windows",
            fiveHour: reading?.fiveHour.percentUsed,
            sevenDay: reading?.sevenDay.percentUsed,
          },
        };
      }
      const cap = caps.find((each) => each.engineId === engineId);
      const used = usedToday.find((each) => each.engineId === engineId);
      return {
        engineId,
        name,
        measure: {
          kind: "daily-cap",
          tokens: dailyMeasure(cap?.dailyTokens, used?.tokens),
          dollars: dailyMeasure(cap?.dailyDollars, used?.dollars),
        },
      };
    });
  }
}

function dailyMeasure(cap: number | undefined, used = 0): DailyMeasure | undefined {
  return cap === undefined ? undefined : { cap, used };
}
