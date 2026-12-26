import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  Optional,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { EventBus } from "../../../platform/events/event-bus.js";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { OfficeTestInstance } from "../../../platform/test-instance/office-test-instance.js";
import { ProjectNotFound } from "../../projects/index.js";
import { ExperimentChanged } from "../domain/experiment-events.js";
import { ExperimentNotFound } from "../domain/experiment-not-found.js";
import { ExperimentRefused } from "../domain/experiment-refused.js";
import {
  startedAmong,
  startingPlan,
  startsToScore,
  type ExperimentStart,
  type StartedExperiment,
  type StartFailure,
} from "../domain/experiment-start.js";
import type { Experiment, ExperimentState } from "../domain/experiment.js";
import type { ScoringPlan } from "../domain/scoring.js";
import { ExperimentCheckouts } from "../ports/experiment-checkouts.js";
import { ExperimentFireAlarm } from "../ports/experiment-fire-alarm.js";
import { ExperimentProjects } from "../ports/experiment-projects.js";
import { ExperimentRepository, type KeptExperiment } from "../ports/experiment-repository.js";
import { ScoringRunRepository } from "../ports/scoring-run-repository.js";
import { ExperimentLocks } from "./experiment-locks.js";
import { Experiments, type ExperimentRead } from "./experiments.js";
import { FinalChecks } from "./final-checks.js";
import { Scorer, type ScoringEnd, type ScoringLog } from "./scorer.js";

/** The scoring going on now. */
interface GoingScoring {
  readonly experimentId: string;
  readonly stop: AbortController;
  /** Resolves once it runs nothing and has recorded its end, unless it was stopped. */
  readonly over: Promise<void>;
}

/** Held to choose which start is scored next; no Experiment's id is this. */
const NEXT_START = "next-start";

/**
 * Starting, stopping and removing Experiments, and the scoring of each one's start (spec 2.21, "The
 * start"), one at a time, Office-wide.
 *
 * The scoring records its own end without the Experiment's lock, as whoever stops it holds that
 * lock while waiting for it. `NEXT_START` is always taken before an Experiment's lock.
 */
@Injectable()
export class ExperimentStarts implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExperimentStarts.name);
  private readonly background = new Set<Promise<void>>();
  private going: GoingScoring | undefined;
  private shuttingDown = false;

  constructor(
    private readonly experiments: Experiments,
    private readonly finalChecks: FinalChecks,
    private readonly repository: ExperimentRepository,
    private readonly runs: ScoringRunRepository,
    private readonly projects: ExperimentProjects,
    private readonly checkouts: ExperimentCheckouts,
    private readonly alarm: ExperimentFireAlarm,
    private readonly scorer: Scorer,
    private readonly locks: ExperimentLocks,
    private readonly clock: Schedule,
    private readonly events: EventBus,
    @Optional() private readonly testInstance: OfficeTestInstance = OfficeTestInstance.OFF,
  ) {}

  onModuleInit(): void {
    this.alarm.onSoundedAsap(() => {
      this.inBackground("The fire alarm didn't stop the Experiment's scoring.", () =>
        this.holdForAlarm(),
      );
    });
    this.alarm.onAllClear(() => this.scoreNext());
  }

  /** Ends the scoring going on, which `takeUp` begins again. */
  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    this.going?.stop.abort();
    await this.settled();
  }

  /** As The Office starts: a scoring the restart cut off runs again from its start. */
  async takeUp(): Promise<void> {
    await this.locks.run(NEXT_START, async () => {
      for (const { experiment } of startsToScore(await this.started())) {
        await this.hold(experiment.id);
      }
    });
    this.scoreNext();
  }

  /** Refused, with every reason, for what can't work; its start is scored in the background. */
  async start(id: string): Promise<ExperimentRead> {
    await this.locks.run(id, async () => {
      const { experiment } = await this.checkStart(id);
      const project = await this.projects.find(experiment.projectId);
      if (!project) throw new ProjectNotFound(experiment.projectId);
      await this.runs.removeAll(id);
      await this.move(experiment, "held", {
        startedAt: this.clock.now(),
        plan: startingPlan(experiment, project),
        commit: null,
        scoredAt: null,
        failure: null,
      });
    });
    this.scoreNext();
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
    return read;
  }

  /** Back to Draft at once, as no try was made; refused unless it has started. */
  async stop(id: string): Promise<ExperimentRead> {
    await this.locks.run(id, async () => {
      await this.checkStop(id);
      await this.endScoringOf(id);
      const { experiment } = await this.kept(id);
      // Its start failed just before it was stopped: that is told instead.
      if (experiment.state === "draft") return;
      await this.removeCheckout(experiment);
      await this.runs.removeAll(id);
      await this.move(experiment, "draft", undefined);
    });
    this.scoreNext();
    return this.experiments.read(id);
  }

  /** Throws what `stop` would refuse, stopping nothing. */
  async checkStop(id: string): Promise<void> {
    const { state } = (await this.kept(id)).experiment;
    if (state === "draft") throw new ExperimentRefused(["It hasn't started."]);
    if (state === "ended") throw new ExperimentRefused(["It has already ended."]);
  }

  /** Stopped first when it goes on. */
  async remove(id: string): Promise<void> {
    await this.locks.run(id, async () => {
      const { experiment } = await this.kept(id);
      await this.endScoringOf(id);
      await this.removeCheckout(experiment);
      await this.repository.remove(id);
      await this.changed(experiment);
    });
    this.scoreNext();
  }

  /** The end of what a run of the start printed; throws ExperimentNotFound. */
  async outputOf(id: string, runId: string): Promise<string | undefined> {
    await this.kept(id);
    return this.runs.output(id, runId);
  }

  /** Waits until nothing goes on in the background. */
  async settled(): Promise<void> {
    while (this.background.size > 0) await Promise.all(this.background);
  }

  private scoreNext(): void {
    this.inBackground("The next Experiment's start wasn't scored.", () =>
      this.locks.runDetached(NEXT_START, () => this.beginNext()),
    );
  }

  private async beginNext(): Promise<void> {
    if (this.shuttingDown || this.going || (await this.alarm.isOn())) return;
    const [next] = startsToScore(await this.started());
    if (!next) return;
    const { id } = next.experiment;
    await this.locks.run(id, async () => {
      const kept = await this.repository.find(id);
      // Stopped or removed since it was chosen, which chooses again itself.
      if (kept?.experiment.state !== "held" || !kept.start) return;
      const { experiment, start } = kept;
      await this.move(experiment, "running", start);
      // Shut down meanwhile, which found no scoring to end: `takeUp` begins it.
      if (this.shuttingDown) return;
      const stop = new AbortController();
      const over = this.scoreStart(experiment, start, stop.signal);
      this.going = { experimentId: id, stop, over };
      this.inBackground(`The start of the Experiment ${id} wasn't scored.`, async () => {
        try {
          await over;
        } finally {
          this.going = undefined;
          this.scoreNext();
        }
      });
    });
  }

  /** Records how it ended, but when it was stopped, as who stopped it says what comes of it. */
  private async scoreStart(
    experiment: Experiment,
    start: ExperimentStart,
    signal: AbortSignal,
  ): Promise<void> {
    let commit: string | null = null;
    let end: ScoringEnd | { readonly kind: "broken"; readonly reason: string };
    try {
      commit = await this.checkouts.openAtBase(experiment);
      if (!signal.aborted) await this.move(experiment, "running", { ...start, commit });
      end = await this.scored(experiment, start.plan, signal);
    } catch (error) {
      this.logger.error(`The scoring of the Experiment ${experiment.id} broke off.`, error);
      const reason = error instanceof Error ? error.message : String(error);
      end = { kind: "broken", reason: `The Office couldn't score it: ${reason}` };
    }
    if (signal.aborted || end.kind === "stopped") return;
    if (end.kind === "scored") {
      await this.move(experiment, "running", { ...start, commit, scoredAt: this.clock.now() });
      return;
    }
    const failure: StartFailure =
      end.kind === "failed"
        ? { ...end.failure, runId: end.runId }
        : { reason: end.reason, runId: null };
    await this.removeCheckout(experiment);
    await this.move(experiment, "draft", { ...start, commit, failure });
  }

  private scored(
    experiment: Experiment,
    plan: ScoringPlan,
    signal: AbortSignal,
  ): Promise<ScoringEnd> {
    const log: ScoringLog = {
      began: async (position, step) => {
        const id = randomUUID();
        const startedAt = this.clock.now();
        await this.runs.add(experiment.id, { id, position, step, startedAt, end: null });
        await this.changed(experiment);
        return id;
      },
      ended: async (runId, end) => {
        await this.runs.end(runId, { ...end, endedAt: this.clock.now() });
        await this.changed(experiment);
      },
    };
    return this.scorer.score(plan, this.checkouts.placeOf(experiment), log, signal);
  }

  private holdForAlarm(): Promise<void> {
    return this.locks.runDetached(NEXT_START, async () => {
      const { going } = this;
      // Turned off again meanwhile: the scoring goes on as it is.
      if (!going || !(await this.alarm.isOn())) return;
      await this.hold(going.experimentId);
    });
  }

  /** While its start is scored; its runs so far go, as it is scored again from its start. */
  private hold(id: string): Promise<void> {
    return this.locks.run(id, async () => {
      await this.endScoringOf(id);
      const kept = await this.repository.find(id);
      if (kept?.experiment.state !== "running" || kept.start?.scoredAt !== null) return;
      await this.runs.removeAll(id);
      await this.move(kept.experiment, "held", { ...kept.start, commit: null });
    });
  }

  private async endScoringOf(id: string): Promise<void> {
    const { going } = this;
    if (going?.experimentId !== id) return;
    going.stop.abort();
    // Its failure is logged by the background work that follows it.
    await going.over.catch(() => undefined);
  }

  /** A worktree left behind is replaced by the Experiment's next start. */
  private async removeCheckout(experiment: Experiment): Promise<void> {
    await this.checkouts.remove(experiment).catch((error: unknown) => {
      this.logger.error(`The worktree of the Experiment ${experiment.id} wasn't removed.`, error);
    });
  }

  private async move(
    experiment: Experiment,
    state: ExperimentState,
    start: ExperimentStart | undefined,
  ): Promise<void> {
    await this.repository.saveStart(experiment.id, state, start);
    await this.changed(experiment);
  }

  private changed({ projectId, id }: Experiment): Promise<void> {
    return this.events.publish(new ExperimentChanged(projectId, id));
  }

  private async started(): Promise<StartedExperiment[]> {
    return startedAmong(await this.repository.list());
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
