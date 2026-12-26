import { Injectable, Logger } from "@nestjs/common";
import { Schedule } from "../../../platform/schedule/schedule.js";
import { usageWindowWords } from "../../engine/index.js";
import { ExperimentRefused } from "../domain/experiment-refused.js";
import { finishedAmong, type Try } from "../domain/experiment-try.js";
import type { Experiment } from "../domain/experiment.js";
import { needsAFreshLook } from "../domain/tries-end.js";
import { mayChange, type WhatMayChange } from "../domain/what-may-change.js";
import { ExperimentAgents } from "../ports/experiment-agents.js";
import { ExperimentCheckouts } from "../ports/experiment-checkouts.js";
import { ExperimentRepository } from "../ports/experiment-repository.js";
import { TryRepository } from "../ports/try-repository.js";
import { ChangeableFiles } from "./changeable-files.js";
import { ExperimentMoves, WAITS_ITS_TURN, type Stopped } from "./experiment-moves.js";
import { TryBriefs, type TryTexts } from "./try-briefs.js";
import { UsageHolds } from "./usage-holds.js";
import type { TryingExperiment } from "./try-scoring.js";
import { TrySession } from "./try-session.js";

/** What stops a going Experiment: `yield` at the next safe point, `cut` at once. */
export interface StopSignals {
  readonly yield: AbortSignal;
  readonly cut: AbortSignal;
}

/** A try's change and why it should help, in the Agent's words. */
export interface ChangeWords {
  readonly change: string;
  readonly reason: string;
}

/** The time an Agent has for a try (spec 2.21, "A try"). */
const TRY_MINUTES = 60;
const FAILED_TURNS_IN_A_ROW = 3;
const CHANGE_CHARACTERS = 200;

/** The one try an Agent works on now, which its Office tools and its edits reach. */
class TryAtWork {
  /** Set once the try is finished or undone, or the tries are ended: the Agent's part is over. */
  over = false;
  editsRefused = false;
  sentBack: boolean;
  private closed = false;
  /** The last call that writes, which the next one waits for. */
  private writing: Promise<unknown> = Promise.resolve();

  constructor(
    readonly experiment: Experiment,
    readonly made: Try,
  ) {
    this.sentBack = made.sentBack;
  }

  /** Runs one write at a time; refused once the work on the try has stopped. */
  write<Result>(work: () => Promise<Result>): Promise<Result> {
    const written = this.writing.then(() => {
      if (this.closed) throw new ExperimentRefused(["This try is no longer worked on."]);
      return work();
    });
    this.writing = written.catch(() => undefined);
    return written;
  }

  async written(): Promise<void> {
    await this.writing;
  }

  /** Refuses every later write and waits for the one going on. */
  async close(): Promise<void> {
    this.editsRefused = true;
    this.closed = true;
    await this.writing;
  }
}

/**
 * The Agent's part of a try (spec 2.21, "Who runs the tries"): opens its session in the
 * Experiment's Thread and goes on turn by turn until `finish_try` or `end_tries`, or what stops it.
 */
@Injectable()
export class TryMaking {
  private readonly logger = new Logger(TryMaking.name);
  /** One Experiment goes on at a time, Office-wide. */
  private atWork: TryAtWork | undefined;

  constructor(
    private readonly repository: ExperimentRepository,
    private readonly tries: TryRepository,
    private readonly checkouts: ExperimentCheckouts,
    private readonly agents: ExperimentAgents,
    private readonly briefs: TryBriefs,
    private readonly changeable: ChangeableFiles,
    private readonly usage: UsageHolds,
    private readonly moves: ExperimentMoves,
    private readonly clock: Schedule,
  ) {}

  /** Undefined once the Agent's part is over, as the record then says; otherwise how it stopped. */
  async make(
    trying: TryingExperiment,
    tries: readonly Try[],
    made: Try,
    signals: StopSignals,
    { justBegun }: { readonly justBegun: boolean },
  ): Promise<Stopped | undefined> {
    const { experiment, start } = trying;
    if (!(await this.checkouts.isOpen(experiment))) {
      await this.checkouts.openAt(experiment, made.parent);
    }
    const allowed = await this.changeable.of(experiment, start);
    const texts = await this.briefs.textsFor(trying, tries, made, allowed);
    const work = new TryAtWork(experiment, made);
    this.atWork = work;
    const session = new TrySession(this.agents, this.repository, this.logger, {
      trying,
      texts,
      editRefusal: (path) => editRefusal(work, allowed, path),
    });
    const cut = () => session.cutOff();
    signals.cut.addEventListener("abort", cut);
    if (signals.cut.aborted) cut();
    const timeUp = this.clock.once(
      `The time of a try of the Experiment ${experiment.id}`,
      new Date(this.clock.now().getTime() + TRY_MINUTES * 60_000),
      () => {
        session.outOfTime = true;
        session.cutOff();
        return Promise.resolve();
      },
    );
    const results = finishedAmong(tries).map(({ result }) => result);
    const fresh = justBegun && (trying.progress.sessionFull || needsAFreshLook(results));
    try {
      await session.open({ fresh, work: justBegun ? texts.next : texts.goOn(undefined) });
      return await this.untilOver(trying, work, session, texts, signals);
    } finally {
      timeUp.cancel();
      signals.cut.removeEventListener("abort", cut);
      await work.close();
      this.atWork = undefined;
      await session.end();
    }
  }

  /** `finish_try`: what the Agent is answered. Throws ExperimentRefused when it makes no try now. */
  finishTry(experimentId: string, words: ChangeWords): Promise<string> {
    const work = this.workOf(experimentId);
    return work.write(() => {
      if (work.over) throw new ExperimentRefused(["This try is already over: end your turn."]);
      return this.finish(work, words, { mayGoOn: true });
    });
  }

  /** `end_tries`; a try finished in the same turn is still scored first. */
  endTries(experimentId: string, why: string): Promise<string> {
    const work = this.workOf(experimentId);
    return work.write(async () => {
      work.over = true;
      work.editsRefused = true;
      await this.repository.saveProgress(experimentId, { endWords: why });
      return "The tries end here. End your turn.";
    });
  }

  private async untilOver(
    trying: TryingExperiment,
    work: TryAtWork,
    session: TrySession,
    texts: TryTexts,
    signals: StopSignals,
  ): Promise<Stopped | undefined> {
    let failures = 0;
    let askedForTool = false;
    let askedToFinish = false;
    for (;;) {
      const { usedUpWindow, problem } = await session.turnEnd();
      await work.written();
      if (work.over) return undefined;
      if (signals.yield.aborted) return WAITS_ITS_TURN;
      if (session.outOfTime) {
        return this.undo(work, `No change in ${TRY_MINUTES} minutes.`);
      }
      const hold = await this.usage.of(trying, { underWay: true });
      if (hold) return { kind: "held", hold };
      if (session.isPastHardLimit()) {
        await session.restart();
        continue;
      }
      if (askedToFinish) return this.asItStands(work, session);
      if (session.isBudgetSpent()) {
        askedToFinish = true;
        session.send(texts.budgetSpent, "The Experiment's budget in tokens is spent.");
        continue;
      }
      if (usedUpWindow) {
        const reason = `Usage window used up (${usageWindowWords(usedUpWindow.window)})`;
        return { kind: "held", hold: { reason, until: usedUpWindow.resetsAt, heldFor: null } };
      }
      if (problem !== undefined) {
        failures += 1;
        if (failures >= FAILED_TURNS_IN_A_ROW) {
          const reason = `its engine failed ${failures} turns in a row: ${problem}`;
          return this.moves.end(work.experiment, "failed", reason);
        }
        await session.reopen(texts.goOn(undefined));
        continue;
      }
      failures = 0;
      if (askedForTool) return this.asItStands(work, session);
      askedForTool = true;
      session.send(texts.needsTool, "The turn ended with the try neither finished nor ended.");
    }
  }

  /** Scored as the Agent left it, its change and reason taken from its last words. */
  private async asItStands(work: TryAtWork, session: TrySession): Promise<undefined> {
    const words = (await session.lastWords())?.trim() ?? "";
    const [firstLine = ""] = words.split("\n");
    const change = firstLine.slice(0, CHANGE_CHARACTERS) || "No words on the change";
    await work.write(() => this.finish(work, { change, reason: words }, { mayGoOn: false }));
  }

  private async finish(
    work: TryAtWork,
    { change, reason }: ChangeWords,
    { mayGoOn }: { readonly mayGoOn: boolean },
  ): Promise<string> {
    const { experiment, made } = work;
    // Before the version is recorded, so no edit made in the same turn is lost beside it.
    work.editsRefused = true;
    const commit = await this.checkouts.recordVersion(experiment, {
      name: String(made.number),
      parent: made.parent,
      message: `Try ${made.number}: ${change}`,
    });
    if (commit !== made.parent) {
      const recorded = { state: "scoring", commit, change, reason } as const;
      await this.tries.save(experiment.id, made.number, recorded);
      work.over = true;
      await this.moves.changed(experiment);
      return "The Office scores this try now. End your turn: how it went comes as your next message.";
    }
    if (mayGoOn && !work.sentBack) {
      await this.tries.save(experiment.id, made.number, { sentBack: true });
      work.sentBack = true;
      work.editsRefused = false;
      return "Nothing changed in the worktree, so there is nothing to score. Make the change, then call finish_try again; with nothing changed again, the try is undone.";
    }
    await this.undo(work, "Changed nothing.", { change, reason });
    return "Nothing changed, so the try is undone. End your turn.";
  }

  private async undo(work: TryAtWork, why: string, words?: ChangeWords): Promise<undefined> {
    await this.tries.save(work.experiment.id, work.made.number, {
      ...words,
      state: "finished",
      result: "undone",
      why,
      finishedAt: this.clock.now(),
    });
    work.over = true;
    await this.moves.changed(work.experiment);
  }

  private workOf(experimentId: string): TryAtWork {
    const { atWork } = this;
    if (atWork?.experiment.id === experimentId) return atWork;
    throw new ExperimentRefused(["No try is being made now."]);
  }
}

function editRefusal(work: TryAtWork, allowed: WhatMayChange, path: string): string | undefined {
  if (work.editsRefused) return "This try is over, so nothing more changes in it.";
  if (mayChange(allowed, path)) return undefined;
  return `${path} may not change in this Experiment: only the files your Brief lists may.`;
}
