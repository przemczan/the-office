import { Injectable } from "@nestjs/common";
import { UsageWindowsNow, type EngineId } from "../../engine/index.js";
import { DailyCaps } from "./daily-caps.js";
import { OfficeLimits } from "./office-limits.js";

/** One Daily cap of an engine with today's use, in tokens or in dollars. */
export interface DailyCapUse {
  readonly cap: number;
  readonly used: number;
}

/** An engine by the measure that caps work on it, with its use now. */
export interface EngineUse {
  readonly engineId: EngineId;
  readonly name: string;
  readonly measure:
    | {
        readonly kind: "usage-windows";
        /** In %; undefined while it isn't read yet. */
        readonly fiveHour: number | undefined;
        readonly sevenDay: number | undefined;
      }
    | {
        readonly kind: "daily-cap";
        /** Undefined where no Daily cap is set. */
        readonly tokens: DailyCapUse | undefined;
        readonly dollars: DailyCapUse | undefined;
      };
}

/** What a usage cap of a Routine's or an Experiment's own is measured against (spec §2.20, "Usage cap"). */
@Injectable()
export class EngineUses {
  constructor(
    private readonly windows: UsageWindowsNow,
    private readonly limits: OfficeLimits,
    private readonly dailyCaps: DailyCaps,
  ) {}

  /** The use now of each listed engine among `engineIds`, in their order. */
  async of(engineIds: readonly EngineId[]): Promise<EngineUse[]> {
    if (engineIds.length === 0) return [];
    const [engines, { caps }, { engines: usedToday }] = await Promise.all([
      this.windows.list(),
      this.limits.usageSettings(),
      this.dailyCaps.usageToday(engineIds),
    ]);
    return engineIds.flatMap((engineId): EngineUse[] => {
      const engine = engines.find((each) => each.engineId === engineId);
      if (!engine) return [];
      const { name, windows } = engine;
      if (windows.state !== "none") {
        const reading = windows.state === "read" ? windows : undefined;
        return [
          {
            engineId,
            name,
            measure: {
              kind: "usage-windows",
              fiveHour: reading?.fiveHour.percentUsed,
              sevenDay: reading?.sevenDay.percentUsed,
            },
          },
        ];
      }
      const cap = caps.find((each) => each.engineId === engineId);
      const used = usedToday.find((each) => each.engineId === engineId);
      return [
        {
          engineId,
          name,
          measure: {
            kind: "daily-cap",
            tokens: dailyCapUse(cap?.dailyTokens, used?.tokens),
            dollars: dailyCapUse(cap?.dailyDollars, used?.dollars),
          },
        },
      ];
    });
  }
}

function dailyCapUse(cap: number | undefined, used = 0): DailyCapUse | undefined {
  return cap === undefined ? undefined : { cap, used };
}
