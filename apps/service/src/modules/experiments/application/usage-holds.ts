import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { Hold } from "../domain/experiment-hold.js";
import type { TriesProgress } from "../domain/experiment-try.js";
import type { Experiment } from "../domain/experiment.js";
import { ExperimentPeople } from "../ports/experiment-people.js";
import { ExperimentUsageCaps, type UsageHold } from "../ports/experiment-usage-caps.js";

interface CappedExperiment {
  readonly experiment: Experiment;
  readonly progress: Pick<TriesProgress, "capLiftedUntil">;
}

/** What the use of its engine holds an Experiment for now (spec 2.21, "The usage cap"). */
@Injectable()
export class UsageHolds {
  constructor(
    private readonly people: ExperimentPeople,
    private readonly caps: ExperimentUsageCaps,
    private readonly clock: Schedule,
  ) {}

  /** `underWay` while its Agent works, which only a cap passed holds, and not one just reached. */
  async of(
    kept: CappedExperiment,
    { underWay }: { readonly underWay: boolean },
  ): Promise<Hold | undefined> {
    const hold = await this.weighed(kept, { underWay });
    return (
      hold && {
        reason: hold.words,
        until: hold.kind === "uncapped" ? null : hold.until,
        heldFor: hold.kind === "cap" ? "usage-cap" : null,
      }
    );
  }

  /** Until when a user may let it go on past the caps holding it; undefined when none does. */
  async nextResetOf(kept: CappedExperiment): Promise<Date | undefined> {
    const hold = await this.weighed(kept, { underWay: false });
    return hold?.kind === "cap" ? hold.nextReset : undefined;
  }

  private async weighed(
    { experiment, progress }: CappedExperiment,
    { underWay }: { readonly underWay: boolean },
  ): Promise<UsageHold | undefined> {
    const { engine } = await this.people.staffing(experiment.projectId, experiment);
    if (!engine) return undefined;
    const { capLiftedUntil } = progress;
    const pastCaps = capLiftedUntil !== null && capLiftedUntil > this.clock.now();
    return this.caps.holdOn(engine.engineId, experiment.usageCap, { underWay, pastCaps });
  }
}
