import type { ExperimentSetup } from "../domain/experiment.js";

/** What of an engine's use holds an Experiment (spec 2.21, "The usage cap"). */
export type UsageHold =
  | {
      readonly kind: "cap";
      /** Such as "Usage cap (50% of the 5-hour window)". */
      readonly words: string;
      readonly until: Date;
      /** When the first of the caps holding it resets, until when a user may let it go on. */
      readonly nextReset: Date;
    }
  | { readonly kind: "used-up"; readonly words: string; readonly until: Date }
  /** Nothing would cap it on its engine. */
  | { readonly kind: "uncapped"; readonly words: string };

export interface UsageWeighing {
  /** Whether its Agent is at work now, rather than about to start or go on. */
  readonly underWay: boolean;
  /** Whether a user let it go on past the caps. */
  readonly pastCaps: boolean;
}

export abstract class ExperimentUsageCaps {
  abstract holdOn(
    engineId: string,
    usageCap: ExperimentSetup["usageCap"],
    weighing: UsageWeighing,
  ): Promise<UsageHold | undefined>;
  /** Told when an engine's use, or a cap on it, may have changed. */
  abstract onChange(listener: () => void): void;
}
