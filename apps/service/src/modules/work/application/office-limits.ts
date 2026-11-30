import { BadRequestException, Injectable } from "@nestjs/common";
import { KeyedLocks } from "../../../platform/locks/keyed-locks.js";
import { EventBus } from "../../../platform/events/event-bus.js";
import {
  ArchivePeriodChanged,
  OfficeWideLimitChanged,
  UsageSettingsChanged,
} from "../domain/office-limit-events.js";
import { EngineModels, EngineReferenceLock, type EngineId } from "../../engine/index.js";
import { hasUsageWindows } from "../../engine/index.domain.js";
import {
  engineCapsWithChanges,
  everyEngineCaps,
  measuresWith,
  type EngineCapsChanges,
  type UsageSettings,
} from "../domain/usage-settings.js";
import type { UsageMeasure } from "../domain/usage-estimate.js";
import { WorkSettings } from "../ports/work-settings.js";

/** The lock key of the ticked usage measures, kept as one setting. */
const USAGE_MEASURES_LOCK = "usage-measures";

/** The Office's limits on work as Work enforces them; Settings › Office limits changes them. */
@Injectable()
export class OfficeLimits {
  constructor(
    private readonly settings: WorkSettings,
    private readonly events: EventBus,
    private readonly engines: EngineModels,
    private readonly engineReferences: EngineReferenceLock,
  ) {}

  private readonly measureLocks = new KeyedLocks();

  /** How many Tasks may be started at once across the Office: the desks (spec §2.2). */
  officeWideLimit(): Promise<number> {
    return this.settings.officeWideLimit();
  }

  /**
   * Applies to the next Start. A limit below the Tasks already started stops none of them: nothing
   * new starts until enough end.
   */
  async changeOfficeWideLimit(officeWideLimit: number): Promise<void> {
    await this.settings.changeOfficeWideLimit(officeWideLimit);
    await this.events.publish(new OfficeWideLimitChanged(officeWideLimit));
  }

  /** How many days a Done or Dropped Task stays on the board before it is archived (spec §2.1). */
  archivePeriod(): Promise<number> {
    return this.settings.archivePeriod();
  }

  /** Archives nothing by itself: the next daily run archives by the new period. */
  async changeArchivePeriod(archivePeriod: number): Promise<void> {
    await this.settings.changeArchivePeriod(archivePeriod);
    await this.events.publish(new ArchivePeriodChanged(archivePeriod));
  }

  /** The measures Usage estimates are given in and every engine's caps (spec §2.2). */
  async usageSettings(): Promise<UsageSettings> {
    const { measures, caps } = await this.settings.usageSettings();
    return { measures, caps: everyEngineCaps(caps, await this.engines.engines()) };
  }

  /**
   * Ticks or unticks one measure on the measures as stored, under a lock so two changes to different
   * measures keep both. Applies to the next Start and release.
   */
  async changeUsageMeasure(measure: UsageMeasure, ticked: boolean): Promise<UsageSettings> {
    await this.measureLocks.run(USAGE_MEASURES_LOCK, async () => {
      const stored = await this.settings.usageSettings();
      await this.settings.changeUsageMeasures(measuresWith(stored.measures, measure, ticked));
    });
    return this.publishedUsageSettings();
  }

  /**
   * Changes the caps named of one listed engine, merged onto its caps as stored, under the
   * `EngineReferenceLock` from reading the engines through the write: one removal or save at a time,
   * so a cap is never saved for an engine removed meanwhile. Window caps only where the account has
   * usage windows. Refused with 400, worded for the user and an Agent alike.
   */
  async changeEngineCaps(engineId: EngineId, changes: EngineCapsChanges): Promise<UsageSettings> {
    await this.engineReferences.holding(async () => {
      const engine = (await this.engines.engines()).find(({ id }) => id === engineId);
      if (engine === undefined) {
        throw new BadRequestException(
          `engineId: The engine ${engineId} isn't listed: the engines changed meanwhile.`,
        );
      }
      if (changes.windows !== undefined && !hasUsageWindows(engine)) {
        throw new BadRequestException(
          `windows: ${engine.name} has no usage windows: Window caps are only on an engine whose account has them.`,
        );
      }
      const stored = await this.settings.usageSettings();
      const [caps] = everyEngineCaps(stored.caps, [engine]);
      await this.settings.changeEngineCaps(engineCapsWithChanges(caps!, changes));
    });
    return this.publishedUsageSettings();
  }

  /** The settings now, published after a change's lock is released, for the queue to weigh again. */
  private async publishedUsageSettings(): Promise<UsageSettings> {
    const usageSettings = await this.usageSettings();
    await this.events.publish(new UsageSettingsChanged(usageSettings));
    return usageSettings;
  }
}
