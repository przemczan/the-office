import type { EngineCaps, EngineId, UsageMeasure } from "@the-office/contracts";

export type CapKind = "fiveHour" | "sevenDay" | "dailyTokens" | "dailyDollars";

/** The caps in the order an engine's card shows them: Window caps, then Daily caps. */
export const CAP_KINDS: readonly CapKind[] = [
  "fiveHour",
  "sevenDay",
  "dailyTokens",
  "dailyDollars",
];

/** The measure a cap kind is estimated in: a cap holds a Start only while its measure is ticked. */
export const CAP_MEASURES: Readonly<Record<CapKind, UsageMeasure>> = {
  fiveHour: "fiveHourWindow",
  sevenDay: "sevenDayWindow",
  dailyTokens: "tokens",
  dailyDollars: "cost",
};

export const isWindowCap = (kind: CapKind): kind is "fiveHour" | "sevenDay" =>
  kind === "fiveHour" || kind === "sevenDay";

/**
 * One engine id's caps as their fields read while the user types; an empty field is a cap that is
 * off. `windows` is there exactly where the engine id has usage windows, as the service gives it.
 */
export interface CapsText {
  readonly engineId: EngineId;
  readonly windows?: { readonly fiveHour: string; readonly sevenDay: string };
  readonly dailyTokens: string;
  readonly dailyDollars: string;
}

const textOf = (cap: number | null): string => (cap === null ? "" : String(cap));

/** An engine's saved caps as its card's fields read them. */
export function capsTextOf({ engineId, windows, dailyTokens, dailyDollars }: EngineCaps): CapsText {
  return {
    engineId,
    ...(windows && {
      windows: { fiveHour: textOf(windows.fiveHour), sevenDay: textOf(windows.sevenDay) },
    }),
    dailyTokens: textOf(dailyTokens),
    dailyDollars: textOf(dailyDollars),
  };
}

export function capTextOf(caps: CapsText, kind: CapKind): string {
  return isWindowCap(kind) ? (caps.windows?.[kind] ?? "") : caps[kind];
}

/** The caps with one field as typed; a Window cap's field only on an engine with windows. */
export function withCapText(caps: CapsText, kind: CapKind, text: string): CapsText {
  if (!isWindowCap(kind)) return { ...caps, [kind]: text };
  return caps.windows ? { ...caps, windows: { ...caps.windows, [kind]: text } } : caps;
}

/** A cap's field read as a number, or null when empty (off). */
export const capOf = (text: string): number | null => (text.trim() === "" ? null : numberIn(text));

/** Tokens may be typed with thousands separators, as the wait reasons write them. */
const numberIn = (text: string): number => Number(text.trim().replaceAll(",", ""));

/** What's wrong with a cap's field, or undefined; an empty field is a cap that is off. */
export function capFieldProblem(kind: CapKind, text: string): string | undefined {
  if (text.trim() === "") return undefined;
  const value = numberIn(text);
  switch (kind) {
    case "fiveHour":
    case "sevenDay":
      return Number.isInteger(value) && value >= 1 && value <= 100
        ? undefined
        : "Give a whole % from 1 to 100, or leave it empty for no cap.";
    case "dailyTokens":
      return Number.isInteger(value) && value > 0
        ? undefined
        : "Give a whole number of tokens above 0, or leave it empty for no cap.";
    case "dailyDollars":
      return Number.isFinite(value) && value > 0
        ? undefined
        : "Give dollars above 0, such as 20 or 7.5, or leave it empty for no cap.";
  }
}

/** A cap's field as the number it holds, or null when it is empty or has a problem. */
export function capNumberOf(kind: CapKind, text: string): number | null {
  return capFieldProblem(kind, text) === undefined ? capOf(text) : null;
}
