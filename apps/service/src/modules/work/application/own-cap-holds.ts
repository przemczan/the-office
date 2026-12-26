import { Injectable } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  DayUsageCounted,
  EngineModels,
  hasUsageWindows,
  UsageWindowReset,
  UsageWindowsRead,
  UsageWindowUsedUp,
  usageWindowWords,
  type EngineId,
} from "../../engine/index.js";
import {
  ownCapAtStart,
  weighedCaps,
  type DailyCapsAtStart,
  type OwnCapPercentages,
} from "../domain/cap-waits.js";
import { UsageSettingsChanged } from "../domain/office-limit-events.js";
import { capHold, MEASURED, type OwnCapHold, type WordedCap } from "../domain/own-cap-hold.js";
import { STATES_A_START_WEIGHS } from "../domain/task-states.js";
import type { WindowCaps } from "../domain/usage-settings.js";
import { AccountWindows } from "../ports/account-windows.js";
import { TaskRepository } from "../ports/task-repository.js";
import { DailyCaps } from "./daily-caps.js";
import { OfficeLimits } from "./office-limits.js";
import { StartsSinceReading } from "./starts-since-reading.js";
import { UsageEstimates } from "./usage-estimates.js";

export interface OwnCapWeighing {
  /** Whether it is at work now, rather than about to start or go on. */
  readonly underWay: boolean;
  /** Whether a user let it go on past the caps, its own and the engine's; a used-up window stays. */
  readonly pastCaps: boolean;
}

/**
 * Whether a usage cap of an Experiment's own, or its engine's caps, hold it now, counted as a
 * Routine's cap is (spec §2.21, "The usage cap"). The engine's own caps count by the measures ticked.
 */
@Injectable()
export class OwnCapHolds {
  constructor(
    private readonly engines: EngineModels,
    private readonly limits: OfficeLimits,
    private readonly tasks: TaskRepository,
    private readonly estimates: UsageEstimates,
    private readonly dailyCaps: DailyCaps,
    private readonly windows: AccountWindows,
    private readonly startsSinceReading: StartsSinceReading,
    private readonly schedule: Schedule,
    private readonly events: EventBus,
  ) {}

  /** Undefined while nothing holds it; an engine no longer listed holds nothing here. */
  async holdOn(
    engineId: EngineId,
    percentages: OwnCapPercentages,
    { underWay, pastCaps }: OwnCapWeighing,
  ): Promise<OwnCapHold | undefined> {
    const engine = (await this.engines.engines()).find(({ id }) => id === engineId);
    if (!engine) return undefined;
    const now = this.schedule.now();
    const usedUp = this.windows.usedUpUntil(engineId);
    if (usedUp && usedUp.until > now) {
      const words = `Usage window used up (${usageWindowWords(usedUp.window)})`;
      return { kind: "used-up", words, until: usedUp.until };
    }
    if (pastCaps) return undefined;

    const { measures, caps } = await this.limits.usageSettings();
    const engineCaps = caps.filter((each) => each.engineId === engineId);
    const daily = await this.dailyOf(engineCaps);
    const windowsUnder = (id: EngineId, windowCaps: WindowCaps) =>
      this.startsSinceReading.windowsUnder(id, windowCaps, this.windows.of(id));
    const hasWindows = hasUsageWindows(engine);
    const own = ownCapAtStart(percentages, [{ engineId, hasWindows }], daily, windowsUnder);
    if (own.uncappedEngines.length > 0) {
      const words = `${engine.name} has no usage windows and no Daily cap, so nothing would cap it`;
      return { kind: "uncapped", words };
    }
    const windowCaps = engineCaps.flatMap(({ windows }) => windows ?? []);
    const engines = {
      windows: hasWindows ? windowCaps.map((each) => windowsUnder(engineId, each)) : [],
      daily,
    };
    const worded: WordedCap[] = [
      ...weighedCaps(own, now).map((weighed) => ({
        ...weighed,
        words: `Usage cap (${ownPercent(percentages, weighed.of)}% of the ${MEASURED[weighed.of]})`,
      })),
      ...weighedCaps(engines, now)
        .filter(({ of }) => measures.includes(of))
        .map((weighed) => ({ ...weighed, words: `${engine.name}'s ${engineCapWords(weighed)}` })),
    ];
    return capHold(worded, { underWay });
  }

  /** Told when the use of an engine, or a cap on it, may have changed. */
  onChange(listener: () => void): void {
    this.events.subscribe(UsageWindowsRead, () => listener());
    this.events.subscribe(UsageWindowUsedUp, () => listener());
    this.events.subscribe(UsageWindowReset, () => listener());
    this.events.subscribe(DayUsageCounted, () => listener());
    this.events.subscribe(UsageSettingsChanged, () => listener());
  }

  private async dailyOf(
    engineCaps: Parameters<DailyCaps["of"]>[0],
  ): Promise<readonly DailyCapsAtStart[]> {
    const weighed = await this.tasks.summariesIn(STATES_A_START_WEIGHS);
    const estimateOf = await this.estimates.estimatorAtStart(weighed);
    return this.dailyCaps.of(engineCaps, weighed, estimateOf);
  }
}

function ownPercent(
  { fiveHour, sevenDay, dailyCap }: OwnCapPercentages,
  of: WordedCap["of"],
): number {
  if (of === "fiveHourWindow") return fiveHour;
  return of === "sevenDayWindow" ? sevenDay : dailyCap;
}

function engineCapWords({ of, cap }: Pick<WordedCap, "of" | "cap">): string {
  if (of === "tokens") return `Daily cap (${Math.round(cap).toLocaleString("en-US")} tokens)`;
  if (of === "cost") return `Daily cap ($${cap.toFixed(2)})`;
  return `${MEASURED[of]} cap (${cap}%)`;
}
