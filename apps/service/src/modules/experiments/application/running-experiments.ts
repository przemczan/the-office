import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { Schedule, type Wait } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { ProjectNotFound } from "../../projects/index.js";
import { ExperimentNotFound } from "../domain/experiment-not-found.js";
import { ExperimentRefused } from "../domain/experiment-refused.js";
import { startingPlan } from "../domain/experiment-start.js";
import {
  NO_PROGRESS,
  finishedAmong,
  runningAmong,
  triesHaveEnded,
} from "../domain/experiment-try.js";
import { NO_HOLD, type Hold } from "../domain/experiment-hold.js";
import type { Experiment } from "../domain/experiment.js";
import { resultOf } from "../domain/tries-end.js";
import { ExperimentAgents } from "../ports/experiment-agents.js";
import { ExperimentCheckouts } from "../ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "../ports/experiment-fire-alarm.js";
import { ExperimentProjects } from "../ports/experiment-projects.js";
import { ExperimentRepository, type KeptExperiment } from "../ports/experiment-repository.js";
import { ExperimentRoom } from "../ports/experiment-room.js";
import { ExperimentTasks } from "../ports/experiment-tasks.js";
import { ExperimentUsageCaps } from "../ports/experiment-usage-caps.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { TryRepository } from "../ports/try-repository.js";
import { ChangeableFiles } from "./changeable-files.js";
import { ExperimentLocks } from "./experiment-locks.js";
import { ExperimentTurns } from "./experiment-turns.js";
import { UsageHolds } from "./usage-holds.js";
import { ExperimentMoves, WAITS_ITS_TURN, type Stopped } from "./experiment-moves.js";
import { Experiments, type ExperimentRead } from "./experiments.js";
import { whyNotRunAgain } from "../domain/final-check-run.js";
import { FinalChecks } from "./final-checks.js";
import { RunningFinalChecks } from "./running-final-checks.js";
import { StartScoring } from "./start-scoring.js";
import { Tries } from "./tries.js";

/** Stop's two ways (spec 2.21, "Pause and Stop"). */
export type StopWay = "after-try" | "now";

/** The Experiment going on now. */
interface GoingExperiment {
  readonly experiment: Experiment;
  /** Stops it at its next safe point; a scoring at once. */
  readonly yield: AbortController;
  /** Cuts the Agent's turn too. */
  readonly cut: AbortController;
  /** Set by who stops it for good, who then records what comes of it. */
  takenOver: boolean;
  /** Set when a normal Task needs its place: what it is then held by. */
  gaveWay: Hold | undefined;
  /** Resolves once it runs nothing and, unless taken over, has recorded how it stopped. */
  over: Promise<void>;
}

/** Held to choose which Experiment goes on next; no Experiment's id is this. */
const NEXT_EXPERIMENT = "next-experiment";

/** Restarts of The Office during one try after which it is undone (spec 2.21). */
const RESTARTS_THAT_UNDO = 3;

/**
 * Starting, stopping and removing Experiments, and which one goes on: one at a time, Office-wide,
 * the one started first before the others (spec 2.21).
 *
 * The one going on records its own moves without the Experiment's lock, as whoever stops it holds
 * that lock while waiting for it. `NEXT_EXPERIMENT` is always taken before an Experiment's lock.
 */
@Injectable()
export class RunningExperiments implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RunningExperiments.name);
  private readonly background = new Set<Promise<void>>();
  private going: GoingExperiment | undefined;
  /** For the first hold to be over while every Experiment is held. */
  private holdOver: Wait | undefined;
  private shuttingDown = false;
  /** Until then the record isn't yet what a restart leaves, so no change of room starts one. */
  private takenUp = false;

  constructor(
    private readonly experiments: Experiments,
    private readonly finalChecks: FinalChecks,
    private readonly repository: ExperimentRepository,
    private readonly tryRecords: TryRepository,
    private readonly runs: ScoringRunRepository,
    private readonly projects: ExperimentProjects,
    private readonly checkouts: ExperimentCheckouts,
    private readonly agents: ExperimentAgents,
    private readonly tasks: ExperimentTasks,
    private readonly alarm: ExperimentFireAlarm,
    private readonly room: ExperimentRoom,
    private readonly usageCaps: ExperimentUsageCaps,
    private readonly turns: ExperimentTurns,
    private readonly usage: UsageHolds,
    private readonly startScoring: StartScoring,
    private readonly tries: Tries,
    private readonly runningFinalChecks: RunningFinalChecks,
    private readonly changeable: ChangeableFiles,
    private readonly moves: ExperimentMoves,
    private readonly locks: ExperimentLocks,
    private readonly clock: Schedule,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    this.alarm.onSoundedAsap((hardStopAt) => {
      this.inBackground("The fire alarm didn't stop the Experiment going on.", () =>
        this.yieldToAlarm(hardStopAt),
      );
    });
    this.alarm.onAllClear(() => this.goOnWithNext());
    this.room.onChange(() => {
      if (!this.takenUp) return;
      this.inBackground("The Experiment going on didn't give way.", () => this.weighRoom());
    });
    // The one going on looks at its cap itself, as each turn of its Agent ends.
    this.usageCaps.onChange(() => {
      if (this.takenUp && !this.going) this.goOnWithNext();
    });
  }

  /** Cuts off the one going on, which `takeUp` goes on with. */
  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    this.holdOver?.cancel();
    if (this.going) await this.takeOver(this.going.experiment.id);
    await this.settled();
  }

  /** As The Office starts: an Experiment the restart cut off goes on from its record. */
  async takeUp(): Promise<void> {
    await this.locks.run(NEXT_EXPERIMENT, async () => {
      await this.runningFinalChecks.takeUp();
      for (const kept of await this.repository.list()) {
        if (kept.experiment.state === "running") await this.holdAfterRestart(kept);
      }
    });
    this.takenUp = true;
    this.goOnWithNext();
  }

  /** Refused, with every reason, for what can't work; it goes on in the background. */
  async start(id: string): Promise<ExperimentRead> {
    await this.locks.run(id, async () => {
      const { experiment } = await this.checkStart(id);
      const project = await this.projects.find(experiment.projectId);
      if (!project) throw new ProjectNotFound(experiment.projectId);
      await this.runs.removeAll(id);
      await this.runningFinalChecks.drop(id);
      const { tokensSpent: _, ...noProgress } = NO_PROGRESS;
      await this.repository.saveProgress(id, noProgress);
      await this.repository.saveStart(id, "held", {
        startedAt: this.clock.now(),
        plan: startingPlan(experiment, project),
        commit: null,
        scoredAt: null,
        failure: null,
      });
      await this.moves.changed(experiment);
    });
    this.goOnWithNext();
    return this.experiments.read(id);
  }

  /** Throws what `start` would refuse, starting nothing. */
  async checkStart(id: string): Promise<ExperimentRead> {
    const read = await this.experiments.read(id);
    if (read.experiment.state !== "draft") {
      throw new ExperimentRefused(["It has already started."]);
    }
    const finalCheck = await this.finalChecks.read(id);
    const reasons = [
      ...(this.testInstance.on ? ["A test instance of The Office starts no Experiment."] : []),
      ...((await this.alarm.isOn()) ? ["The fire alarm is on: start it after the all clear."] : []),
      ...read.cannotStart.map(({ reason }) => reason),
      // Without its problems, as an Agent may read this (spec 2.21, "How it stays hidden").
      ...(finalCheck.problems.length > 0
        ? ["Its final check can't run as set up: a user sees why on its page."]
        : []),
    ];
    if (reasons.length > 0) throw new ExperimentRefused(reasons, read.cannotStart);
    const allLocked = await this.changeable.whyAllLocked(read.experiment);
    if (allLocked !== undefined) throw new ExperimentRefused([allLocked]);
    return read;
  }

  /**
   * Stops it after its running try, or at once. With no try made yet it goes back to Draft, either
   * way. Refused unless it has started.
   */
  async stop(id: string, way: StopWay): Promise<ExperimentRead> {
    await this.locks.run(id, async () => {
      await this.checkStop(id);
      const { progress } = await this.kept(id);
      const cutsOff =
        way === "now" || triesHaveEnded(progress) || (await this.tryRecords.of(id)).length === 0;
      if (cutsOff) await this.takeOver(id);
      await this.recordStop(await this.kept(id), way, { cutsOff });
    });
    this.goOnWithNext();
    return this.experiments.read(id);
  }

  /** Throws what `stop` would refuse, stopping nothing. */
  async checkStop(id: string): Promise<void> {
    const { state } = (await this.kept(id)).experiment;
    if (state === "draft") throw new ExperimentRefused(["It hasn't started."]);
    if (state === "ended") throw new ExperimentRefused(["It has already ended."]);
  }

  /**
   * Lets it go on past the usage caps holding it, once, until the first of them resets. Refused
   * unless one holds it.
   */
  async goOnPastUsageCap(id: string): Promise<ExperimentRead> {
    await this.locks.run(id, async () => {
      const kept = await this.kept(id);
      const { experiment, progress } = kept;
      if (experiment.state !== "held" || progress.hold.heldFor !== "usage-cap") {
        throw new ExperimentRefused(["No usage cap holds it now."]);
      }
      // Undefined when the use went under the caps just now: it goes on as it is.
      const capLiftedUntil = (await this.usage.nextResetOf(kept)) ?? null;
      await this.repository.saveProgress(id, { capLiftedUntil, hold: NO_HOLD });
      await this.moves.changed(experiment);
    });
    this.goOnWithNext();
    return this.experiments.read(id);
  }

  /**
   * Runs the final check of an ended Experiment, which stays Ended, in the background: when it
   * wasn't run, or failed. The users' alone, as its refusals tell of the check.
   */
  async runFinalCheck(id: string): Promise<void> {
    await this.locks.run(id, async () => {
      const { experiment } = await this.kept(id);
      const { finalCheck, record, problems } = await this.finalChecks.read(id);
      const tries = finishedAmong(await this.tryRecords.of(id));
      const why = finalCheck
        ? whyNotRunAgain(experiment.state, tries, record)
        : "It has no final check.";
      const reasons = [
        ...(this.testInstance.on ? ["A test instance of The Office runs no final check."] : []),
        ...((await this.alarm.isOn()) ? ["The fire alarm is on: run it after the all clear."] : []),
        ...(why === undefined ? [] : [why]),
        ...problems,
      ];
      if (reasons.length > 0) throw new ExperimentRefused(reasons);
      await this.runningFinalChecks.ask(experiment);
    });
    this.goOnWithNext();
  }

  /** Stops the final check a user asked for, which then reads as not run. */
  async stopFinalCheck(id: string): Promise<void> {
    await this.locks.run(id, async () => {
      const { experiment } = await this.kept(id);
      if (!(await this.runningFinalChecks.isAsked(id))) {
        throw new ExperimentRefused(["Its final check isn't under way."]);
      }
      await this.takeOver(id);
      await this.runningFinalChecks.forget(experiment);
    });
    this.goOnWithNext();
  }

  /** With its tries, versions and Thread, stopped first when it goes on. */
  async remove(id: string, by: { readonly byAgent: boolean }): Promise<void> {
    await this.locks.run(id, async () => {
      await this.checkRemove(id, by);
      const { experiment } = await this.kept(id);
      await this.takeOver(id);
      await this.moves.removeCheckout(experiment);
      await this.checkouts.removeVersions(experiment).catch((error: unknown) => {
        this.logger.error(`The versions of the Experiment ${id} weren't removed.`, error);
      });
      await this.agents.removeThread(id).catch((error: unknown) => {
        this.logger.error(`The Thread of the Experiment ${id} wasn't removed.`, error);
      });
      await this.tasks.forget(id);
      await this.repository.remove(id);
      await this.moves.changed(experiment);
    });
    this.goOnWithNext();
  }

  /** Throws what `remove` would refuse, removing nothing: an Agent removes none with a try. */
  async checkRemove(id: string, { byAgent }: { readonly byAgent: boolean }): Promise<void> {
    await this.kept(id);
    if (byAgent && (await this.tryRecords.of(id)).length > 0) {
      throw new ExperimentRefused(["It has made tries, so only a user removes it, on its page."]);
    }
  }

  /** Waits until nothing goes on in the background. */
  async settled(): Promise<void> {
    while (this.background.size > 0) await Promise.all(this.background);
  }

  private async recordStop(
    { experiment, progress }: KeptExperiment,
    way: StopWay,
    { cutsOff }: { readonly cutsOff: boolean },
  ): Promise<void> {
    const { id, state } = experiment;
    // It ended, or its start failed, just before it was stopped: that is told instead.
    if (state === "draft" || state === "ended") return;
    const tries = await this.tryRecords.of(id);
    if (tries.length === 0) {
      await this.moves.removeCheckout(experiment);
      await this.runs.removeAll(id);
      await this.runningFinalChecks.drop(id);
      await this.repository.saveStart(id, "draft", undefined);
      await this.moves.changed(experiment);
      return;
    }
    // Its tries were over, so only its final check is cut off, and their result stays.
    if (progress.result !== null && progress.endReason !== null) {
      await this.moves.end(experiment, progress.result, progress.endReason, { cutOff: true });
      return;
    }
    if (way === "now") {
      await this.moves.end(experiment, "stopped", "it was stopped at once", { cutOff: true });
      return;
    }
    if (!runningAmong(tries) && this.going?.experiment.id !== id) {
      const results = finishedAmong(tries).map(({ result }) => result);
      const result = resultOf(results);
      // Its final check, when one is due, comes once it is its turn.
      if (await this.runningFinalChecks.isDue(id, tries)) {
        await this.moves.endTries(experiment, result, "it was stopped");
      } else {
        await this.moves.end(experiment, result, "it was stopped");
      }
      return;
    }
    await this.repository.saveProgress(id, { stopAfterTry: true });
    // Its first try began just as it was cut off: it goes on with that one.
    if (cutsOff) await this.moves.hold(experiment, WAITS_ITS_TURN.hold);
    else await this.moves.changed(experiment);
  }

  private async holdAfterRestart({ experiment, start }: KeptExperiment): Promise<void> {
    const { id } = experiment;
    await this.locks.run(id, async () => {
      if (start && start.scoredAt === null) await this.startScoring.drop(experiment, start);
      const running = runningAmong(await this.tryRecords.of(id));
      if (running) {
        const restarts = running.restarts + 1;
        await this.tryRecords.save(id, running.number, {
          restarts,
          ...(restarts >= RESTARTS_THAT_UNDO && {
            state: "finished",
            result: "undone",
            why: "The Office restarted three times during it.",
            finishedAt: this.clock.now(),
          }),
        });
      }
      await this.moves.hold(experiment, WAITS_ITS_TURN.hold);
    });
  }

  private goOnWithNext(): void {
    this.inBackground("The next Experiment didn't go on.", () =>
      this.locks.runDetached(NEXT_EXPERIMENT, () => this.beginNext()),
    );
  }

  private async beginNext(): Promise<void> {
    this.holdOver?.cancel();
    this.holdOver = undefined;
    if (this.shuttingDown || this.going || (await this.alarm.isOn())) return;
    if (await this.beginAskedFinalCheck()) return;
    const { next, holdOver } = await this.turns.choose();
    if (!next) {
      this.waitForHoldOver(holdOver);
      return;
    }
    const { id } = next;
    await this.locks.run(id, async () => {
      const kept = await this.repository.find(id);
      // Stopped or removed since it was chosen, which chooses again itself.
      if (kept?.experiment.state !== "held" || !kept.start) return;
      const { experiment } = kept;
      await this.repository.saveProgress(id, { state: "running", hold: NO_HOLD });
      await this.moves.changed(experiment);
      // Shut down meanwhile, which found nothing to cut off: `takeUp` goes on with it.
      if (this.shuttingDown) return;
      this.begin(experiment, (going) => this.goOn(experiment, going));
    });
  }

  /** The final check of an ended Experiment a user asked for first that has room, if any. */
  private async beginAskedFinalCheck(): Promise<boolean> {
    for (const id of await this.runningFinalChecks.asked()) {
      const experiment = (await this.repository.find(id))?.experiment;
      if (!experiment || (await this.turns.roomHoldOf(experiment))) continue;
      const begun = await this.locks.run(id, async () => {
        // Stopped or removed since.
        if (this.shuttingDown || !(await this.runningFinalChecks.isAsked(id))) return false;
        this.begin(experiment, (going) => this.checkFinallyAgain(experiment, going));
        return true;
      });
      if (begun) return true;
    }
    return false;
  }

  /** Cut off, it stays asked for, and runs again from its start. */
  private async checkFinallyAgain(
    experiment: Experiment,
    { yield: { signal } }: GoingExperiment,
  ): Promise<void> {
    const { start } = await this.kept(experiment.id);
    if (start && start.commit !== null) {
      const { plan, commit } = start;
      const ran = await this.runningFinalChecks.atEnd({ experiment, plan, commit }, signal);
      if (ran === "stopped") return;
    }
    await this.runningFinalChecks.answered(experiment);
  }

  private begin(experiment: Experiment, goOn: (going: GoingExperiment) => Promise<void>): void {
    const going: GoingExperiment = {
      experiment,
      yield: new AbortController(),
      cut: new AbortController(),
      takenOver: false,
      gaveWay: undefined,
      over: Promise.resolve(),
    };
    this.going = going;
    going.over = goOn(going);
    this.inBackground(`The Experiment ${experiment.id} broke off.`, async () => {
      try {
        await going.over;
      } finally {
        this.going = undefined;
        this.goOnWithNext();
      }
    });
  }

  private async goOn(experiment: Experiment, going: GoingExperiment): Promise<void> {
    const stopped = await this.untilStopped(experiment, going);
    if (going.takenOver || stopped.kind !== "held") return;
    const hold = stopped.hold.reason === null ? (going.gaveWay ?? stopped.hold) : stopped.hold;
    if (hold.heldFor === "gave-way") {
      const { gaveWay } = (await this.kept(experiment.id)).progress;
      await this.repository.saveProgress(experiment.id, { gaveWay: gaveWay + 1 });
    }
    await this.moves.hold(experiment, hold);
  }

  private async untilStopped(experiment: Experiment, going: GoingExperiment): Promise<Stopped> {
    const { id } = experiment;
    const signals = { yield: going.yield.signal, cut: going.cut.signal };
    try {
      const { start } = await this.kept(id);
      if (!start) throw new Error("Its start is gone.");
      if (start.scoredAt === null) {
        const scored = await this.startScoring.score(experiment, start, signals.yield);
        if (scored === "back-to-draft") return { kind: "ended" };
        if (scored === "stopped") {
          if (!going.takenOver) await this.startScoring.drop(experiment, start);
          return WAITS_ITS_TURN;
        }
      }
      return await this.tries.goOn(id, signals, () => this.whatHolds(id));
    } catch (error) {
      this.logger.error(`The Experiment ${id} broke off.`, error);
      if (going.takenOver || signals.yield.aborted) return WAITS_ITS_TURN;
      const reason = error instanceof Error ? error.message : String(error);
      return this.moves.end(experiment, "failed", `The Office couldn't go on: ${reason}`);
    }
  }

  /** Undefined while it is still its turn, as asked between two of its tries. */
  private async whatHolds(id: string): Promise<Hold | undefined> {
    const { next, holds } = await this.turns.choose();
    return next?.id === id ? undefined : (holds.get(id) ?? NO_HOLD);
  }

  /** The one going on gives way as soon as its room is taken; with none, the next one may go on. */
  private weighRoom(): Promise<void> {
    return this.locks.runDetached(NEXT_EXPERIMENT, async () => {
      const { going } = this;
      if (!going) return this.beginNext();
      const hold = await this.turns.roomHoldOf(going.experiment);
      if (!hold) return;
      if (!going.yield.signal.aborted) {
        going.gaveWay = hold;
        going.yield.abort();
      }
      // At once, as whoever waits for it would otherwise wait for the Agent's turn too; and again
      // for each one that comes to wait, as a command of that turn starts it anew.
      this.inBackground("The run environment wasn't freed.", () =>
        this.moves.freeRunEnvironment(going.experiment),
      );
    });
  }

  private waitForHoldOver(at: Date | undefined): void {
    if (!at) return;
    this.holdOver = this.clock.once("The next Experiment's hold to be over", at, () => {
      this.goOnWithNext();
      return Promise.resolve();
    });
  }

  private yieldToAlarm(hardStopAt: Date): Promise<void> {
    return this.locks.runDetached(NEXT_EXPERIMENT, async () => {
      const { going } = this;
      // Turned off again meanwhile: it goes on as it is.
      if (!going || !(await this.alarm.isOn())) return;
      going.yield.abort();
      const hardStop = this.clock.once("The hard stop of an Experiment", hardStopAt, () => {
        going.cut.abort();
        return Promise.resolve();
      });
      const cancel = () => hardStop.cancel();
      going.over.then(cancel, cancel);
    });
  }

  /** Cuts it off at once when it goes on; the caller then records what comes of it. */
  private async takeOver(id: string): Promise<void> {
    const { going } = this;
    if (going?.experiment.id !== id) return;
    going.takenOver = true;
    going.yield.abort();
    going.cut.abort();
    // Its failure is logged by the background work that follows it.
    await going.over.catch(() => undefined);
  }

  private async kept(id: string): Promise<KeptExperiment> {
    const kept = await this.repository.find(id);
    if (!kept) throw new ExperimentNotFound(id);
    return kept;
  }

  private inBackground(failure: string, work: () => Promise<void>): void {
    const running = work()
      .catch((error: unknown) => this.logger.error(failure, error))
      .finally(() => this.background.delete(running));
    this.background.add(running);
  }
}
