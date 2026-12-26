import type { RoutineEngine, RoutineUsageCap } from "@the-office/contracts";

/** One measure of an engine's use, against the usage cap on it. */
export interface CapReading {
  /** The part of the usage cap it is held to. */
  readonly part: keyof RoutineUsageCap;
  /** "Claude Code · 5-hour window". */
  readonly label: string;
  /** In %; null while it isn't read yet. */
  readonly used: number | null;
  readonly cap: number;
}

/** Every measure the engines are capped by; none for an engine nothing caps. */
export function capReadingsOf(
  engines: readonly RoutineEngine[],
  usageCap: RoutineUsageCap,
): CapReading[] {
  return engines.flatMap(({ name, measure }): CapReading[] => {
    if (measure.kind === "usage-windows") {
      return [
        {
          part: "fiveHour",
          label: `${name} · 5-hour window`,
          used: measure.fiveHour,
          cap: usageCap.fiveHour,
        },
        {
          part: "sevenDay",
          label: `${name} · 7-day window`,
          used: measure.sevenDay,
          cap: usageCap.sevenDay,
        },
      ];
    }
    const { tokens, dollars } = measure;
    return [
      ...(tokens
        ? [
            {
              part: "dailyCap" as const,
              label: `${name} · Daily cap on tokens`,
              used: shareOf(tokens),
              cap: usageCap.dailyCap,
            },
          ]
        : []),
      ...(dollars
        ? [
            {
              part: "dailyCap" as const,
              label: `${name} · Daily cap on dollars`,
              used: shareOf(dollars),
              cap: usageCap.dailyCap,
            },
          ]
        : []),
    ];
  });
}

function shareOf({ used, cap }: { readonly used: number; readonly cap: number }): number {
  return cap > 0 ? (used / cap) * 100 : 100;
}

/** The engines with no usage windows and no Daily cap, which no usage cap holds. */
export function uncappedEngines(engines: readonly RoutineEngine[]): string[] {
  return engines
    .filter(
      ({ measure }) =>
        measure.kind === "daily-cap" && measure.tokens === null && measure.dollars === null,
    )
    .map(({ name }) => name);
}
