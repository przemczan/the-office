import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  bestAmong,
  begunTry,
  finishedAmong,
  runningAmong,
  triesHaveEnded,
  type Try,
} from "../domain/experiment-try.js";
import type { Hold } from "../domain/experiment-hold.js";
import type { Experiment } from "../domain/experiment.js";
import { bestIsToBeProvenAgain, resultOf, whyNoMoreTries } from "../domain/tries-end.js";
import { ExperimentCheckouts } from "../ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "../ports/experiment-fire-alarm.js";
import { ExperimentPeople } from "../ports/experiment-people.js";
import { ExperimentRepository } from "../ports/experiment-repository.js";
import { TryRepository } from "../ports/try-repository.js";
import { ExperimentMoves, WAITS_ITS_TURN, type Stopped } from "./experiment-moves.js";
import { RunningFinalChecks } from "./running-final-checks.js";
import { TryMaking, type StopSignals } from "./try-making.js";
import { TryScoring, type TryingExperiment } from "./try-scoring.js";

/** How long an Experiment whose Role nobody fills waits before it looks again. */
const NOBODY_WAIT_MS = 60_000;

/**
 * The loop of an Experiment's tries (spec 2.21, "A try", "What ends it"). Each pass reads the
 * record alone, so it goes on the same after a hold and after a restart.
 */
@Injectable()
export class Tries {
  constructor(
    private readonly repository: ExperimentRepository,
    private readonly tries: TryRepository,
    private readonly making: TryMaking,
    private readonly scoring: TryScoring,
    private readonly checkouts: ExperimentCheckouts,
    private readonly people: ExperimentPeople,
    private readonly alarm: ExperimentFireAlarm,
    private readonly finalChecks: RunningFinalChecks,
    private readonly moves: ExperimentMoves,
    private readonly clock: Schedule,
  ) {}

  /** Makes and scores tries until it is to be Held or has ended; `whatHoldsIt` is asked before each. */
  async goOn(
    id: string,
    signals: StopSignals,
    whatHoldsIt: () => Promise<Hold | undefined>,
  ): Promise<Stopped> {
    let begun: number | undefined;
    while (!signals.yield.aborted) {
      const trying = await this.trying(id);
      const tries = await this.tries.of(id);
      if (triesHaveEnded(trying.progress)) {
        return this.checkFinally(trying, signals.yield, whatHoldsIt);
      }
      const running = runningAmong(tries);
      if (!running) {
        const next = await this.between(trying, tries, signals, whatHoldsIt);
        if (next === "tries-ended") continue;
        if ("kind" in next) return next;
        begun = next.number;
        continue;
      }
      const justBegun = running.number === begun;
      begun = undefined;
      const stopped = await this.goOnWith(trying, tries, running, signals, { justBegun });
      if (stopped) return stopped;
    }
    return WAITS_ITS_TURN;
  }

  private async trying(id: string): Promise<TryingExperiment> {
    const kept = await this.repository.find(id);
    const commit = kept?.start?.commit;
    if (!kept?.start || !commit) throw new Error(`The start of the Experiment ${id} is gone.`);
    return { ...kept, start: { ...kept.start, commit } };
  }

  private async goOnWith(
    trying: TryingExperiment,
    tries: readonly Try[],
    running: Try,
    signals: StopSignals,
    { justBegun }: { readonly justBegun: boolean },
  ): Promise<Stopped | undefined> {
    const { commit } = running;
    if (running.state === "scoring" && commit !== null) {
      return this.scoring.score(trying, tries, { ...running, commit }, signals.yield);
    }
    // Ended by the Agent while it still edited: that makes no try.
    if (trying.progress.endWords !== null) {
      await this.tries.remove(trying.experiment.id, running.number);
      return undefined;
    }
    const nobody = await this.heldWithNobody(trying.experiment);
    if (nobody) return nobody;
    return this.making.make(trying, tries, running, signals, { justBegun });
  }

  /** Between two tries: ends the tries or holds the Experiment, or begins the next try and answers it. */
  private async between(
    trying: TryingExperiment,
    tries: readonly Try[],
    signals: StopSignals,
    whatHoldsIt: () => Promise<Hold | undefined>,
  ): Promise<Stopped | Try | "tries-ended"> {
    const { experiment, start } = trying;
    const finished = finishedAmong(tries);
    const results = finished.map(({ result }) => result);
    const why = whyItEnds(trying, results);
    if (why !== undefined) {
      await this.moves.endTries(experiment, resultOf(results), why);
      return "tries-ended";
    }
    if (await this.alarm.isOn()) return WAITS_ITS_TURN;
    const hold = await whatHoldsIt();
    if (hold) return { kind: "held", hold };
    const nobody = await this.heldWithNobody(experiment);
    if (nobody) return nobody;
    const best = bestAmong(tries)?.commit ?? start.commit;
    const last = finished.at(-1);
    if (last && last.best === null && bestIsToBeProvenAgain(results)) {
      const stopped = await this.scoring.proveBest(trying, last, best, signals.yield);
      if (stopped) return stopped;
    }
    if (await this.checkouts.isOpen(experiment)) await this.checkouts.setTo(experiment, best);
    else await this.checkouts.openAt(experiment, best);
    if (signals.yield.aborted) return WAITS_ITS_TURN;
    const next = begunTry((tries.at(-1)?.number ?? 0) + 1, best, this.clock.now());
    await this.tries.add(experiment.id, next);
    await this.moves.changed(experiment);
    return next;
  }

  /** Runs the final check, when one is due, and ends the Experiment with what its tries found. */
  private async checkFinally(
    { experiment, start, progress }: TryingExperiment,
    signal: AbortSignal,
    whatHoldsIt: () => Promise<Hold | undefined>,
  ): Promise<Stopped> {
    const { result, endReason } = progress;
    if (result === null || endReason === null) throw new Error("Its tries haven't ended.");
    if (await this.finalChecks.isDue(experiment.id, await this.tries.of(experiment.id))) {
      if (await this.alarm.isOn()) return WAITS_ITS_TURN;
      const hold = await whatHoldsIt();
      if (hold) return { kind: "held", hold };
      const ran = await this.finalChecks.atEnd(
        { experiment, plan: start.plan, commit: start.commit },
        signal,
      );
      if (ran === "stopped") return WAITS_ITS_TURN;
    }
    return this.moves.end(experiment, result, endReason);
  }

  /** How it is held while nobody fills its Role; undefined while someone does. */
  private async heldWithNobody(experiment: Experiment): Promise<Stopped | undefined> {
    if ((await this.people.staffing(experiment.projectId, experiment)).person) return undefined;
    const until = new Date(this.clock.now().getTime() + NOBODY_WAIT_MS);
    const reason = "Nobody fills the Role that makes its tries";
    return { kind: "held", hold: { reason, until, heldFor: null } };
  }
}

/** Why no further try begins, as it goes on from "Ended after 16 tries: "; undefined for none. */
function whyItEnds(
  { experiment, progress }: TryingExperiment,
  results: Parameters<typeof whyNoMoreTries>[1],
): string | undefined {
  if (progress.endWords !== null) return "the Agent had no idea left";
  const spent = whyNoMoreTries(experiment, results, progress.tokensSpent);
  return spent ?? (progress.stopAfterTry ? "it was stopped after its last try" : undefined);
}
