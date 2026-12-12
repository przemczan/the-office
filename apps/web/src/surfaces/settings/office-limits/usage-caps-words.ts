import type { EngineDayUse, UsageMeasure } from "@the-office/contracts";
import { tokensShort } from "../../../shell/conversation/context-words.ts";
import {
  percentWords,
  resetMomentWords,
  type UsageWindow,
} from "../../../shell/notifications/now-words.ts";
import {
  CAP_KINDS,
  CAP_MEASURES,
  capNumberOf,
  capTextOf,
  isWindowCap,
  type CapKind,
  type CapsText,
} from "./usage-settings-draft.ts";

/** How close a use is to its cap: near from 80% of it, over once it is reached. */
export type CapLevel = "calm" | "near" | "over";

/** The share of a cap (or of a window with no cap) from which its use reads as near. */
const NEAR_SHARE = 0.8;

/** What one cap's row reads now, beside its field. */
export type CapReading =
  /** A Window cap of an engine with no Usage windows. */
  | { readonly kind: "none" }
  /** An engine with Usage windows not read yet: it counts as unused. */
  | { readonly kind: "unread" }
  /** The office day's use not read yet. */
  | { readonly kind: "waiting" }
  | {
      readonly kind: "read";
      /** The bar's fill, 0 to 100; null for no bar (a Daily cap that is off). */
      readonly share: number | null;
      /** Where the cap's mark sits on the bar, 0 to 100; null for none. */
      readonly mark: number | null;
      readonly level: CapLevel;
      /** The use, shown strong: "42%", "3.1M", "$18.40". */
      readonly used: string;
      /** The rest of its line: " used · resets 14:20", " of 2M today · resets 00:00". */
      readonly rest: string;
    };

/** What an engine's caps are weighed against now. */
export interface EngineUse {
  /** The engine's Usage windows as last read; null while not read yet. Only for an engine with windows. */
  readonly windows: { readonly fiveHour: UsageWindow; readonly sevenDay: UsageWindow } | null;
  /** Its use in the office day; undefined while not read. */
  readonly today: Pick<EngineDayUse, "tokens" | "dollars"> | undefined;
  /** When the office day ends and the Daily caps reset. */
  readonly todayResetsAt: string | undefined;
}

export const NOT_READ_YET_WORDS =
  "Not read yet: read every 5 minutes. Until then it counts as unused.";

export const NO_USAGE_WINDOWS = "No Usage windows";

export function dollarsWords(dollars: number): string {
  return `$${dollars.toFixed(2)}`;
}

const levelOf = (used: number, cap: number): CapLevel =>
  used >= cap ? "over" : used >= cap * NEAR_SHARE ? "near" : "calm";

const resetPart = (resetsAt: string | null | undefined, now: Date): string => {
  const words = resetMomentWords(resetsAt ?? null, now);
  return words === undefined ? "" : ` · ${words}`;
};

/** What the cap of `kind` reads, against the cap as typed in `caps` (none while it has a problem). */
export function capReadingOf(
  kind: CapKind,
  caps: CapsText,
  use: EngineUse,
  now: Date = new Date(),
): CapReading {
  const cap = capNumberOf(kind, capTextOf(caps, kind));
  if (isWindowCap(kind)) {
    if (caps.windows === undefined) return { kind: "none" };
    if (use.windows === null) return { kind: "unread" };
    const window = use.windows[kind];
    const used = Math.min(100, Math.max(0, window.percentUsed));
    return {
      kind: "read",
      share: used,
      mark: cap,
      level: cap === null ? (used >= NEAR_SHARE * 100 ? "near" : "calm") : levelOf(used, cap),
      used: percentWords(window),
      rest: ` used${resetPart(window.resetsAt, now)}`,
    };
  }
  if (use.today === undefined) return { kind: "waiting" };
  const used = kind === "dailyTokens" ? use.today.tokens : use.today.dollars;
  const words = kind === "dailyTokens" ? tokensShort : dollarsWords;
  if (cap === null) {
    return {
      kind: "read",
      share: null,
      mark: null,
      level: "calm",
      used: words(used),
      rest: " today · no cap",
    };
  }
  return {
    kind: "read",
    share: Math.min(100, (used / cap) * 100),
    mark: null,
    level: levelOf(used, cap),
    used: words(used),
    rest: ` of ${words(cap)} today${resetPart(use.todayResetsAt, now)}`,
  };
}

/** The badge on an engine's card: how its use stands against the caps that hold a Start. */
export interface EngineStanding {
  readonly tone: "danger" | "warning" | "neutral" | "success";
  readonly words: string;
}

/**
 * How an engine stands, by the caps that hold a Start: on, as typed, and whose measure is ticked in
 * the saved measures. Past one wins, then near one; then windows not read yet while a Window cap is
 * on, no caps on, or within them.
 */
export function engineStandingOf(
  caps: CapsText,
  use: EngineUse,
  measures: readonly UsageMeasure[],
  now: Date = new Date(),
): EngineStanding {
  const holding = CAP_KINDS.filter(
    (kind) =>
      measures.includes(CAP_MEASURES[kind]) && capNumberOf(kind, capTextOf(caps, kind)) !== null,
  );
  const levels = holding.flatMap((kind) => {
    const reading = capReadingOf(kind, caps, use, now);
    return reading.kind === "read" ? [reading.level] : [];
  });
  if (levels.includes("over")) return { tone: "danger", words: "Past a cap" };
  if (levels.includes("near")) return { tone: "warning", words: "Near a cap" };
  if (use.windows === null && holding.some(isWindowCap)) {
    return { tone: "neutral", words: "Windows not read yet" };
  }
  if (holding.length === 0) return { tone: "neutral", words: "No caps on" };
  return { tone: "success", words: "Within its caps" };
}

const MEASURE_PHRASES: Readonly<Record<UsageMeasure, string>> = {
  tokens: "tokens",
  fiveHourWindow: "the 5-hour window",
  sevenDayWindow: "the 7-day window",
  cost: "cost",
};

/** Under a cap whose measure isn't ticked: it is kept, and holds nothing. */
export function offNoteOf(kind: CapKind): string {
  return `Holds no Start: Usage estimates aren't made in ${MEASURE_PHRASES[CAP_MEASURES[kind]]}.`;
}

/** The toast once a measure is ticked or unticked, the ticked ones by their labels. */
export function measuresSavedWords(labels: readonly string[]): string {
  return labels.length === 0
    ? "Usage estimates are off."
    : `Usage estimates now in ${labels.join(", ")}.`;
}

/** "1 Task waits in the queue for a cap", "3 Tasks wait …". */
export function waitingForCapWords(count: number): string {
  return count === 1
    ? "1 Task waits in the queue for a cap"
    : `${count} Tasks wait in the queue for a cap`;
}
