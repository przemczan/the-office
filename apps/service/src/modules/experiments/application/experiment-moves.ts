import { Injectable, Logger } from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  ExperimentCameOut,
  ExperimentChanged,
  type ExperimentOutcome,
} from "../domain/experiment-events.js";
import { bestAmong, finishedAmong, runningAmong, type Try } from "../domain/experiment-try.js";
import { NO_HOLD, type Hold } from "../domain/experiment-hold.js";
import type { Experiment } from "../domain/experiment.js";
import { measured } from "../domain/scoring.js";
import type { ExperimentResult } from "../domain/tries-end.js";
import { ExperimentCheckouts } from "../ports/experiment-checkouts.js";
import { ExperimentRepository } from "../ports/experiment-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { TryRepository } from "../ports/try-repository.js";

/** How a part of a going Experiment stopped: it is to be Held, or it has ended. */
export type Stopped = { readonly kind: "held"; readonly hold: Hold } | { readonly kind: "ended" };

export const WAITS_ITS_TURN: Extract<Stopped, { readonly kind: "held" }> = {
  kind: "held",
  hold: NO_HOLD,
};

/** What moves a started Experiment on, shared by all that runs it. */
@Injectable()
export class ExperimentMoves {
  private readonly logger = new Logger(ExperimentMoves.name);

  constructor(
    private readonly repository: ExperimentRepository,
    private readonly tries: TryRepository,
    private readonly runs: ScoringRunRepository,
    private readonly checkouts: ExperimentCheckouts,
    private readonly clock: Schedule,
    private readonly events: EventBus,
  ) {}

  /** Holds it, its worktree kept and its run environment freed for whoever waits for one. */
  async hold(experiment: Experiment, hold: Hold): Promise<void> {
    await this.repository.saveProgress(experiment.id, { state: "held", hold });
    await this.changed(experiment);
    await this.freeRunEnvironment(experiment);
  }

  async freeRunEnvironment(experiment: Experiment): Promise<void> {
    await this.checkouts.freeRunEnvironment(experiment).catch((error: unknown) => {
      this.logger.error(`The Experiment ${experiment.id} kept its run environment.`, error);
    });
  }

  /**
   * Ends its tries, keeping what came of them while its final check is still to run; `reason` goes
   * on from "Ended after 16 tries: ".
   */
  async endTries(experiment: Experiment, result: ExperimentResult, reason: string): Promise<void> {
    await this.repository.saveProgress(experiment.id, {
      result,
      endReason: reason,
      hold: NO_HOLD,
    });
    await this.changed(experiment);
  }

  /**
   * Ends it, a try still going on Not finished; `reason` goes on from "Ended after 16 tries: ". The
   * user is told, unless they cut it off themselves.
   */
  async end(
    experiment: Experiment,
    result: ExperimentResult,
    reason: string,
    { cutOff }: { readonly cutOff: boolean } = { cutOff: false },
  ): Promise<Stopped> {
    const tries = await this.tries.of(experiment.id);
    const running = runningAmong(tries);
    if (running) {
      await this.tries.save(experiment.id, running.number, { state: "not-finished" });
    }
    await this.removeCheckout(experiment);
    await this.repository.saveProgress(experiment.id, {
      state: "ended",
      hold: NO_HOLD,
      result,
      endReason: reason,
      endedAt: this.clock.now(),
    });
    await this.changed(experiment);
    if (!cutOff) {
      const finished = finishedAmong(tries).length;
      await this.tell(
        experiment,
        result === "failed"
          ? { kind: "failed", tries: finished, reason }
          : { kind: "ended", tries: finished, ...(await this.scoresOf(experiment, tries)) },
      );
    }
    return { kind: "ended" };
  }

  /** Tells the user what came out of it. */
  tell({ projectId, id, title }: Experiment, outcome: ExperimentOutcome): Promise<void> {
    return this.events.publish(new ExperimentCameOut(projectId, id, title, outcome));
  }

  private async scoresOf(
    { id }: Experiment,
    tries: readonly Try[],
  ): Promise<Pick<Extract<ExperimentOutcome, { kind: "ended" }>, "startingScore" | "bestScore">> {
    const startRuns = (await this.runs.of([id])).get(id) ?? [];
    const start = measured(
      startRuns.flatMap(({ end }) => end?.readings ?? []),
      null,
    );
    return {
      startingScore: start ? { value: start.value, unit: start.unit } : null,
      bestScore: bestAmong(tries)?.standing ?? null,
    };
  }

  /** A worktree left behind is replaced by the Experiment's next start. */
  async removeCheckout(experiment: Experiment): Promise<void> {
    await this.checkouts.remove(experiment).catch((error: unknown) => {
      this.logger.error(`The worktree of the Experiment ${experiment.id} wasn't removed.`, error);
    });
  }

  changed({ projectId, id }: Experiment): Promise<void> {
    return this.events.publish(new ExperimentChanged(projectId, id));
  }
}
