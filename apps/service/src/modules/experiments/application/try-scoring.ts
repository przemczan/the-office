import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { ExperimentStart } from "../domain/experiment-start.js";
import { bestAmong, type Try } from "../domain/experiment-try.js";
import type { Experiment } from "../domain/experiment.js";
import {
  checkStepsOf,
  measured,
  planOfATry,
  scoreStepsOf,
  type Measured,
  type Reading,
  type ScoringStep,
} from "../domain/scoring.js";
import type { TryResult } from "../domain/tries-end.js";
import { judgedChecks, judgedScore } from "../domain/try-judgement.js";
import { mayChange } from "../domain/what-may-change.js";
import { ExperimentCheckouts } from "../ports/experiment-checkouts.js";
import { ExperimentRepository, type KeptExperiment } from "../ports/experiment-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { TryRepository } from "../ports/try-repository.js";
import { ChangeableFiles } from "./changeable-files.js";
import { ExperimentMoves, WAITS_ITS_TURN, type Stopped } from "./experiment-moves.js";
import { Scorer, type ScoringEnd, type ScoringLog } from "./scorer.js";

/** An Experiment whose start is scored, so that it makes tries. */
export interface TryingExperiment extends KeptExperiment {
  readonly start: ExperimentStart & { readonly commit: string };
}

/** The scoring of one try, with the best's beside it, whose runs are counted together. */
interface OneScoring {
  readonly experiment: Experiment;
  readonly start: ExperimentStart;
  readonly number: number;
  /** What the start's runs read, whose units every later run must keep. */
  readonly atStart: readonly Reading[];
  readonly signal: AbortSignal;
  position: number;
}

type BestScore = { readonly readings: readonly Reading[]; readonly score: Measured };

/** Why an Experiment Failed whose best has no score any more (spec 2.21, "What ends it"). */
const BEST_HAS_NO_SCORE = "the best version, scored again, has no score either";

/**
 * Scores a try the Agent has finished, and keeps or undoes it (spec 2.21, "Comparing a try"). The
 * try's end is written at once, so a scoring cut off is done again from its start.
 */
@Injectable()
export class TryScoring {
  constructor(
    private readonly repository: ExperimentRepository,
    private readonly tries: TryRepository,
    private readonly runs: ScoringRunRepository,
    private readonly checkouts: ExperimentCheckouts,
    private readonly changeable: ChangeableFiles,
    private readonly scorer: Scorer,
    private readonly moves: ExperimentMoves,
    private readonly clock: Schedule,
  ) {}

  /** Undefined once the try is finished; otherwise how the Experiment stopped. */
  async score(
    { experiment, start, progress }: TryingExperiment,
    tries: readonly Try[],
    made: Try & { readonly commit: string },
    signal: AbortSignal,
  ): Promise<Stopped | undefined> {
    const locked = await this.lockedFileOf(experiment, start, made);
    if (locked !== undefined) {
      return this.finish(experiment, made, "undone", {
        why: `It changed ${locked}, which may not change.`,
      });
    }
    await this.runs.removeOfTry(experiment.id, made.number);
    const scoring = await this.scoringOf(experiment, start, made.number, signal, 0);
    const kept = keptBest(tries, scoring.atStart);
    let { varying, spread } = progress;
    let beside: Measured | null = null;
    /** Scores the best now; undefined once `beside` is set, otherwise how the Experiment stopped. */
    const scoreBeside = async (): Promise<Stopped | BestScore> => {
      const best = await this.bestScore(scoring, made.parent);
      if (best === "stopped") return WAITS_ITS_TURN;
      if (best === "none") return this.moves.end(experiment, "failed", BEST_HAS_NO_SCORE);
      return best;
    };

    if (varying) {
      const best = await scoreBeside();
      if ("kind" in best) return best;
      beside = best.score;
    }
    const tried = await this.scoreVersion(scoring, made.commit, false);
    if (tried.kind === "stopped") return WAITS_ITS_TURN;
    const score = measured(tried.readings, null) ?? null;
    if (tried.kind === "failed" || !score) {
      const failure = tried.kind === "failed" ? tried.failure : { reason: "It has no score." };
      if (failure.check === undefined) {
        return this.finish(experiment, made, "no-score", { why: failure.reason, best: beside });
      }
      const { checks, why } = judgedChecks(start.plan, tried.readings, scoring.atStart, {
        checksRan: false,
        failed: failure.check,
      });
      return this.finish(experiment, made, "undone", {
        why: `${why ?? ""} ${failure.reason}`.trim(),
        score,
        best: beside,
        checks,
      });
    }
    let worktreeIsAtTry = true;
    if (!varying && score.varying) {
      ({ varying, spread } = score);
      await this.repository.saveProgress(experiment.id, { varying, spread });
      const best = await scoreBeside();
      if ("kind" in best) return best;
      beside = best.score;
      worktreeIsAtTry = false;
    }
    const judge = () =>
      judgedScore(experiment, score, {
        best: beside ?? kept.score,
        bestStanding: kept.standing,
        varying,
        spread,
      });
    const first = judge();
    if (!first.improved) {
      const { checks } = judgedChecks(start.plan, tried.readings, scoring.atStart, {
        checksRan: false,
      });
      const { why, standing } = first;
      return this.finish(experiment, made, "undone", {
        why,
        score,
        best: beside,
        standing,
        checks,
      });
    }

    const checked = await this.runChecks(scoring, made.commit, { worktreeIsAtTry });
    if (checked.kind === "stopped") return WAITS_ITS_TURN;
    const failure = checked.kind === "failed" ? checked.failure : undefined;
    if (failure && failure.check === undefined) {
      return this.finish(experiment, made, "no-score", { why: failure.reason, best: beside });
    }
    const { checks, why } = judgedChecks(
      start.plan,
      [...tried.readings, ...checked.readings],
      scoring.atStart,
      { checksRan: true, failed: failure?.check },
    );
    if (why !== undefined) {
      return this.finish(experiment, made, "undone", {
        why: failure ? `${why} ${failure.reason}` : why,
        score,
        best: beside,
        standing: first.standing,
        checks,
      });
    }

    if (!varying) {
      const again = await scoreBeside();
      if ("kind" in again) return again;
      if (again.score.varying || again.score.value !== kept.score.value) {
        beside = again.score;
        varying = true;
        const together = [...again.readings, { check: null, ...kept.score }];
        spread = measured(together, null)?.spread ?? null;
        await this.repository.saveProgress(experiment.id, { varying, spread });
      }
    }
    const last = judge();
    return this.finish(experiment, made, last.improved ? "kept" : "undone", {
      why: last.improved ? null : last.why,
      score,
      best: beside,
      standing: last.standing,
      checks,
    });
  }

  /**
   * Scores the best once more after tries in a row with no score, kept beside the last of them:
   * undefined when it still has one.
   */
  async proveBest(
    { experiment, start }: TryingExperiment,
    last: Try,
    best: string,
    signal: AbortSignal,
  ): Promise<Stopped | undefined> {
    const ran = await this.runs.ofTry(experiment.id, last.number);
    const scoring = await this.scoringOf(experiment, start, last.number, signal, ran.length);
    const proven = await this.bestScore(scoring, best);
    if (proven === "stopped") return WAITS_ITS_TURN;
    if (proven === "none") return this.moves.end(experiment, "failed", BEST_HAS_NO_SCORE);
    await this.tries.save(experiment.id, last.number, { best: proven.score });
    return undefined;
  }

  private async lockedFileOf(
    experiment: Experiment,
    start: ExperimentStart,
    { parent, commit }: Try & { readonly commit: string },
  ): Promise<string | undefined> {
    const allowed = await this.changeable.of(experiment, start);
    const changed = await this.checkouts.changedPaths(experiment, parent, commit);
    return changed.find((path) => !mayChange(allowed, path));
  }

  private async scoringOf(
    experiment: Experiment,
    start: ExperimentStart,
    number: number,
    signal: AbortSignal,
    position: number,
  ): Promise<OneScoring> {
    const ofStart = (await this.runs.of([experiment.id])).get(experiment.id) ?? [];
    const atStart = ofStart.flatMap(({ end }) => end?.readings ?? []);
    return { experiment, start, number, atStart, signal, position };
  }

  /** The best version's score now, scored once more at once when it gives none. */
  private async bestScore(
    scoring: OneScoring,
    commit: string,
  ): Promise<BestScore | "none" | "stopped"> {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const end = await this.scoreVersion(scoring, commit, true);
      if (end.kind === "stopped") return "stopped";
      const readings = end.readings.filter(({ check }) => check === null);
      const score = measured(readings, null);
      // A check its output failed is no matter here: the score alone is.
      const hasScore = end.kind === "scored" || end.failure.check !== undefined;
      if (score && hasScore) return { readings, score };
    }
    return "none";
  }

  private async scoreVersion(
    scoring: OneScoring,
    commit: string,
    ofBest: boolean,
  ): Promise<ScoringEnd> {
    const plan = await this.planAt(scoring, commit);
    return this.run(scoring, scoreStepsOf(plan), ofBest);
  }

  /** The checks with a command of their own; the try is built again first when the best came since. */
  private async runChecks(
    scoring: OneScoring,
    commit: string,
    { worktreeIsAtTry }: { readonly worktreeIsAtTry: boolean },
  ): Promise<ScoringEnd> {
    const steps = checkStepsOf(scoring.start.plan, 1);
    if (steps.length === 0) return { kind: "scored", readings: [] };
    const before = worktreeIsAtTry
      ? []
      : scoreStepsOf(await this.planAt(scoring, commit)).filter(({ kind }) => kind === "before");
    return this.run(scoring, [...before, ...steps], false);
  }

  /** Sets the worktree to the version and answers the plan that scores it there. */
  private async planAt({ experiment, start }: OneScoring, commit: string) {
    if (!(await this.checkouts.isOpen(experiment))) await this.checkouts.openAt(experiment, commit);
    const install = await this.checkouts.setTo(experiment, commit);
    return planOfATry(start.plan, experiment.runsPerTry, install);
  }

  private run(
    scoring: OneScoring,
    steps: readonly ScoringStep[],
    ofBest: boolean,
  ): Promise<ScoringEnd> {
    const { experiment, start, number, atStart, signal } = scoring;
    const log: ScoringLog = {
      began: async (_, step) => {
        const id = randomUUID();
        const run = {
          id,
          position: scoring.position,
          step,
          startedAt: this.clock.now(),
          end: null,
        };
        scoring.position += 1;
        await this.runs.add(experiment.id, run, { number, ofBest });
        await this.moves.changed(experiment);
        return id;
      },
      ended: async (runId, end) => {
        await this.runs.end(runId, { ...end, endedAt: this.clock.now() });
        await this.moves.changed(experiment);
      },
    };
    const place = this.checkouts.placeOf(experiment);
    return this.scorer.score(start.plan, place, log, signal, { steps, earlier: atStart });
  }

  private async finish(
    experiment: Experiment,
    { number }: Try,
    result: TryResult,
    outcome: Pick<Try, "why"> & Partial<Pick<Try, "score" | "best" | "standing" | "checks">>,
  ): Promise<undefined> {
    await this.tries.save(experiment.id, number, {
      ...outcome,
      state: "finished",
      result,
      finishedAt: this.clock.now(),
    });
    await this.moves.changed(experiment);
  }
}

/** The best's score as kept, and as it stands beside the start; the start's own before any kept. */
function keptBest(
  tries: readonly Try[],
  atStart: readonly Reading[],
): { readonly score: Measured; readonly standing: number } {
  const best = bestAmong(tries);
  const score = best?.score ?? measured(atStart, null);
  if (!score) throw new Error("The Experiment's start has no score.");
  return { score, standing: best?.standing ?? score.value };
}
