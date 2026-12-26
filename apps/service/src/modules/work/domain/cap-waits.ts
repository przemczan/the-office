import { timeMark } from "../../engine/index.domain.js";
import type { EngineId } from "../../engine/index.js";
import type { EngineUsage, UsageMeasure, UsageWindowName } from "./usage-estimate.js";
import type { WindowCaps } from "./usage-settings.js";
import type { Wait } from "./wait.js";

/*
 * The caps a Start is weighed against (spec §2.1, "Usage estimates"): it waits in the queue while
 * a ticked measure's cap would be passed, unless every cap it would pass resets within the prompt
 * cache's hour (spec §5.4), when it starts anyway.
 */

/** The prompt cache's hour, in milliseconds. */
export const PROMPT_CACHE_HOUR = 60 * 60 * 1000;

/** One usage window as last read: undefined `resetsAt` while it has not begun. */
export interface WindowReading {
  readonly percentUsed: number;
  readonly resetsAt: Date | undefined;
}

/** The account's usage windows as last read, and when. */
export interface AccountWindowsReading {
  readonly readAt: Date;
  readonly fiveHour: WindowReading;
  readonly sevenDay: WindowReading;
}

/** A window of an account the engine refuses turns for, until its reset (spec §5.4). */
export interface UsedUpWindowReading {
  /** By the engine module's name for it (`UsageWindowName`), such as "five-hour". */
  readonly window: string;
  readonly until: Date;
}

/** An engine id the Task spends on whose account has a window used up. */
export interface UsedUpAtStart {
  readonly engineId: EngineId;
  /** The window in the engine module's words (`usageWindowWords`), such as "5-hour window". */
  readonly windowWords: string;
  readonly until: Date;
}

/** One engine id's windows, as a Start weighs them. */
export interface WindowsAtStart {
  readonly engineId: EngineId;
  readonly caps: WindowCaps;
  /** Undefined until the windows are first read. */
  readonly reading: AccountWindowsReading | undefined;
  /** What the Tasks started since the reading are expected to use of each window, in %. */
  readonly startedSinceReading: Readonly<Record<UsageWindowName, number>>;
}

/** Use on one engine id: tokens as every token count is, and dollars of the priced models alone. */
export interface DayUse {
  readonly tokens: number;
  readonly dollars: number;
}

export const NO_DAY_USE: DayUse = { tokens: 0, dollars: 0 };

/** One engine id's Daily caps, as a Start weighs them. */
export interface DailyCapsAtStart {
  readonly engineId: EngineId;
  /** Each undefined when off. */
  readonly caps: { readonly tokens: number | undefined; readonly dollars: number | undefined };
  /** What the engine id has used since local midnight. */
  readonly today: DayUse;
  /** What is left of the estimates of the Tasks in progress: each estimate less its use so far. */
  readonly inProgress: DayUse;
}

/**
 * A cap of a Routine's or an Experiment's own (spec §2.20, "Usage cap"), on the engines it runs on:
 * each engine's windows, or its Daily caps on one with none, with its own caps in place of the
 * engine's.
 */
export interface OwnCapAtStart {
  readonly windows: readonly WindowsAtStart[];
  /** Each cap is its share of the engine's Daily cap. */
  readonly daily: readonly DailyCapsAtStart[];
  /** That share, in %. */
  readonly dailyPercent: number;
  /** The engines with no usage windows and no Daily cap, on which nothing would cap it. */
  readonly uncappedEngines: readonly EngineId[];
}

/** A Routine's own cap, on the engines its Task runs on. */
export interface RoutineCapAtStart extends OwnCapAtStart {
  /** Whether it holds a Parked Task's resume, whose short reason says when it resumes. */
  readonly resuming: boolean;
}

/** The usage a Start weighs: the ticked measures, the Task's estimate and the caps it spends under. */
export interface UsageAtStart {
  readonly now: Date;
  readonly measures: readonly UsageMeasure[];
  /** The Task's Usage estimate per engine id; none for "no estimate". */
  readonly estimate: readonly EngineUsage[];
  /** Each engine id with windows the Task's engines fall under. */
  readonly windows: readonly WindowsAtStart[];
  /** Each engine id with a Daily cap set the Task's engines fall under. */
  readonly daily: readonly DailyCapsAtStart[];
  /** Each listed engine's name by its id, which the words name it by. */
  readonly engineNames: ReadonlyMap<EngineId, string>;
  /** Each engine id the Task's engines fall under whose usage window is used up now. */
  readonly usedUp: readonly UsedUpAtStart[];
  /** Undefined for a Task no Routine made, and once the user started its run past the usage caps. */
  readonly routineCap?: RoutineCapAtStart | undefined;
}

/** A cap the Start would pass, worded in full and short, with when it resets. */
export interface ExceededCap {
  /** The engine whose cap or window it is. */
  readonly engineId: EngineId;
  readonly words: string;
  readonly short: string;
  readonly resetsAt: Date;
}

/** What holds a Start for its caps: the wait of each, and when the last of them resets. */
export interface CapWaits {
  readonly waits: readonly Wait[];
  /** Undefined when no cap holds it. */
  readonly resetsAt: Date | undefined;
}

export const NO_CAP_WAITS: CapWaits = { waits: [], resetsAt: undefined };

const WINDOW_MEASURES: Readonly<Record<UsageWindowName, UsageMeasure>> = {
  fiveHour: "fiveHourWindow",
  sevenDay: "sevenDayWindow",
};

const WINDOW_WORDS: Readonly<Record<UsageWindowName, string>> = {
  fiveHour: "5-hour window",
  sevenDay: "7-day window",
};

/** "The Work account engine's", by the engine's name, or its id when no name is given. */
function engineWords(
  { engineNames }: UsageAtStart,
  engineId: EngineId,
  article: "The" | "the" = "The",
): string {
  return `${article} ${engineNames.get(engineId) ?? engineId} engine's`;
}

/** Each Daily cap: the measure that ticks it, what it counts, and how its amounts are worded. */
const DAILY_MEASURES: readonly {
  readonly measure: UsageMeasure;
  readonly of: keyof DayUse;
  readonly ownOf: (estimate: EngineUsage) => number | undefined;
  readonly amount: (value: number) => string;
  readonly missing: string;
}[] = [
  {
    measure: "tokens",
    of: "tokens",
    ownOf: ({ tokens }) => tokens,
    amount: (value) => `${Math.round(value).toLocaleString("en-US")} tokens`,
    missing: "no estimate",
  },
  {
    measure: "cost",
    of: "dollars",
    ownOf: ({ cost }) => cost,
    amount: (value) => `$${value.toFixed(2)}`,
    missing: "no cost",
  },
];

/** What holds the Start for the caps it would pass, with the hour's exception. */
export function capWaits(exceeded: readonly ExceededCap[], now: Date): CapWaits {
  if (exceeded.length === 0) return NO_CAP_WAITS;
  const lastReset = Math.max(...exceeded.map(({ resetsAt }) => resetsAt.getTime()));
  if (lastReset - now.getTime() <= PROMPT_CACHE_HOUR) return NO_CAP_WAITS;
  return {
    waits: exceeded.map(({ words, short }) => ({ reason: words, short, usage: true })),
    resetsAt: new Date(lastReset),
  };
}

/**
 * What holds the Start for the caps it would pass, for each engine it spends on whose usage window
 * is used up, whatever its caps say (spec §2.1, "A queue for Start"), and for its Routine's own cap,
 * which has no hour's exception: until the last of them resets.
 */
export function startWaitsForUsage(usage: UsageAtStart): CapWaits {
  const caps = capWaits(exceededCaps(usage), usage.now);
  const holding = [...usedUpWindows(usage), ...exceededRoutineCaps(usage)];
  if (holding.length === 0) return caps;
  const resets = [caps.resetsAt, ...holding.map(({ resetsAt }) => resetsAt)].flatMap((reset) =>
    reset === undefined ? [] : [reset.getTime()],
  );
  return {
    waits: [
      ...holding.map(({ words, short }) => ({ reason: words, short, usage: true as const })),
      ...caps.waits,
    ],
    resetsAt: new Date(Math.max(...resets)),
  };
}

/** Each engine the Task spends on whose usage window is used up, worded with its reset. */
export function usedUpWindows(usage: UsageAtStart): ExceededCap[] {
  return usage.usedUp
    .filter(({ until }) => until > usage.now)
    .map(({ engineId, windowWords, until }) => ({
      engineId,
      words: `${usage.engineNames.get(engineId) ?? engineId}'s ${windowWords} is used up until ${shortResetWords(until)}.`,
      short: `${windowWords} used up · until ${shortResetWords(until)}`,
      resetsAt: until,
    }));
}

/** Every ticked cap the Start would pass, the windows' and the Daily caps'. */
export function exceededCaps(usage: UsageAtStart): ExceededCap[] {
  return [...exceededWindowCaps(usage), ...exceededDailyCaps(usage)];
}

/**
 * Each ticked window cap the Start would pass. A window's use counts the reading, the Tasks
 * started since it and this Task's estimate; with no estimate of it, the reading and the Tasks
 * started since alone. A window with no reading, not begun or whose reset has passed counts as
 * unused, so holds nothing.
 */
export function exceededWindowCaps(usage: UsageAtStart): ExceededCap[] {
  return usage.windows.flatMap((windows) =>
    (["fiveHour", "sevenDay"] as const).flatMap((name) => {
      const cap = windows.caps[name];
      const read = windows.reading?.[name];
      if (!usage.measures.includes(WINDOW_MEASURES[name]) || cap === undefined) return [];
      if (!read?.resetsAt || read.resetsAt <= usage.now) return [];
      const own = estimateOn(usage, windows.engineId)?.windows?.[name];
      const since = windows.startedSinceReading[name];
      if (read.percentUsed + since + (own ?? 0) <= cap) return [];
      const where = `${engineWords(usage, windows.engineId)} ${WINDOW_WORDS[name]}`;
      const others = `${percent(read.percentUsed)} used, ${percent(since)} expected of the Tasks started since it was read`;
      const use =
        own === undefined
          ? `${others}, and this Task has no estimate`
          : `${others} and ${percent(own)} of this Task`;
      return [
        {
          engineId: windows.engineId,
          words: `${where} would pass its ${percent(cap)} cap: ${use}. It resets ${resetWords(read.resetsAt)}.`,
          short: `${WINDOW_WORDS[name]} cap (${percent(cap)}) · resets ${shortResetWords(read.resetsAt)}`,
          resetsAt: read.resetsAt,
        },
      ];
    }),
  );
}

/**
 * Each ticked Daily cap the Start would pass: today's use, plus what is left of the estimates of
 * the Tasks in progress, plus this Task's estimate; with no estimate (or "no cost") of it, the
 * first two alone. Each resets at the next midnight of the office's clock, worded in the reader's time zone.
 */
export function exceededDailyCaps(usage: UsageAtStart): ExceededCap[] {
  return usage.daily.flatMap((daily) => {
    const own = estimateOn(usage, daily.engineId);
    const resetsAt = nextMidnight(usage.now);
    return DAILY_MEASURES.flatMap(({ measure, of, ownOf, amount, missing }) => {
      const cap = daily.caps[of];
      if (!usage.measures.includes(measure) || cap === undefined) return [];
      const ownAmount = own && ownOf(own);
      const used = daily.today[of];
      const left = daily.inProgress[of];
      if (used + left + (ownAmount ?? 0) <= cap) return [];
      const others = `${amount(used)} used today, ${amount(left)} left of the estimates of the Tasks in progress`;
      const use =
        ownAmount === undefined
          ? `${others}, and this Task has ${missing}`
          : `${others} and ${amount(ownAmount)} of this Task`;
      return [
        {
          engineId: daily.engineId,
          words: `${engineWords(usage, daily.engineId)} Daily cap of ${amount(cap)} would be passed: ${use}. It resets ${resetWords(resetsAt)}.`,
          short: `Daily cap (${amount(cap)}) · resets ${shortResetWords(resetsAt)}`,
          resetsAt,
        },
      ];
    });
  });
}

/**
 * Each cap of the Task's Routine the Start would pass, whatever the ticked measures: counted as the
 * engine's own caps are, but with no estimate of this Task a use at the cap holds it too.
 */
export function exceededRoutineCaps(usage: UsageAtStart): ExceededCap[] {
  const { routineCap } = usage;
  if (!routineCap) return [];
  return [
    ...exceededRoutineWindowCaps(usage, routineCap),
    ...exceededRoutineDailyCaps(usage, routineCap),
  ];
}

function exceededRoutineWindowCaps(
  usage: UsageAtStart,
  { windows, resuming }: RoutineCapAtStart,
): ExceededCap[] {
  return windows.flatMap(({ engineId, caps, reading, startedSinceReading }) =>
    (["fiveHour", "sevenDay"] as const).flatMap((name) => {
      const cap = caps[name];
      const read = reading?.[name];
      if (cap === undefined || !read?.resetsAt || read.resetsAt <= usage.now) return [];
      const own = estimateOn(usage, engineId)?.windows?.[name];
      const used = read.percentUsed + startedSinceReading[name];
      if (!passesRoutineCap(used, own, cap)) return [];
      const use = `${percent(read.percentUsed)} used, ${percent(startedSinceReading[name])} expected of the Tasks started since it was read`;
      return [
        {
          engineId,
          words: `The Routine's cap of ${percent(cap)} of ${engineWords(usage, engineId, "the")} ${WINDOW_WORDS[name]} would be passed: ${use}${ownWords(own, percent, "no estimate")}. It resets ${resetWords(read.resetsAt)}.`,
          short: `Routine's cap (${percent(cap)} of the ${WINDOW_WORDS[name]}) · ${resetVerb(resuming)} ${shortResetWords(read.resetsAt)}`,
          resetsAt: read.resetsAt,
        },
      ];
    }),
  );
}

function exceededRoutineDailyCaps(
  usage: UsageAtStart,
  { daily, dailyPercent, resuming }: RoutineCapAtStart,
): ExceededCap[] {
  const resetsAt = nextMidnight(usage.now);
  return daily.flatMap(({ engineId, caps, today, inProgress }) => {
    const estimate = estimateOn(usage, engineId);
    return DAILY_MEASURES.flatMap(({ of, ownOf, amount, missing }) => {
      const cap = caps[of];
      const own = estimate && ownOf(estimate);
      if (cap === undefined || !passesRoutineCap(today[of] + inProgress[of], own, cap)) return [];
      const use = `${amount(today[of])} used today, ${amount(inProgress[of])} left of the estimates of the Tasks in progress`;
      return [
        {
          engineId,
          words: `The Routine's cap of ${amount(cap)}, ${percent(dailyPercent)} of ${engineWords(usage, engineId, "the")} Daily cap, would be passed: ${use}${ownWords(own, amount, missing)}. It resets ${resetWords(resetsAt)}.`,
          short: `Routine's cap (${percent(dailyPercent)} of the Daily cap) · ${resetVerb(resuming)} ${shortResetWords(resetsAt)}`,
          resetsAt,
        },
      ];
    });
  });
}

/**
 * Whether the use of `engineId` alone is past the cap of the Task's Routine, which parks the Task
 * while a Stage runs there (spec §2.20, "Parked by the cap"): no estimate counts, as it is running.
 */
export function pastRoutineCap(
  { now, routineCap }: Pick<UsageAtStart, "now" | "routineCap">,
  engineId: EngineId,
): boolean {
  if (!routineCap) return false;
  return weighedCaps(routineCap, now).some(
    (weighed) => weighed.engineId === engineId && weighed.used > weighed.cap,
  );
}

/** One cap with the use counted against it, in % of a window, tokens or dollars. */
export interface WeighedCap {
  readonly engineId: EngineId;
  /** What it is a cap of. */
  readonly of: UsageMeasure;
  readonly cap: number;
  /** The use alone, as last read. */
  readonly used: number;
  /** What the Tasks started or in progress are expected to use beside it. */
  readonly expected: number;
  readonly resetsAt: Date;
}

/** Each cap set, but for a window with no reading, not begun or whose reset has passed. */
export function weighedCaps(
  { windows, daily }: Pick<OwnCapAtStart, "windows" | "daily">,
  now: Date,
): WeighedCap[] {
  const ofWindows = windows.flatMap(({ engineId, caps, reading, startedSinceReading }) =>
    (["fiveHour", "sevenDay"] as const).flatMap((name): WeighedCap[] => {
      const cap = caps[name];
      const read = reading?.[name];
      if (cap === undefined || !read?.resetsAt || read.resetsAt <= now) return [];
      const { percentUsed: used, resetsAt } = read;
      const expected = startedSinceReading[name];
      return [{ engineId, of: WINDOW_MEASURES[name], cap, used, expected, resetsAt }];
    }),
  );
  const ofDays = daily.flatMap(({ engineId, caps, today, inProgress }) =>
    DAILY_MEASURES.flatMap(({ measure, of }): WeighedCap[] => {
      const cap = caps[of];
      if (cap === undefined) return [];
      const [used, expected] = [today[of], inProgress[of]];
      return [{ engineId, of: measure, cap, used, expected, resetsAt: nextMidnight(now) }];
    }),
  );
  return [...ofWindows, ...ofDays];
}

/** A window's own cap; none at 100%. */
function windowCap(cap: number): number | undefined {
  return cap >= 100 ? undefined : cap;
}

/** The percentages of a Routine's or an Experiment's own cap. */
export interface OwnCapPercentages {
  readonly fiveHour: number;
  readonly sevenDay: number;
  readonly dailyCap: number;
}

/**
 * Its own cap on each of `engines`: of the engine's windows, or of its Daily caps, among `daily`,
 * on one with none. At 100% only the engine's own caps hold it (spec §2.20 Defaults).
 */
export function ownCapAtStart(
  { fiveHour, sevenDay, dailyCap }: OwnCapPercentages,
  engines: readonly { readonly engineId: EngineId; readonly hasWindows: boolean }[],
  daily: readonly DailyCapsAtStart[],
  windowsUnder: (engineId: EngineId, caps: WindowCaps) => WindowsAtStart,
): OwnCapAtStart {
  const windowless = engines.filter(({ hasWindows }) => !hasWindows).map((each) => each.engineId);
  const capped = daily
    .filter(({ caps }) => caps.tokens !== undefined || caps.dollars !== undefined)
    .map(({ engineId }) => engineId);
  const shareOf = (cap: number | undefined): number | undefined =>
    cap === undefined || dailyCap >= 100 ? undefined : (cap * dailyCap) / 100;
  return {
    windows: engines
      .filter(({ hasWindows }) => hasWindows)
      .map(({ engineId }) =>
        windowsUnder(engineId, { fiveHour: windowCap(fiveHour), sevenDay: windowCap(sevenDay) }),
      ),
    daily: daily
      .filter(({ engineId }) => windowless.includes(engineId))
      .map((engineDaily) => ({
        ...engineDaily,
        caps: {
          tokens: shareOf(engineDaily.caps.tokens),
          dollars: shareOf(engineDaily.caps.dollars),
        },
      })),
    dailyPercent: dailyCap,
    uncappedEngines: windowless.filter((engineId) => !capped.includes(engineId)),
  };
}

function resetVerb(resuming: boolean): "resumes" | "resets" {
  return resuming ? "resumes" : "resets";
}

function passesRoutineCap(used: number, own: number | undefined, cap: number): boolean {
  return own === undefined ? used >= cap : used + own > cap;
}

/** " and 5% of this Task", or ", and this Task has no estimate". */
function ownWords(
  own: number | undefined,
  amount: (value: number) => string,
  missing: string,
): string {
  return own === undefined ? `, and this Task has ${missing}` : ` and ${amount(own)} of this Task`;
}

/**
 * The usage with `started`, a Task started in the same release, counted in: in each window as
 * started since the reading, and whole as left of a Task in progress, having used nothing yet.
 */
export function withStarted(usage: UsageAtStart, started: readonly EngineUsage[]): UsageAtStart {
  const startedOn = (engineId: EngineId): EngineUsage | undefined =>
    started.find((estimate) => estimate.engineId === engineId);
  const counted = <Weighed extends Pick<UsageAtStart, "windows" | "daily">>(
    weighed: Weighed,
  ): Weighed => ({
    ...weighed,
    windows: weighed.windows.map((windows) =>
      windowsWithStarted(windows, startedOn(windows.engineId)),
    ),
    daily: weighed.daily.map((daily) => dailyWithStarted(daily, startedOn(daily.engineId))),
  });
  return { ...counted(usage), routineCap: usage.routineCap && counted(usage.routineCap) };
}

/** One engine id's windows with `started`, its estimate there, counted as started since reading. */
export function windowsWithStarted(
  windows: WindowsAtStart,
  started: EngineUsage | undefined,
): WindowsAtStart {
  if (!started) return windows;
  const plus = (name: UsageWindowName): number =>
    windows.startedSinceReading[name] + (started.windows?.[name] ?? 0);
  return {
    ...windows,
    startedSinceReading: { fiveHour: plus("fiveHour"), sevenDay: plus("sevenDay") },
  };
}

/** One engine id's Daily caps with `started`, its estimate there, counted whole as in progress. */
export function dailyWithStarted(
  daily: DailyCapsAtStart,
  started: EngineUsage | undefined,
): DailyCapsAtStart {
  if (!started) return daily;
  return { ...daily, inProgress: plusDayUse(daily.inProgress, dayUseOf(started)) };
}

/** What a Task's estimate on one engine id comes to as day use; "no cost" adds no dollars. */
export function dayUseOf(estimate: EngineUsage): DayUse {
  return { tokens: estimate.tokens, dollars: estimate.cost ?? 0 };
}

export function plusDayUse(one: DayUse, other: DayUse): DayUse {
  return { tokens: one.tokens + other.tokens, dollars: one.dollars + other.dollars };
}

/**
 * What is left of a Task in progress's estimate on one engine id, given the tokens it has used of
 * it so far: its dollars are left in the same share as its tokens, never below none.
 */
export function leftOfEstimate(estimate: EngineUsage, tokensSoFar: number): DayUse {
  if (estimate.tokens <= 0) return NO_DAY_USE;
  const shareLeft = Math.max(0, 1 - tokensSoFar / estimate.tokens);
  return { tokens: estimate.tokens * shareLeft, dollars: (estimate.cost ?? 0) * shareLeft };
}

/** The next local midnight on the service, when "today" ends (spec §2.7). */
export function nextMidnight(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

/**
 * When the queue is next released for the caps: an hour before, and at, the reset that frees each
 * waiting Task (`resets`), the earliest still to come; undefined when none is.
 */
export function nextCapRelease(resets: readonly Date[], now: Date): Date | undefined {
  const times = resets
    .flatMap((reset) => [reset.getTime() - PROMPT_CACHE_HOUR, reset.getTime()])
    .filter((time) => time > now.getTime());
  return times.length === 0 ? undefined : new Date(Math.min(...times));
}

function estimateOn(usage: UsageAtStart, engineId: EngineId): EngineUsage | undefined {
  return usage.estimate.find((estimate) => estimate.engineId === engineId);
}

function percent(value: number): string {
  return `${Math.round(value * 10) / 10}%`;
}

/** Written as a time mark, which the browser words in its time zone: "at 14:30", or "on Thu 5 Nov at 14:30". */
export function resetWords(resetsAt: Date): string {
  return timeMark(resetsAt, "sentence");
}

/** As `resetWords`, for a short reason: "14:30", or "Thu 5 Nov 14:30". */
export function shortResetWords(resetsAt: Date): string {
  return timeMark(resetsAt, "short");
}
