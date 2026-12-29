import { routesFollowed, type FollowedRoute } from "./pipeline-walk.js";
import type { Stage } from "./stage.js";
import type { StageRun } from "./stage-run.js";
import { isReadyToPublishGate } from "./ready-to-publish-gate.js";
import {
  consultationWords,
  decisionWords,
  gateWords,
  noRecordWords,
  pausedWords,
  queueWords,
  runEnvironmentWaitWords,
  runWords,
  timelineStageName,
} from "./task-timeline-words.js";

/**
 * A Task's Timeline (spec §2.1.8): each of its starts cut into stretches, every minute of one kind.
 * Every reason a time has is a claim on it; where claims overlap, the first of `KINDS_BY_PRIORITY`
 * counts and the others are told as also holding.
 */

/** The kinds, the one that counts when two hold before the other. */
export const KINDS_BY_PRIORITY = [
  "working",
  "retrying",
  "paused",
  "waiting-on-you",
  "with-consultant",
  "queued",
  "no-record",
] as const;
export type TimelineKind = (typeof KINDS_BY_PRIORITY)[number];

/**
 * A gap shorter than this is The Office's own step between two runs, such as its commit, so it
 * belongs to what came before; and a second reason held shorter isn't told.
 */
const SHORTEST_TOLD_MS = 60_000;

/** A Task's move between states, `by` naming who or what made it ("the user Ann", "the fire alarm"). */
export interface TaskMove {
  /** Undefined for the Task's creation. */
  readonly from: string | undefined;
  readonly to: string;
  readonly at: Date;
  readonly by: string;
  /** Whether the queue started it, as its turn came. */
  readonly byTheQueue: boolean;
}

/** A Task's stay in the queue for Start; `leftAt` undefined while it is there, or when not kept. */
export interface TaskQueueStay {
  readonly joinedAt: Date;
  readonly leftAt: Date | undefined;
  /** Why it waited, in order: one more each time that changed. */
  readonly waits: readonly { readonly reasons: readonly string[] }[];
}

/** What Work keeps of a Task's times. */
export interface TaskTimes {
  /** In the order they were made. */
  readonly moves: readonly TaskMove[];
  readonly queueStays: readonly TaskQueueStay[];
  /** Whether it is a Publishing Task, which waits for its blockers before its next Stage. */
  readonly publishingTask: boolean;
}

/** A Decision the Task's walk waited on, with whom it waited on in turn. */
export interface TaskDecisionTimes {
  readonly id: string;
  /** The Thread it was asked in. */
  readonly threadId: string;
  readonly question: string;
  readonly waits: readonly DecisionWait[];
}

/** One party a Decision waited on; `to` undefined while it does. */
export interface DecisionWait {
  /** Undefined for the user. */
  readonly consultant: { readonly name: string; readonly threadId: string | undefined } | undefined;
  readonly from: Date;
  readonly to: Date | undefined;
}

export type TimelineTarget =
  | { readonly kind: "run"; readonly runId: string; readonly stageKey: string }
  | {
      readonly kind: "decision" | "consultation";
      readonly threadId: string;
      readonly decisionId: string;
    };

interface Period {
  readonly from: Date;
  readonly to: Date;
}

interface Told {
  readonly kind: TimelineKind;
  /** Undefined in the queue for Start. */
  readonly stageKey: string | undefined;
  readonly round: number | undefined;
  readonly what: string;
  readonly opens: TimelineTarget | undefined;
}

type Claim = Told & Period;

export interface TimelineStretch extends Claim {
  readonly also: readonly (Period & { readonly kind: TimelineKind; readonly what: string })[];
}

export interface TimelineStart extends Period {
  readonly number: number;
  readonly running: boolean;
  readonly startedOver: { readonly by: string; readonly at: Date } | undefined;
  readonly planning: readonly Period[];
  readonly stretches: readonly TimelineStretch[];
  readonly partlyKept: boolean;
}

/** A Stage the Timeline names. */
export type TimelineStage = Pick<Stage, "key" | "name" | "kind">;

export interface TaskTimeline {
  readonly stages: readonly TimelineStage[];
  readonly starts: readonly TimelineStart[];
}

export interface TimelineRecords {
  readonly stages: readonly Stage[];
  /** Every run of the Task, oldest first, those of earlier starts too. */
  readonly runs: readonly StageRun[];
  readonly times: TaskTimes;
  readonly decisions: readonly TaskDecisionTimes[];
  readonly now: Date;
}

/** The Task's Stages, then those only its runs name, as they left its Pipeline or are The Office's. */
export function timelineStages(
  stages: readonly Stage[],
  runs: readonly StageRun[],
): readonly TimelineStage[] {
  const own = stages.map(({ key, name, kind }) => ({ key, name, kind }));
  const others = new Map<string, TimelineStage>();
  for (const run of runs) {
    const { stageKey: key } = run;
    if (own.some((stage) => stage.key === key)) continue;
    const kind = isReadyToPublishGate({ key }) || isGateRun(stages, run) ? "gate" : "agent";
    others.set(key, { key, name: timelineStageName(stages, key), kind });
  }
  return [...own, ...others.values()];
}

/** The Task's starts, the first one first; none for a Task that hasn't started. */
export function taskTimeline(records: TimelineRecords): readonly TimelineStart[] {
  const spans = startSpans(records);
  return spans.map((span, index) => {
    const before = spans[index - 1];
    const runs = records.runs.filter(
      ({ startedAt }) => startedAt >= span.from && (!span.ended || startedAt <= span.to),
    );
    const { moves } = records.times;
    const stay = stayBefore(records.times.queueStays, span.from, before?.to);
    const from = stay?.joinedAt ?? span.from;
    const startedOver =
      before &&
      records.runs.findLast((run) => isBefore(run, span) && !isBefore(run, before))?.startedOver;
    return {
      number: index + 1,
      from,
      to: span.to,
      running: !span.ended,
      startedOver: startedOver && { by: startedOver.byUser.name, at: new Date(startedOver.at) },
      planning: periodsIn(moves, ({ to }) => to === "planning", from).filter(
        (period) => !before || period.from >= before.to,
      ),
      stretches: stretchesOf(records, runs, stay, { from, to: span.to }, span.from),
      partlyKept:
        runs.some(({ runEnvironmentWaits }) => runEnvironmentWaits === undefined) ||
        (stay === undefined &&
          moves.some(({ at, byTheQueue }) => byTheQueue && at.getTime() === span.from.getTime())),
    };
  });
}

function isBefore({ startedAt }: StageRun, { from }: Period): boolean {
  return startedAt < from;
}

const STARTED_STATES: ReadonlySet<string> = new Set([
  "in-progress",
  "waiting-on-you",
  "paused",
  "parked",
]);

interface StartSpan extends Period {
  readonly ended: boolean;
}

/**
 * From when to when each start went, by the Task's moves into and out of the started states. A
 * Task whose Start came before its moves were kept begins at its first run.
 */
function startSpans({ runs, times: { moves }, now }: TimelineRecords): readonly StartSpan[] {
  const spans: StartSpan[] = [];
  const firstRunSince = (since: Date | undefined): Date | undefined =>
    runs.find(({ startedAt }) => !since || startedAt >= since)?.startedAt;
  let open: Date | undefined;
  for (const { from, to, at } of moves) {
    const wasStarted = from !== undefined && STARTED_STATES.has(from);
    if (open === undefined && wasStarted) {
      const ran = firstRunSince(spans.at(-1)?.to);
      if (ran && ran < at) open = ran;
    }
    if (STARTED_STATES.has(to)) {
      if (to === "in-progress" || to === "waiting-on-you") open ??= at;
    } else if (open) {
      spans.push({ from: open, to: at, ended: true });
      open = undefined;
    }
  }
  if (open) return [...spans, { from: open, to: now, ended: false }];
  const [first] = runs;
  const last = runs.at(-1);
  if (spans.length > 0 || !first || !last) return spans;
  return [{ from: first.startedAt, to: last.endedAt ?? now, ended: last.endedAt !== undefined }];
}

/** The stay in the queue the Start at `start` ended; undefined when it didn't queue, or isn't kept. */
function stayBefore(
  stays: readonly TaskQueueStay[],
  start: Date,
  previousEnd: Date | undefined,
): TaskQueueStay | undefined {
  return stays.findLast(
    ({ joinedAt, leftAt }) =>
      joinedAt <= start &&
      (!previousEnd || joinedAt >= previousEnd) &&
      // One that left the queue before was taken out of it, not started.
      (!leftAt || leftAt >= start),
  );
}

/** The periods a move `begins` until the next move, up to `end`. */
function periodsIn(
  moves: readonly TaskMove[],
  begins: (move: TaskMove) => boolean,
  end: Date,
): (Period & { readonly move: TaskMove })[] {
  return moves.flatMap((move, index) => {
    const to = earliest(moves[index + 1]?.at ?? end, end);
    return begins(move) && move.at < to ? [{ from: move.at, to, move }] : [];
  });
}

interface RoundedRun {
  readonly run: StageRun;
  readonly round: number;
  readonly route: FollowedRoute | undefined;
  /** When the next run began, or the start ended. */
  readonly until: Date;
}

/**
 * Each run with its Stage's round: one arrival of the walk at the Stage, so a run going on after a
 * Decision, a Pause or a used-up window, left by no route, is the same round, as on the rail.
 */
function roundedRuns(
  stages: readonly Stage[],
  runs: readonly StageRun[],
  end: Date,
): readonly RoundedRun[] {
  const routes = routesFollowed(
    stages,
    runs.map((run) => ({ ...run, startedOver: undefined })),
  );
  const rounds = new Map<string, number>();
  return runs.map((run, index) => {
    const before = runs[index - 1];
    const { stageKey } = run;
    const comesAgain = before?.stageKey !== stageKey || routes.get(before.id)?.to === stageKey;
    const round = (rounds.get(stageKey) ?? 0) + (comesAgain ? 1 : 0);
    rounds.set(stageKey, round);
    const until = earliest(runs[index + 1]?.startedAt ?? end, end);
    return { run, round, route: routes.get(run.id), until };
  });
}

function stretchesOf(
  { stages, times, decisions, now }: TimelineRecords,
  runs: readonly StageRun[],
  stay: TaskQueueStay | undefined,
  whole: Period,
  startedAt: Date,
): readonly TimelineStretch[] {
  const rounded = roundedRuns(stages, runs, whole.to);
  /** The Stage a wait at `at` was at: the last one run by then, or the first one. */
  const placeAt = (at: Date): Pick<Told, "stageKey" | "round"> => {
    const last = rounded.findLast(({ run }) => run.startedAt <= at) ?? rounded[0];
    return { stageKey: last?.run.stageKey ?? stages[0]?.key, round: last?.round ?? 1 };
  };
  const consulted = decisions.flatMap(({ waits }) =>
    waits.flatMap(({ consultant, from, to }) => (consultant ? [{ from, to: to ?? now }] : [])),
  );
  const known = [
    ...rounded.flatMap((one) =>
      isGateRun(stages, one.run)
        ? gateClaims(stages, one, times.moves, consulted)
        : runClaims(stages, one, now),
    ),
    ...pauseClaims(times.moves, rounded, placeAt, whole.to),
    ...decisions.flatMap((decision) => decisionClaims(decision, placeAt, now)),
    ...queueClaims(times.queueStays, stay, startedAt, placeAt, whole),
  ];
  return withGapsTold(
    swept([...known, ...unexplainedWaits(times.moves, known, placeAt, whole.to)], whole),
    whole,
    (gap) => {
      const next = rounded.find(({ run }) => run.startedAt >= gap.to);
      const place = next ? { stageKey: next.run.stageKey, round: next.round } : placeAt(gap.from);
      return times.publishingTask && runs.some((run) => isBefore(run, gap))
        ? {
            ...place,
            kind: "queued",
            what: "It waited for a Task it depends on.",
            opens: undefined,
          }
        : {
            ...place,
            kind: "no-record",
            what: noRecordWords(
              stages,
              rounded.findLast(({ run }) => isBefore(run, gap))?.run,
              next?.run,
            ),
            opens: undefined,
          };
    },
  );
}

/** Whether the run is a Gate's, The Office's own wait before publishing included. */
function isGateRun(stages: readonly Stage[], { stageKey, gateAction }: StageRun): boolean {
  return gateAction !== undefined || stages.find(({ key }) => key === stageKey)?.kind === "gate";
}

/** A run's work, its waits for a run environment and its routes' condition commands told apart. */
function runClaims(
  stages: readonly Stage[],
  { run, round, route, until }: RoundedRun,
  now: Date,
): Claim[] {
  const waits = [
    ...(run.runEnvironmentWaits ?? []).map(({ from, to }) => ({
      from: new Date(from),
      to: new Date(to),
    })),
    ...(run.waitingSince ? [{ from: run.waitingSince, to: now }] : []),
  ];
  const place = {
    stageKey: run.stageKey,
    round,
    opens: { kind: "run", runId: run.id, stageKey: run.stageKey },
  } as const;
  const work: Told = {
    ...place,
    kind: round > 1 ? "retrying" : "working",
    what: runWords(stages, run, route),
  };
  return [
    ...without({ from: run.startedAt, to: workedUntil(run, waits, until) }, waits).map(
      (period) => ({ ...work, ...period }),
    ),
    ...waits.map((period) => ({
      ...place,
      ...period,
      kind: "queued" as const,
      what: runEnvironmentWaitWords(),
    })),
  ];
}

/** When the run's work ended, the commands its routes' conditions ran after it included. */
function workedUntil(run: StageRun, waits: readonly Period[], until: Date): Date {
  if (!run.endedAt) return until;
  const { endedAt } = run;
  const after = [
    ...run.commandRuns
      .filter(({ condition }) => condition !== undefined)
      .map(({ durationMs }) => durationMs),
    ...waits.filter(({ from }) => from >= endedAt).map(({ from, to }) => +to - +from),
  ];
  return earliest(new Date(after.reduce((at, ms) => at + ms, +endedAt)), until);
}

/** A Gate's wait, from its run until the user acted, less what a Consultant had it for. */
function gateClaims(
  stages: readonly Stage[],
  { run, round, until }: RoundedRun,
  moves: readonly TaskMove[],
  consulted: readonly Period[],
): Claim[] {
  const acted = moves.findLast(
    ({ from, to, at }) =>
      from === "waiting-on-you" && !HELD_STATES.has(to) && at >= run.startedAt && at <= until,
  );
  const wait = { from: run.startedAt, to: acted?.at ?? until };
  const byAPerson = run.decisions.some(({ kind }) => kind === "gate");
  return without(wait, byAPerson ? consulted : []).map((period) => ({
    kind: "waiting-on-you",
    stageKey: run.stageKey,
    round,
    what: gateWords(stages, run),
    opens: { kind: "run", runId: run.id, stageKey: run.stageKey },
    ...period,
  }));
}

const HELD_STATES: ReadonlySet<string> = new Set(["paused", "parked"]);

function pauseClaims(
  moves: readonly TaskMove[],
  rounded: readonly RoundedRun[],
  placeAt: PlaceAt,
  end: Date,
): Claim[] {
  return periodsIn(moves, ({ to }) => HELD_STATES.has(to), end).map(({ from, to, move }) => {
    const held = rounded.findLast(({ run }) => run.startedAt <= from)?.run;
    return {
      kind: "paused",
      ...placeAt(from),
      what: pausedWords(move, held),
      opens: held && { kind: "run", runId: held.id, stageKey: held.stageKey },
      from,
      to,
    };
  });
}

type PlaceAt = (at: Date) => Pick<Told, "stageKey" | "round">;

function decisionClaims(
  { id, threadId, question, waits }: TaskDecisionTimes,
  placeAt: PlaceAt,
  now: Date,
): Claim[] {
  return waits.map(({ consultant, from, to }) => ({
    ...placeAt(from),
    from,
    to: to ?? now,
    ...(consultant
      ? {
          kind: "with-consultant" as const,
          what: consultationWords(consultant.name, question),
          opens: consultant.threadId
            ? { kind: "consultation" as const, threadId: consultant.threadId, decisionId: id }
            : { kind: "decision" as const, threadId, decisionId: id },
        }
      : {
          kind: "waiting-on-you" as const,
          what: decisionWords(question),
          opens: { kind: "decision" as const, threadId, decisionId: id },
        }),
  }));
}

/** The stay its Start ended, and each a Parked Task's resume made within the start. */
function queueClaims(
  stays: readonly TaskQueueStay[],
  first: TaskQueueStay | undefined,
  startedAt: Date,
  placeAt: PlaceAt,
  whole: Period,
): Claim[] {
  return stays
    .filter((stay) => stay === first || (stay.joinedAt >= startedAt && stay.joinedAt < whole.to))
    .map((stay) => ({
      kind: "queued",
      ...(stay === first ? { stageKey: undefined, round: undefined } : placeAt(stay.joinedAt)),
      what: queueWords(stay.waits),
      opens: undefined,
      from: stay.joinedAt,
      to: stay === first ? startedAt : (stay.leftAt ?? whole.to),
    }));
}

/** The times the Task's state says it waited on the user and no Gate or Decision tells why. */
function unexplainedWaits(
  moves: readonly TaskMove[],
  known: readonly Claim[],
  placeAt: PlaceAt,
  end: Date,
): Claim[] {
  return periodsIn(moves, ({ to }) => to === "waiting-on-you", end)
    .flatMap((period) => without(period, known))
    .map((period) => ({
      kind: "waiting-on-you",
      ...placeAt(period.from),
      what: "It waited on you.",
      opens: undefined,
      ...period,
    }));
}

/** `period` less each of `taken`, in order. */
function without({ from, to }: Period, taken: readonly Period[]): Period[] {
  return taken.reduce<Period[]>(
    (left, cut) =>
      left.flatMap((part) =>
        [
          { from: part.from, to: earliest(part.to, cut.from) },
          { from: latest(part.from, cut.to), to: part.to },
        ].filter((rest) => rest.from < rest.to),
      ),
    from < to ? [{ from, to }] : [],
  );
}

/** The claims cut so each moment within `whole` has one, the others told as also holding. */
function swept(claims: readonly Claim[], whole: Period): TimelineStretch[] {
  const inside = claims
    .map((claim) => ({
      claim,
      from: latest(claim.from, whole.from),
      to: earliest(claim.to, whole.to),
    }))
    .filter(({ from, to }) => from < to);
  const times = [...new Set(inside.flatMap(({ from, to }) => [+from, +to]))].toSorted(
    (one, other) => one - other,
  );
  const cut: { claim: Claim; from: Date; to: Date }[] = [];
  for (const [index, at] of times.entries()) {
    const next = times[index + 1];
    if (next === undefined) break;
    const [counts] = inside
      .filter(({ from, to }) => +from <= at && +to >= next)
      .toSorted((one, other) => priority(one.claim) - priority(other.claim));
    if (!counts) continue;
    const last = cut.at(-1);
    if (last?.claim === counts.claim && +last.to === at) last.to = new Date(next);
    else cut.push({ claim: counts.claim, from: new Date(at), to: new Date(next) });
  }
  return cut.map(({ claim, from, to }) => ({
    ...claim,
    from,
    to,
    also: inside.flatMap((other) => {
      const held = { from: latest(other.from, from), to: earliest(other.to, to) };
      const told = +held.to - +held.from >= SHORTEST_TOLD_MS;
      return told && other.claim.kind !== claim.kind
        ? [{ kind: other.claim.kind, what: other.claim.what, ...held }]
        : [];
    }),
  }));
}

function priority({ kind }: Claim): number {
  return KINDS_BY_PRIORITY.indexOf(kind);
}

/** The stretches with each gap told by `tell`, a short one joined to the stretch beside it. */
function withGapsTold(
  stretches: readonly TimelineStretch[],
  whole: Period,
  tell: (gap: Period) => Told,
): readonly TimelineStretch[] {
  const told: TimelineStretch[] = [];
  let at = whole.from;
  const fill = (to: Date): void => {
    const last = told.at(-1);
    if (+to - +at >= SHORTEST_TOLD_MS)
      told.push({ ...tell({ from: at, to }), from: at, to, also: [] });
    else if (last) told[told.length - 1] = { ...last, to };
  };
  for (const stretch of stretches) {
    if (at < stretch.from) fill(stretch.from);
    // With nothing before it, a short gap joins the first stretch.
    told.push(told.length === 0 ? { ...stretch, from: whole.from } : stretch);
    at = stretch.to;
  }
  if (at < whole.to) fill(whole.to);
  return told;
}

function earliest(one: Date, other: Date): Date {
  return one <= other ? one : other;
}

function latest(one: Date, other: Date): Date {
  return one >= other ? one : other;
}
