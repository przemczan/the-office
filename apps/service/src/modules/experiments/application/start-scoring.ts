import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { ExperimentStart, StartFailure } from "../domain/experiment-start.js";
import type { Experiment, ExperimentState } from "../domain/experiment.js";
import { measured } from "../domain/scoring.js";
import { ExperimentCheckouts } from "../ports/experiment-checkouts.js";
import { ExperimentRepository } from "../ports/experiment-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { ExperimentMoves } from "./experiment-moves.js";
import { RunningFinalChecks } from "./running-final-checks.js";
import { Scorer, type ScoringEnd, type ScoringLog } from "./scorer.js";

/** All that anyone but a user on its page is told (spec 2.21, "The start"). */
const FINAL_CHECK_FAILED = "its final check didn't run through.";

type StartScored = "scored" | "back-to-draft" | "stopped";

/** Scores an Experiment's start, the base branch before any change (spec 2.21, "The start"). */
@Injectable()
export class StartScoring {
  private readonly logger = new Logger(StartScoring.name);

  constructor(
    private readonly repository: ExperimentRepository,
    private readonly runs: ScoringRunRepository,
    private readonly checkouts: ExperimentCheckouts,
    private readonly scorer: Scorer,
    private readonly finalChecks: RunningFinalChecks,
    private readonly moves: ExperimentMoves,
    private readonly clock: Schedule,
  ) {}

  /** One that was stopped records nothing more, as who stopped it says what comes of it. */
  async score(
    experiment: Experiment,
    start: ExperimentStart,
    signal: AbortSignal,
  ): Promise<StartScored> {
    let commit: string | null = null;
    let end: ScoringEnd | { readonly kind: "broken"; readonly reason: string };
    try {
      commit = await this.checkouts.openAtBase(experiment);
      if (!signal.aborted) await this.move(experiment, "running", { ...start, commit });
      end = await this.scorer.score(
        start.plan,
        this.checkouts.placeOf(experiment),
        this.logOf(experiment),
        signal,
      );
      if (end.kind === "scored" && !signal.aborted) {
        const checked = await this.finalChecks.atStart(
          { experiment, plan: start.plan, commit },
          signal,
        );
        if (checked === "stopped") return "stopped";
        if (checked === "failed") end = { kind: "broken", reason: FINAL_CHECK_FAILED };
      }
    } catch (error) {
      this.logger.error(`The scoring of the Experiment ${experiment.id} broke off.`, error);
      const reason = error instanceof Error ? error.message : String(error);
      end = { kind: "broken", reason: `The Office couldn't score it: ${reason}` };
    }
    if (signal.aborted || end.kind === "stopped") return "stopped";
    if (end.kind === "scored") {
      const score = measured(end.readings, null);
      await this.repository.saveProgress(experiment.id, {
        varying: score?.varying ?? false,
        spread: score?.spread ?? null,
      });
      await this.move(experiment, "running", { ...start, commit, scoredAt: this.clock.now() });
      return "scored";
    }
    const failure: StartFailure =
      end.kind === "failed"
        ? { ...end.failure, runId: end.runId }
        : { reason: end.reason, runId: null };
    await this.moves.removeCheckout(experiment);
    await this.move(experiment, "draft", { ...start, commit, failure });
    await this.moves.tell(experiment, { kind: "could-not-start", reason: failure.reason });
    return "back-to-draft";
  }

  /** Drops what a scoring that was cut off left, as it is scored again from its start. */
  async drop({ id, state }: Experiment, start: ExperimentStart): Promise<void> {
    await this.runs.removeAll(id);
    await this.repository.saveStart(id, state, { ...start, commit: null });
  }

  private logOf(experiment: Experiment): ScoringLog {
    return {
      began: async (position, step) => {
        const id = randomUUID();
        const startedAt = this.clock.now();
        await this.runs.add(experiment.id, { id, position, step, startedAt, end: null });
        await this.moves.changed(experiment);
        return id;
      },
      ended: async (runId, end) => {
        await this.runs.end(runId, { ...end, endedAt: this.clock.now() });
        await this.moves.changed(experiment);
      },
    };
  }

  private async move(
    experiment: Experiment,
    state: ExperimentState,
    start: ExperimentStart,
  ): Promise<void> {
    await this.repository.saveStart(experiment.id, state, start);
    await this.moves.changed(experiment);
  }
}
