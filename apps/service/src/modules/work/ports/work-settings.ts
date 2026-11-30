import type { EngineId } from "../../engine/index.js";
import type { UsageMeasure } from "../domain/usage-estimate.js";
import type { EngineCaps, UsageSettings } from "../domain/usage-settings.js";

/** The Office settings Work's rules read; Settings edits them. */
export abstract class WorkSettings {
  /** How many Tasks may be started at once across The Office. */
  abstract officeWideLimit(): Promise<number>;

  abstract changeOfficeWideLimit(officeWideLimit: number): Promise<void>;

  /** How many days a finished or restored Task stays on the board before it is archived. */
  abstract archivePeriod(): Promise<number>;

  abstract changeArchivePeriod(archivePeriod: number): Promise<void>;

  /** Whether Make a plan starts in auto mode: the user's last choice, off until first made. */
  abstract autoMode(): Promise<boolean>;

  abstract changeAutoMode(autoMode: boolean): Promise<void>;

  /** The ticked measures and every engine id's caps. */
  abstract usageSettings(): Promise<UsageSettings>;

  /** Keeps `measures` as the ticked ones. */
  abstract changeUsageMeasures(measures: readonly UsageMeasure[]): Promise<void>;

  /** Keeps `caps` as the engine's caps, the other engines' as they are. */
  abstract changeEngineCaps(caps: EngineCaps): Promise<void>;

  /** Forgets the caps saved for `engineId`, so an engine taking the id answers the defaults. */
  abstract forgetEngineCaps(engineId: EngineId): Promise<void>;
}
