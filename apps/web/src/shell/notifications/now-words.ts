import type { BadgeProps } from "@the-office/ui";
import {
  WINDOW_NEARLY_USED_PERCENT,
  type CurrentStage,
  type Engine,
  type Now,
  type TaskOutcome,
} from "@the-office/contracts";
import type { CardEdge } from "../item-card.tsx";
import { clockOf, durationWords, momentWords } from "../time.ts";

export const OUTCOME_NAMES: Readonly<Record<TaskOutcome, string>> = {
  done: "Done",
  failed: "Failed",
  paused: "Paused",
};

export const OUTCOME_TONES: Readonly<Record<TaskOutcome, NonNullable<BadgeProps["tone"]>>> = {
  done: "success",
  failed: "danger",
  paused: "warning",
};

export const OUTCOME_EDGES: Readonly<Record<TaskOutcome, CardEdge>> = {
  done: "done",
  failed: "failed",
  paused: "paused",
};

/** "1 needs you", "3 need you". */
export function needsYouWords(count: number): string {
  return count === 1 ? "needs you" : "need you";
}

/** "1 waits for you", "3 wait for you". */
export function waitingForYouWords(count: number): string {
  return count === 1 ? "waits for you" : "wait for you";
}

/** "2 of 3 desks": the running Tasks against the Office-wide limit. */
export function desksWords({
  desks,
  running = [],
}: Pick<Now, "desks"> & Partial<Pick<Now, "running">>): string {
  const parked = running.filter(({ state }) => state === "parked").length;
  return `${desks.inUse} of ${desks.limit} desks${parked > 0 ? ` · ${parked} parked` : ""}`;
}

/** "since 22:00" today, "since 25 Oct, 22:00" before; nothing until the user is first seen. */
export function sinceWords(leftAt: string | null, now: Date = new Date()): string | undefined {
  return leftAt === null ? undefined : `since ${momentWords(leftAt, now)}`;
}

/** "18 min in Stage", counted from the Stage's latest run. */
export function inStageWords({ since }: CurrentStage, now: Date = new Date()): string {
  return `${durationWords(Math.max(0, now.getTime() - Date.parse(since)))} in Stage`;
}

/** "resets 14:20"; nothing while the window has not begun. */
export function resetWords(resetsAt: string | null): string | undefined {
  return resetsAt === null ? undefined : `resets ${clockOf(resetsAt)}`;
}

/** "resets 14:20" today, "resets 30 Oct, 09:00" on another day; nothing while it has not begun. */
export function resetMomentWords(
  resetsAt: string | null,
  now: Date = new Date(),
): string | undefined {
  return resetsAt === null ? undefined : `resets ${momentWords(resetsAt, now)}`;
}

export type UsageWindows = Now["usageWindows"][number];
export type UsageWindow = UsageWindows["fiveHour"];
export type NamedUsageWindows = UsageWindows & { readonly engineName: string };

/**
 * Each engine's usage windows, named and in the order Settings › Engines lists the engines; a
 * reading of an engine no longer listed comes last, by its id, until the service forgets it.
 */
export function namedUsageWindows(
  windows: readonly UsageWindows[],
  engines: readonly Pick<Engine, "id" | "name">[],
): NamedUsageWindows[] {
  const listed = engines.flatMap((engine) => {
    const window = windows.find(({ engineId }) => engineId === engine.id);
    return window ? [{ ...window, engineName: engine.name }] : [];
  });
  const unlisted = windows
    .filter(({ engineId }) => !engines.some(({ id }) => id === engineId))
    .map((window) => ({ ...window, engineName: window.engineId }));
  return [...listed, ...unlisted];
}

/**
 * The desks in use the strip shows: while the alarm is on ASAP nothing runs at a desk, though its
 * Tasks keep theirs; a softer way lets the started Tasks go on at theirs.
 */
export function desksInUseShown({ fireAlarm, desks }: Pick<Now, "fireAlarm" | "desks">): number {
  return fireAlarm?.way === "asap" ? 0 : desks.inUse;
}

/** "Work account's 5-hour window", as the window's Notifications name it. */
export function fiveHourWindowName({ engineName }: Pick<NamedUsageWindows, "engineName">): string {
  return `${engineName}'s 5-hour window`;
}

/** "42%", as a usage window's use is shown. */
export function percentWords({ percentUsed }: Pick<UsageWindow, "percentUsed">): string {
  return `${Math.round(percentUsed)}%`;
}

/** Past this many engines the strip no longer shows each one's %, to stay small. */
const MOST_ENGINES_SHOWN_ONE_BY_ONE = 3;

/** How close a usage window is to used up: amber from "Window nearly used", red once it is. */
export type UsageTone = "calm" | "nearly-used" | "used-up";

export function usageTone({ percentUsed }: Pick<UsageWindow, "percentUsed">): UsageTone {
  if (percentUsed >= 100) return "used-up";
  if (percentUsed >= WINDOW_NEARLY_USED_PERCENT) return "nearly-used";
  return "calm";
}

/** How much of a usage window's meter is filled, 0 to 100. */
export function meterFilled({ percentUsed }: Pick<UsageWindow, "percentUsed">): number {
  return Math.min(100, Math.max(0, percentUsed));
}

/** One window's reading in the strip's Usage windows figure: its %, its meter's fill, its tone. */
export interface UsageReading {
  readonly percent: string;
  /** How much of the meter is filled, 0 to 100. */
  readonly filled: number;
  readonly tone: UsageTone;
  /** What a hover says: "Work account: 5h 81%, 7d 55%". */
  readonly title: string;
}

/** What one engine's (or, past three, the highest) readings of the two windows are. */
export interface UsageColumn {
  readonly fiveHour: UsageReading;
  readonly sevenDay: UsageReading;
}

/**
 * The strip's Usage windows figure: the 5-hour window over the 7-day one, for `one` engine, one
 * column for `each` of two or three, or past that the `highest` of each window.
 */
export interface UsageFigureWords {
  readonly shows: "one" | "each" | "highest";
  /** After its label: "2 engines" or "highest of 5". */
  readonly detail: string | undefined;
  readonly columns: readonly UsageColumn[];
  /** One engine's 5-hour row ends with it: "resets 14:20", "used up until 14:20" or "used up". */
  readonly fiveHourEnd: { readonly words: string; readonly tone: UsageTone } | undefined;
}

/** The strip's Usage windows figure; none until an engine's windows are read. */
export function usageFigureWords(
  windows: readonly NamedUsageWindows[],
): UsageFigureWords | undefined {
  const [first] = windows;
  if (!first) return undefined;
  if (windows.length === 1) {
    return {
      shows: "one",
      detail: undefined,
      columns: [columnOf(first)],
      fiveHourEnd: fiveHourEnd(first.fiveHour),
    };
  }
  if (windows.length > MOST_ENGINES_SHOWN_ONE_BY_ONE) {
    return {
      shows: "highest",
      detail: `highest of ${windows.length}`,
      columns: [highestColumn(windows)],
      fiveHourEnd: undefined,
    };
  }
  return {
    shows: "each",
    detail: `${windows.length} engines`,
    columns: windows.map(columnOf),
    fiveHourEnd: undefined,
  };
}

/** The engine whose 5-hour window is the fullest (the first of equals); none without engines. */
export function fullestFiveHour(
  windows: readonly NamedUsageWindows[],
): NamedUsageWindows | undefined {
  return windows.reduce<NamedUsageWindows | undefined>(
    (top, engine) =>
      top && engine.fiveHour.percentUsed <= top.fiveHour.percentUsed ? top : engine,
    undefined,
  );
}

function fiveHourEnd(fiveHour: UsageWindow): UsageFigureWords["fiveHourEnd"] {
  const tone = usageTone(fiveHour);
  if (tone !== "used-up") {
    const words = resetWords(fiveHour.resetsAt);
    return words ? { words, tone } : undefined;
  }
  const words =
    fiveHour.resetsAt === null ? "used up" : `used up until ${clockOf(fiveHour.resetsAt)}`;
  return { words, tone };
}

function readingOf(window: UsageWindow, title: string): UsageReading {
  return {
    percent: percentWords(window),
    filled: meterFilled(window),
    tone: usageTone(window),
    title,
  };
}

function columnOf({ engineName, fiveHour, sevenDay }: NamedUsageWindows): UsageColumn {
  const title = `${engineName}: 5h ${percentWords(fiveHour)}, 7d ${percentWords(sevenDay)}`;
  return { fiveHour: readingOf(fiveHour, title), sevenDay: readingOf(sevenDay, title) };
}

function highestColumn(windows: readonly NamedUsageWindows[]): UsageColumn {
  const fiveHour = highestOf(windows, "fiveHour");
  const sevenDay = highestOf(windows, "sevenDay");
  return {
    fiveHour: readingOf(
      fiveHour.fiveHour,
      `Highest 5h: ${fiveHour.engineName} ${percentWords(fiveHour.fiveHour)}`,
    ),
    sevenDay: readingOf(
      sevenDay.sevenDay,
      `Highest 7d: ${sevenDay.engineName} ${percentWords(sevenDay.sevenDay)}`,
    ),
  };
}

function highestOf(
  windows: readonly NamedUsageWindows[],
  window: "fiveHour" | "sevenDay",
): NamedUsageWindows {
  return windows.reduce((top, engine) =>
    engine[window].percentUsed > top[window].percentUsed ? engine : top,
  );
}

/** "Usage windows: Home account 5h 42%, 7d 17%; Work account 5h 81%, 7d 55%", for a screen reader. */
export function usageFigureLabel(windows: readonly NamedUsageWindows[]): string {
  const engines = windows.map(
    ({ engineName, fiveHour, sevenDay }) =>
      `${engineName} 5h ${percentWords(fiveHour)}, 7d ${percentWords(sevenDay)}`,
  );
  return `Usage windows: ${engines.join("; ")}`;
}
