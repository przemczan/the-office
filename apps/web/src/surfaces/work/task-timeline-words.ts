import type {
  TaskTimeline,
  TimelineKind,
  TimelineStart,
  TimelineStretch,
  TimelineTarget,
} from "@the-office/contracts";
import type { ChartLook } from "@the-office/ui";
import { clockOf, sameDay, timeMarkWords, weekdayOf } from "../../shell/time.ts";

// A Task's Timeline in words and figures (spec §2.1.8), all from one of its starts.

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** A wait longer than this can be folded. */
export const FOLDS_OVER_MS = 60 * MINUTE_MS;

/** A stretch's kind as it shows: Planning is a stretch only once it is shown. */
export type ShownKind = TimelineKind | "planning";

export const KIND_NAMES: Readonly<Record<ShownKind, string>> = {
  planning: "Planning",
  working: "Working",
  retrying: "Retrying",
  "waiting-on-you": "Waiting on you",
  "with-consultant": "With a Consultant",
  queued: "Queued",
  paused: "Paused",
  "no-record": "No record",
};

export const KIND_LOOKS: Readonly<Record<ShownKind, ChartLook>> = {
  planning: "dotted",
  working: "solid",
  retrying: "striped",
  "waiting-on-you": "footed",
  "with-consultant": "upright",
  queued: "dashed",
  paused: "level",
  "no-record": "hatched",
};

type WaitKind = Exclude<TimelineKind, "working" | "retrying">;

/** Each wait as the sentence says it, "it was … for 26 min", in the order the totals show them. */
const WAIT_WORDS: Readonly<Record<WaitKind, string>> = {
  "waiting-on-you": "waiting on you",
  "with-consultant": "with a Consultant",
  queued: "queued",
  paused: "paused",
  "no-record": "with no record of why",
};
const WAIT_KINDS = Object.keys(WAIT_WORDS) as readonly WaitKind[];

/** "6 h 12 min", "50 min", "2 d 4 h"; under a minute "<1 min". */
export function lengthWords(milliseconds: number): string {
  const minutes = Math.round(milliseconds / MINUTE_MS);
  if (minutes < 1) return milliseconds > 0 ? "<1 min" : "0 min";
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
  if (hours > 0) return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
  return `${rest} min`;
}

interface Period {
  readonly from: string;
  readonly to: string;
}

function lengthOf({ from, to }: Period): number {
  return Date.parse(to) - Date.parse(from);
}

function sumOf(lengths: readonly number[]): number {
  return lengths.reduce((sum, length) => sum + length, 0);
}

export interface KindTotal<Kind extends TimelineKind = TimelineKind> {
  readonly kind: Kind;
  readonly length: number;
}

export interface TimelineTotals {
  readonly whole: number;
  /** Working and Retrying together. */
  readonly ran: number;
  /** Each kind that took any time, in the order the legend shows them. */
  readonly kinds: readonly KindTotal[];
  /** The waits that took any time, the longest first. */
  readonly waits: readonly KindTotal<WaitKind>[];
}

function tookTime({ length }: KindTotal): boolean {
  return length > 0;
}

export function totalsOf(start: TimelineStart): TimelineTotals {
  const total = <Kind extends TimelineKind>(kind: Kind): KindTotal<Kind> => ({
    kind,
    length: sumOf(start.stretches.filter((stretch) => stretch.kind === kind).map(lengthOf)),
  });
  const runs = [total("working"), total("retrying")];
  const waits = WAIT_KINDS.map(total);
  return {
    whole: lengthOf(start),
    ran: sumOf(runs.map(({ length }) => length)),
    kinds: [...runs, ...waits].filter(tookTime),
    waits: waits.filter(tookTime).toSorted((one, other) => other.length - one.length),
  };
}

/** "74%"; what took some time never reads as none of it. */
export function shareWords(length: number, whole: number): string {
  const share = whole > 0 ? Math.round((length / whole) * 100) : 0;
  return share === 0 && length > 0 ? "<1%" : `${share}%`;
}

function soFar({ running }: TimelineStart): string {
  return running ? " so far" : "";
}

/** How long the start took: "6 h 12 min", "1 h 52 min so far". */
export function wholeWords(start: TimelineStart): string {
  return `${lengthWords(lengthOf(start))}${soFar(start)}`;
}

/** The one sentence the Timeline opens with (spec §2.1.8, Totals and the sentence). */
export function sentenceWords(start: TimelineStart): string {
  const { whole, ran, waits } = totalsOf(start);
  const [longest, second] = waits;
  if (ran > whole / 2) {
    return `Mostly working: its Stages ran for ${lengthWords(ran)} of ${wholeWords(start)}.`;
  }
  if (longest === undefined) {
    return `${wholeWords(start)}. Its Stages ran for ${lengthWords(ran)}.`;
  }
  if (longest.length > whole / 2) {
    return `Mostly ${WAIT_WORDS[longest.kind]}: ${lengthWords(longest.length)} of ${wholeWords(start)}. Its Stages ran for ${lengthWords(ran)}.`;
  }
  const waited = [longest, ...(second ? [second] : [])]
    .map(({ kind, length }) => `${WAIT_WORDS[kind]} for ${lengthWords(length)}`)
    .join(" and ");
  return `${wholeWords(start)}. Its Stages ran for ${lengthWords(ran)}; it was ${waited}.`;
}

/** "Tue 22 Dec, 09:12 to 15:24", "Tue 22 Dec 09:12 to Wed 23 Dec 08:05", "Tue 22 Dec, 09:12 until now". */
export function rangeWords({ from, to, running }: TimelineStart): string {
  if (running) return `${weekdayOf(from)}, ${clockOf(from)} until now`;
  return sameDay(from, to)
    ? `${weekdayOf(from)}, ${clockOf(from)} to ${clockOf(to)}`
    : `${dayAndClock(from)} to ${dayAndClock(to)}`;
}

function dayAndClock(isoTime: string): string {
  return `${weekdayOf(isoTime)} ${clockOf(isoTime)}`;
}

/** "Planning took 48 min before that. It isn't in these figures."; undefined when it wasn't planned. */
export function planningWords({ planning }: TimelineStart): string | undefined {
  if (planning.length === 0) return undefined;
  const took = lengthWords(sumOf(planning.map(lengthOf)));
  return `Planning took ${took} before that. It isn't in these figures.`;
}

/** A start in the Start switch: "1 of 2 · Sun 27 Dec 13:20". */
export function startChoiceWords({ number, from }: TimelineStart, count: number): string {
  return `${number} of ${count} · ${dayAndClock(from)}`;
}

/** "Started over by Ann at 15:20. Each start has its own figures." */
export function startNoteWords({ startedOver, from }: TimelineStart): string {
  const own = "Each start has its own figures.";
  if (startedOver === null) return own;
  const { by, at } = startedOver;
  const when = sameDay(at, from) ? `at ${clockOf(at)}` : `on ${weekdayOf(at)} at ${clockOf(at)}`;
  return `Started over by ${by} ${when}. ${own}`;
}

/** A stretch as the chart, the list and the table show it, Planning's among them. */
export interface ShownStretch extends Period {
  /** Kept as the Timeline is read again: where a stretch begins doesn't move. */
  readonly id: string;
  readonly kind: ShownKind;
  readonly length: number;
  /** Whether it is still going on. */
  readonly goesOn: boolean;
  readonly laneId: string;
  /** Where it was: its Stage's name, "In the queue" or "Planning". */
  readonly place: string;
  readonly stageKey: string | null;
  readonly round: number | null;
  readonly what: string | undefined;
  readonly also: TimelineStretch["also"];
  readonly opens: TimelineTarget | { readonly kind: "planning" } | null;
}

const QUEUE_LANE = "queue";
const PLANNING_LANE = "planning";

/** The start's stretches in order, after its Planning's when that is shown. */
export function shownStretches(
  start: TimelineStart,
  stages: TaskTimeline["stages"],
  withPlanning: boolean,
): ShownStretch[] {
  const planning = (withPlanning ? start.planning : []).map((period): ShownStretch => ({
    ...period,
    id: `planning ${period.from}`,
    kind: "planning",
    length: lengthOf(period),
    goesOn: false,
    laneId: PLANNING_LANE,
    place: KIND_NAMES.planning,
    stageKey: null,
    round: null,
    what: undefined,
    also: [],
    opens: { kind: "planning" },
  }));
  const last = start.stretches.length - 1;
  const stretches = start.stretches.map((stretch, index): ShownStretch => {
    const { stageKey } = stretch;
    return {
      ...stretch,
      id: stretch.from,
      length: lengthOf(stretch),
      goesOn: start.running && index === last,
      laneId: stageKey === null ? QUEUE_LANE : `stage ${stageKey}`,
      place:
        stageKey === null
          ? "In the queue"
          : (stages.find(({ key }) => key === stageKey)?.name ?? stageKey),
      what: timeMarkWords(stretch.what),
      also: stretch.also.map((other) => ({ ...other, what: timeMarkWords(other.what) })),
    };
  });
  return [...planning, ...stretches];
}

function isRun({ kind }: Pick<ShownStretch, "kind">): boolean {
  return kind === "working" || kind === "retrying";
}

/** Whether Fold long waits may fold it: a wait, never a run nor Planning. */
export function isWait({ kind }: Pick<ShownStretch, "kind">): boolean {
  return kind !== "planning" && !isRun({ kind });
}

/**
 * Whether there is a wait long enough for Fold long waits to be offered, the empty time between
 * Planning and the start included, which would else squeeze the work beside it.
 */
export function hasLongWait(stretches: readonly ShownStretch[]): boolean {
  return stretches.some((stretch, index) => {
    const before = stretches[index - 1];
    const gap = before ? lengthOf({ from: before.to, to: stretch.from }) : 0;
    return gap > FOLDS_OVER_MS || (isWait(stretch) && stretch.length > FOLDS_OVER_MS);
  });
}

/** Whether Fold long waits is on by itself. */
export function foldsByItself(start: TimelineStart): boolean {
  return lengthOf(start) > DAY_MS;
}

/** The place of the stretch shown first: the longest of the start's own, not of its Planning's. */
export function longestIndex(stretches: readonly ShownStretch[]): number {
  return stretches.reduce((longest, stretch, index) => {
    if (stretch.kind === "planning") return longest;
    const before = stretches[longest];
    return before === undefined || before.kind === "planning" || stretch.length > before.length
      ? index
      : longest;
  }, 0);
}

export interface TimelineLane {
  readonly id: string;
  readonly name: string;
  readonly note: string;
  /** Null in the queue and in Planning. */
  readonly stageKey: string | null;
  readonly isPlanning: boolean;
}

/** A lane for each place, in the order the walk reached them. */
export function lanesOf(
  stretches: readonly ShownStretch[],
  stages: TaskTimeline["stages"],
): TimelineLane[] {
  const firstOfEach = stretches.filter(
    ({ laneId }, index) => stretches.findIndex((other) => other.laneId === laneId) === index,
  );
  return firstOfEach.map((first) => {
    const own = stretches.filter(({ laneId }) => laneId === first.laneId);
    const isGate = stages.find(({ key }) => key === first.stageKey)?.kind === "gate";
    return {
      id: first.laneId,
      name: first.place,
      note: first.stageKey === null ? sumWords(own) : stageNote(own, isGate),
      stageKey: first.stageKey,
      isPlanning: first.kind === "planning",
    };
  });
}

function sumWords(stretches: readonly ShownStretch[]): string {
  return lengthWords(sumOf(stretches.map(({ length }) => length)));
}

/** "3 rounds · 29 min"; a Gate runs nothing, so its rounds alone. */
function stageNote(own: readonly ShownStretch[], isGate: boolean): string {
  const rounds = Math.max(...own.map(({ round }) => round ?? 1));
  const words = `${rounds} ${rounds === 1 ? "round" : "rounds"}`;
  const runs = own.filter(isRun);
  return isGate || runs.length === 0 ? words : `${words} · ${sumWords(runs)}`;
}

/** "3 h 19 min", "26 min so far". */
export function stretchLengthWords({ length, goesOn }: ShownStretch): string {
  return `${lengthWords(length)}${goesOn ? " so far" : ""}`;
}

/** "10:52 to 14:11", with the day it was, or the two, where the start covers more than one. */
export function stretchTimesWords(
  { from, to, goesOn }: ShownStretch,
  severalDays: boolean,
): string {
  const end = goesOn ? "now" : clockOf(to);
  if (!severalDays) return `${clockOf(from)} to ${end}`;
  if (sameDay(from, to)) return `${clockOf(from)} to ${end}, ${weekdayOf(from)}`;
  return `${dayAndClock(from)} to ${goesOn ? "now" : dayAndClock(to)}`;
}

/** Whether what is shown covers more than one day. */
export function coversSeveralDays(stretches: readonly ShownStretch[]): boolean {
  const [first] = stretches;
  const last = stretches.at(-1);
  return first !== undefined && last !== undefined && !sameDay(first.from, last.to);
}

/** "Your review, round 1", "In the queue". */
export function whereWords({ place, round }: ShownStretch): string {
  return round === null ? place : `${place}, round ${round}`;
}

/** A bar's tooltip and accessible name: "Your review: Waiting on you, 3 h 19 min, 10:52 to 14:11". */
export function stretchName(stretch: ShownStretch, severalDays: boolean): string {
  const { place, kind } = stretch;
  const kindName = KIND_NAMES[kind];
  const named = place === kindName ? place : `${place}: ${kindName}`;
  return `${named}, ${stretchLengthWords(stretch)}, ${stretchTimesWords(stretch, severalDays)}`;
}

/** "Also waiting on you", and when, where that wasn't the whole of the stretch. */
export function alsoWords(also: TimelineStretch["also"][number], stretch: ShownStretch): string {
  const name = KIND_NAMES[also.kind];
  const words = `Also ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  return also.from === stretch.from && also.to === stretch.to
    ? words
    : `${words}, ${clockOf(also.from)} to ${clockOf(also.to)}`;
}

/** The other kinds that held during it, each once: the table's Also. */
export function alsoKindWords({ also }: ShownStretch): string {
  return [...new Set(also.map(({ kind }) => KIND_NAMES[kind]))].join(", ");
}

/** What a stretch's button says. */
export function opensWords({ kind }: NonNullable<ShownStretch["opens"]>): string {
  switch (kind) {
    case "run":
      return "Open run in Stage history";
    case "decision":
      return "Open the Decision";
    case "consultation":
      return "Open the Consultation";
    case "planning":
      return "Open the Planning Thread";
  }
}
