import { randomUUID } from "node:crypto";
import { Injectable, Logger } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import type { ExperimentStart } from "../domain/experiment-start.js";
import { finishedAmong, type Try } from "../domain/experiment-try.js";
import type { Experiment } from "../domain/experiment.js";
import {
  finalCheckPlan,
  finallyChecked,
  holdsUp,
  NO_FINAL_CHECK_RUN,
  runToCome,
  type FinalCheckFailure,
  type FinalCheckRecord,
  type FinalCheckRun,
} from "../domain/final-check-run.js";
import type { FinalCheck } from "../domain/final-check.js";
import type { Score } from "../domain/score.js";
import { stepsOf, type ScoringPlace } from "../domain/scoring.js";
import { FinalCheckCheckouts, type FinalCheckVersion } from "../ports/final-check-checkouts.js";
import { FinalCheckRepository } from "../ports/final-check-repository.js";
import { TryRepository } from "../ports/try-repository.js";
import { ExperimentMoves } from "./experiment-moves.js";
import { Scorer } from "./scorer.js";

/** An Experiment whose start's commit is known. */
interface CheckedExperiment {
  readonly experiment: Experiment;
  readonly plan: ExperimentStart["plan"];
  /** The start's commit. */
  readonly commit: string;
}

/** What one version's run needs beside the version. */
interface Checking extends CheckedExperiment {
  readonly finalCheck: FinalCheck;
  readonly signal: AbortSignal;
}

/**
 * Runs the final checks (spec 2.21, "The final check"), and keeps all that comes of them in their
 * own table. Nothing here throws or logs why one failed: an Agent may read the log, and the
 * Experiment's record.
 */
@Injectable()
export class RunningFinalChecks {
  private readonly logger = new Logger(RunningFinalChecks.name);
  /** The run going on of each Experiment, by the Experiment's id. */
  private readonly goingOn = new Map<string, string>();

  constructor(
    private readonly repository: FinalCheckRepository,
    private readonly tries: TryRepository,
    private readonly checkouts: FinalCheckCheckouts,
    private readonly scorer: Scorer,
    private readonly moves: ExperimentMoves,
    private readonly clock: Schedule,
  ) {}

  /** As The Office starts, before any Experiment goes on: what a restart cut off leaves nothing. */
  async takeUp(): Promise<void> {
    await this.checkouts.sweep();
    await this.repository.dropUnfinished();
  }

  /** By what id the Experiment holds a run environment now: its final check's run has its own. */
  runEnvironmentOf(experimentId: string): string {
    return this.goingOn.get(experimentId) ?? experimentId;
  }

  /** Runs it on the start alone, so that a mistake in it shows now; passed when there is none. */
  async atStart(
    checked: CheckedExperiment,
    signal: AbortSignal,
  ): Promise<"passed" | "failed" | "stopped"> {
    const { id } = checked.experiment;
    try {
      const finalCheck = await this.repository.find(id);
      if (!finalCheck) return "passed";
      await this.moves.freeRunEnvironment(checked.experiment);
      const run = await this.runOn(
        { ...checked, finalCheck, signal },
        runToCome(randomUUID(), null, checked.commit),
        { startsScore: undefined, save: (atStart) => this.save(checked.experiment, { atStart }) },
      );
      if (run === "stopped") {
        await this.save(checked.experiment, { atStart: null });
        return "stopped";
      }
      return run.failure === null ? "passed" : "failed";
    } catch {
      this.logBrokenOff(id);
      return signal.aborted ? "stopped" : "failed";
    }
  }

  /** Whether the tries' end is followed by it: there is one, and a try was kept. */
  async isDue(experimentId: string, tries: readonly Try[]): Promise<boolean> {
    if (finallyChecked(finishedAmong(tries)).length === 0) return false;
    return (await this.repository.find(experimentId)) !== undefined;
  }

  /** Runs it on the start again and on the last kept tries, from its start whatever ran before. */
  async atEnd(checked: CheckedExperiment, signal: AbortSignal): Promise<"over" | "stopped"> {
    const { experiment } = checked;
    try {
      const finalCheck = await this.repository.find(experiment.id);
      const tries = finallyChecked(finishedAmong(await this.tries.of(experiment.id)));
      if (!finalCheck || tries.length === 0) return "over";
      await this.moves.freeRunEnvironment(experiment);
      const ran = await this.runOnEach({ ...checked, finalCheck, signal }, [
        runToCome(randomUUID(), null, checked.commit),
        ...tries.flatMap(({ number, commit }) =>
          commit === null ? [] : [runToCome(randomUUID(), number, commit)],
        ),
      ]);
      if (ran === "stopped") await this.save(experiment, { atEnd: null });
      return ran;
    } catch {
      this.logBrokenOff(experiment.id);
      return signal.aborted ? "stopped" : "over";
    }
  }

  /** Kept, so that a restart goes on with it. */
  async ask(experiment: Experiment): Promise<void> {
    await this.save(experiment, { askedAt: this.clock.now(), atEnd: null });
  }

  /** The Experiments it was asked for, the first asked first. */
  asked(): Promise<readonly string[]> {
    return this.repository.asked();
  }

  async isAsked(experimentId: string): Promise<boolean> {
    return (await this.repository.record(experimentId)).askedAt !== null;
  }

  /** It is over, what came of it staying. */
  async answered(experiment: Experiment): Promise<void> {
    await this.save(experiment, { askedAt: null });
  }

  /** The user no longer asks for it; it reads as not run. */
  async forget(experiment: Experiment): Promise<void> {
    await this.save(experiment, { askedAt: null, atEnd: null });
  }

  /** Drops all that came of it, as the Experiment starts anew. */
  async drop(experimentId: string): Promise<void> {
    await this.repository.saveRecord(experimentId, NO_FINAL_CHECK_RUN);
  }

  private async runOnEach(
    checking: Checking,
    runs: readonly FinalCheckRun[],
  ): Promise<"over" | "stopped"> {
    const atEnd = [...runs];
    await this.save(checking.experiment, { atEnd });
    let startsScore: Score | undefined;
    for (const [place, toCome] of runs.entries()) {
      const run = await this.runOn(checking, toCome, {
        startsScore,
        save: (changed) => {
          atEnd[place] = changed;
          return this.save(checking.experiment, { atEnd });
        },
      });
      if (run === "stopped") return "stopped";
      if (run.tryNumber === null) startsScore = run.score ?? undefined;
    }
    return "over";
  }

  /** Runs it on one version, in a checkout made for it and removed after it. */
  private async runOn(
    { experiment, plan, finalCheck, signal }: Checking,
    toCome: FinalCheckRun,
    {
      startsScore,
      save,
    }: {
      readonly startsScore: Score | undefined;
      readonly save: (run: FinalCheckRun) => Promise<void>;
    },
  ): Promise<FinalCheckRun | "stopped"> {
    const begun = { ...toCome, startedAt: this.clock.now() };
    await save(begun);
    const version = {
      id: begun.id,
      projectId: experiment.projectId,
      experimentTitle: experiment.title,
      dataFolder: finalCheck.dataFolder,
    };
    this.goingOn.set(experiment.id, begun.id);
    let ended: Pick<FinalCheckRun, "score" | "failure" | "output"> | "stopped";
    try {
      ended = await this.scoreOf(
        version,
        begun.commit,
        finalCheckPlan(plan, finalCheck),
        startsScore,
        signal,
      );
    } catch (error) {
      ended = { score: null, failure: couldNotRun(error), output: "" };
    } finally {
      await this.remove(version);
      this.goingOn.delete(experiment.id);
    }
    if (ended === "stopped" || signal.aborted) return "stopped";
    const run: FinalCheckRun = {
      ...begun,
      ...ended,
      endedAt: this.clock.now(),
      holdsUp:
        ended.score && startsScore
          ? holdsUp(finalCheck.better, ended.score.value, startsScore.value)
          : null,
    };
    await save(run);
    return run;
  }

  private async scoreOf(
    version: FinalCheckVersion,
    commit: string,
    plan: ExperimentStart["plan"],
    startsScore: Score | undefined,
    signal: AbortSignal,
  ): Promise<Pick<FinalCheckRun, "score" | "failure" | "output"> | "stopped"> {
    await this.checkouts.open(version, commit);
    let commandLine: string | null = null;
    let output = "";
    const end = await this.scorer.score(
      plan,
      quiet(this.checkouts.placeOf(version)),
      {
        began: (_, step) => {
          commandLine = step.command.commandLine;
          return Promise.resolve(version.id);
        },
        ended: (_, run) => {
          output = run.output;
          return Promise.resolve();
        },
      },
      signal,
      { steps: stepsOf(plan), earlier: startsScore ? [{ check: null, ...startsScore }] : [] },
    );
    if (end.kind === "stopped") return "stopped";
    if (end.kind === "failed") {
      const { reason, labelNotFound = null } = end.failure;
      return { score: null, failure: { reason, commandLine, labelNotFound }, output };
    }
    const [reading] = end.readings;
    if (!reading) throw new Error("It was scored with no score.");
    return { score: { value: reading.value, unit: reading.unit }, failure: null, output };
  }

  private async remove(version: FinalCheckVersion): Promise<void> {
    await this.checkouts.remove(version).catch(() => {
      this.logger.error(
        "A final check's checkout wasn't removed; the next start of The Office does.",
      );
    });
  }

  private async save(experiment: Experiment, changes: Partial<FinalCheckRecord>): Promise<void> {
    await this.repository.saveRecord(experiment.id, changes);
    await this.moves.changed(experiment);
  }

  private logBrokenOff(experimentId: string): void {
    this.logger.error(`The final check of the Experiment ${experimentId} broke off.`);
  }
}

function couldNotRun(error: unknown): FinalCheckFailure {
  const why = error instanceof Error ? error.message : String(error);
  return { reason: `The Office couldn't run it: ${why}`, commandLine: null, labelNotFound: null };
}

/** The place with a command that couldn't run answered as one, since the scorer logs a throw. */
function quiet(place: ScoringPlace): ScoringPlace {
  return {
    installed: () => place.installed(),
    run: (command) =>
      place.run(command).catch((error: unknown) => ({
        outcome: "could-not-run",
        exitCode: undefined,
        output: error instanceof Error ? error.message : String(error),
      })),
  };
}
