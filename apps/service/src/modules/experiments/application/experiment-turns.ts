import { Injectable } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import {
  firstHoldOver,
  NO_HOLD,
  sameHold,
  standsUntilOver,
  type Hold,
} from "../domain/experiment-hold.js";
import {
  goingOnInOrder,
  startedAmong,
  type StartedExperiment,
} from "../domain/experiment-start.js";
import { runningAmong, triesHaveEnded } from "../domain/experiment-try.js";
import type { Experiment } from "../domain/experiment.js";
import { ExperimentRepository } from "../ports/experiment-repository.js";
import { ExperimentRoom } from "../ports/experiment-room.js";
import { TryRepository } from "../ports/try-repository.js";
import { ExperimentLocks } from "./experiment-locks.js";
import { ExperimentMoves } from "./experiment-moves.js";
import { RunningFinalChecks } from "./running-final-checks.js";
import { UsageHolds } from "./usage-holds.js";

export interface Turn {
  /** The one started first that nothing holds. */
  readonly next: Experiment | undefined;
  /** What holds each of the others by itself, by Experiment id. */
  readonly holds: ReadonlyMap<string, Hold>;
  /** When the first of these holds is over; undefined when none says. */
  readonly holdOver: Date | undefined;
}

/**
 * Whose turn it is, weighed anew each time: the room normal Tasks leave and the usage caps, one
 * held by them not holding up those behind it (spec 2.21, "States"). Records what holds the others.
 */
@Injectable()
export class ExperimentTurns {
  constructor(
    private readonly repository: ExperimentRepository,
    private readonly tries: TryRepository,
    private readonly room: ExperimentRoom,
    private readonly usage: UsageHolds,
    private readonly finalChecks: RunningFinalChecks,
    private readonly moves: ExperimentMoves,
    private readonly locks: ExperimentLocks,
    private readonly clock: Schedule,
  ) {}

  async choose(): Promise<Turn> {
    let next: Experiment | undefined;
    const holds = new Map<string, Hold>();
    for (const started of goingOnInOrder(startedAmong(await this.repository.list()))) {
      const { experiment } = started;
      const hold = await this.holdOf(started);
      if (hold) holds.set(experiment.id, hold);
      if (hold || next) await this.record(started, hold ?? NO_HOLD);
      else next = experiment;
    }
    return { next, holds, holdOver: firstHoldOver([...holds.values()], this.clock.now()) };
  }

  /** What takes the room it needs; undefined while there is room. */
  async roomHoldOf(experiment: Experiment): Promise<Hold | undefined> {
    const taker = await this.room.takenBy(
      experiment,
      this.finalChecks.runEnvironmentOf(experiment.id),
    );
    if (taker === undefined) return undefined;
    return { reason: `Gave way to ${taker}`, until: null, heldFor: "gave-way" };
  }

  private async holdOf(started: StartedExperiment): Promise<Hold | undefined> {
    const { experiment, progress } = started;
    if (experiment.state === "held" && standsUntilOver(progress.hold, this.clock.now())) {
      return progress.hold;
    }
    const noRoom = await this.roomHoldOf(experiment);
    if (noRoom) return noRoom;
    // Its final check is a scoring too.
    if (triesHaveEnded(progress)) return undefined;
    // What is left of its try is a scoring, which spends nothing on the engine.
    const running = runningAmong(await this.tries.of(experiment.id));
    if (running?.state === "scoring") return undefined;
    return this.usage.of(started, { underWay: false });
  }

  /** The one going on is left alone: it records its own hold as it stops. */
  private async record({ experiment, progress }: StartedExperiment, hold: Hold): Promise<void> {
    if (experiment.state !== "held" || sameHold(progress.hold, hold)) return;
    await this.locks.run(experiment.id, async () => {
      // Stopped or removed since it was read.
      if ((await this.repository.find(experiment.id))?.experiment.state !== "held") return;
      await this.moves.hold(experiment, hold);
    });
  }
}
