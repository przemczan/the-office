import { hasUsageWindows, type Engine, type EngineId } from "../../engine/index.domain.js";
import {
  DEFAULT_USAGE_MEASURES,
  USAGE_MEASURES,
  type UsageMeasure,
  type UsageWindowName,
} from "./usage-estimate.js";

/*
 * Settings › Office limits' Usage (spec §2.2): the measures Usage estimates are given in, and the
 * caps per engine id a Start is weighed against while a cap's measure is ticked.
 */

/** A Window cap until the user changes it: the % of the window a Start may bring it to. */
export const DEFAULT_WINDOW_CAP = 90;

/** A Window cap on each window, in % of it; undefined is off. */
export type WindowCaps = Readonly<Record<UsageWindowName, number | undefined>>;

/**
 * The caps on one engine, each undefined when off. `windows` only on an engine whose account has
 * usage windows (`hasUsageWindows`).
 */
export interface EngineCaps {
  readonly engineId: EngineId;
  readonly windows: WindowCaps | undefined;
  readonly dailyTokens: number | undefined;
  readonly dailyDollars: number | undefined;
}

export interface UsageSettings {
  /** None ticked turns Usage estimates off. */
  readonly measures: readonly UsageMeasure[];
  /** Every engine's, in the engines' order; as kept, only those saved. */
  readonly caps: readonly EngineCaps[];
}

/** An engine's caps until saved: Window caps at 90% where there are windows, Daily caps off. */
export function defaultEngineCaps(engine: Engine): EngineCaps {
  return {
    engineId: engine.id,
    windows: hasUsageWindows(engine)
      ? { fiveHour: DEFAULT_WINDOW_CAP, sevenDay: DEFAULT_WINDOW_CAP }
      : undefined,
    dailyTokens: undefined,
    dailyDollars: undefined,
  };
}

/** The settings until saved: the default measures, and no caps saved. */
export const DEFAULT_USAGE_SETTINGS: UsageSettings = {
  measures: DEFAULT_USAGE_MEASURES,
  caps: [],
};

/** The ticked measures with `measure` ticked or unticked, in the measures' order. */
export function measuresWith(
  stored: readonly UsageMeasure[],
  measure: UsageMeasure,
  ticked: boolean,
): readonly UsageMeasure[] {
  return USAGE_MEASURES.filter((each) => (each === measure ? ticked : stored.includes(each)));
}

/** The caps to change on one engine: one left out stays, null turns a cap off. */
export interface EngineCapsChanges {
  readonly windows?:
    | {
        readonly fiveHour?: number | null | undefined;
        readonly sevenDay?: number | null | undefined;
      }
    | undefined;
  readonly dailyTokens?: number | null | undefined;
  readonly dailyDollars?: number | null | undefined;
}

/** A cap as changed: left out stays as it was, null turns it off. */
function changed<Cap>(change: Cap | null | undefined, kept: Cap | undefined): Cap | undefined {
  return change === undefined ? kept : (change ?? undefined);
}

/** `caps` with the changes made: only the caps named change, and the rest stay as they are. */
export function engineCapsWithChanges(caps: EngineCaps, changes: EngineCapsChanges): EngineCaps {
  return {
    engineId: caps.engineId,
    windows:
      changes.windows === undefined
        ? caps.windows
        : {
            fiveHour: changed(changes.windows.fiveHour, caps.windows?.fiveHour),
            sevenDay: changed(changes.windows.sevenDay, caps.windows?.sevenDay),
          },
    dailyTokens: changed(changes.dailyTokens, caps.dailyTokens),
    dailyDollars: changed(changes.dailyDollars, caps.dailyDollars),
  };
}

/**
 * Every engine's caps, in their order: as saved, Window caps only where there are windows, or at
 * their default. A removed engine's are left out.
 */
export function everyEngineCaps(
  saved: readonly EngineCaps[],
  engines: readonly Engine[],
): readonly EngineCaps[] {
  return engines.map((engine) => {
    const caps = saved.find(({ engineId }) => engineId === engine.id);
    if (caps === undefined) return defaultEngineCaps(engine);
    return { ...caps, windows: hasUsageWindows(engine) ? caps.windows : undefined };
  });
}
