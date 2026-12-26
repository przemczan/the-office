import { NO_HOLD, type Hold } from "./experiment-hold.js";
import type { ScoringRun } from "./experiment-start.js";
import type { ExperimentResult, TryResult } from "./tries-end.js";
import type { Measured } from "./scoring.js";
import type { TryCheck } from "./try-judgement.js";

/** How far a try is: the Agent works on it, The Office scores it, or it is over. */
export type TryState = "making" | "scoring" | "finished" | "not-finished";

/** One change to the code and what came of it (spec 2.21, "A try"). */
export interface Try {
  /** From 1. */
  readonly number: number;
  readonly state: TryState;
  readonly startedAt: Date;
  /** The commit of the best version it started from. */
  readonly parent: string;
  /** Its own version, recorded as the Agent finished it; null until then, or with no change. */
  readonly commit: string | null;
  readonly change: string;
  readonly reason: string;
  /** Whether it was sent back to the Agent once, as nothing had changed. */
  readonly sentBack: boolean;
  /** How many restarts of The Office came during it. */
  readonly restarts: number;
  readonly finishedAt: Date | null;
  /** Null until it is finished, and for one that never was. */
  readonly result: TryResult | null;
  /** Why it was undone or has no score; null for one kept. */
  readonly why: string | null;
  readonly score: Measured | null;
  /** The best's score measured beside it; null when it was held against the one kept. */
  readonly best: Measured | null;
  /** Its score as it stands beside the start. */
  readonly standing: number | null;
  /** In the order of the plan's checks; empty before they were judged. */
  readonly checks: readonly TryCheck[];
}

export interface FinishedTry extends Try {
  readonly result: TryResult;
}

/** One command run while a try was scored, `ofBest` when it scored the best beside it. */
export interface TryRun extends ScoringRun {
  readonly ofBest: boolean;
}

/** How far an Experiment's tries are, beside the tries themselves. */
export interface TriesProgress {
  /** The Thread of its Agent; null before the first try. */
  readonly threadId: string | null;
  readonly varying: boolean;
  /** How much runs of the same code differed, in %; null while it is steady, or on a median of 0. */
  readonly spread: number | null;
  readonly stopAfterTry: boolean;
  /** Cache reads left out. */
  readonly tokensSpent: number;
  /** Whether the Agent's session passed the Soft limit, so the next try starts a fresh one. */
  readonly sessionFull: boolean;
  readonly hold: Hold;
  /** How often it was stopped to give way (spec 2.21, "Giving way"). */
  readonly gaveWay: number;
  /** Until when a user let it go on past its usage cap; null while nobody did. */
  readonly capLiftedUntil: Date | null;
  /** Why the Agent has no idea left, in its words. */
  readonly endWords: string | null;
  /** Set with `endReason` as the tries end, before the final check; `endedAt` comes after it. */
  readonly result: ExperimentResult | null;
  readonly endReason: string | null;
  readonly endedAt: Date | null;
}

export const NO_PROGRESS: TriesProgress = {
  threadId: null,
  varying: false,
  spread: null,
  stopAfterTry: false,
  tokensSpent: 0,
  sessionFull: false,
  hold: NO_HOLD,
  gaveWay: 0,
  capLiftedUntil: null,
  endWords: null,
  result: null,
  endReason: null,
  endedAt: null,
};

/** Whether no further try begins: it has ended, or only its final check is left. */
export function triesHaveEnded({ endReason }: Pick<TriesProgress, "endReason">): boolean {
  return endReason !== null;
}

/** A try just begun on the version at `parent`. */
export function begunTry(number: number, parent: string, startedAt: Date): Try {
  return {
    number,
    state: "making",
    startedAt,
    parent,
    commit: null,
    change: "",
    reason: "",
    sentBack: false,
    restarts: 0,
    finishedAt: null,
    result: null,
    why: null,
    score: null,
    best: null,
    standing: null,
    checks: [],
  };
}

export function finishedAmong(tries: readonly Try[]): FinishedTry[] {
  return tries.filter((each): each is FinishedTry => each.result !== null);
}

/** The one try going on; undefined between two. */
export function runningAmong(tries: readonly Try[]): Try | undefined {
  return tries.find(({ state }) => state === "making" || state === "scoring");
}

/** The best version so far, which is the last try kept; undefined while that is the start. */
export function bestAmong(tries: readonly Try[]): FinishedTry | undefined {
  return finishedAmong(tries).findLast(({ result }) => result === "kept");
}
