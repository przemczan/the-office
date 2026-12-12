import type { EngineCaps, EngineCapsChange, EngineId, UsageSettings } from "@the-office/contracts";
import {
  CAP_KINDS,
  capFieldProblem,
  capOf,
  capsTextOf,
  capTextOf,
  isWindowCap,
  type CapKind,
  type CapsText,
} from "./usage-settings-draft.ts";

/** The cap as saved, null when off, or when the engine has no such cap. */
function savedCap(caps: EngineCaps | undefined, kind: CapKind): number | null {
  if (isWindowCap(kind)) return caps?.windows?.[kind] ?? null;
  return caps?.[kind] ?? null;
}

/** Whether a field reads as the cap it was drafted from: "200,000" against a saved 200000 does. */
function readsAs(kind: CapKind, text: string, cap: number | null): boolean {
  return capFieldProblem(kind, text) === undefined && capOf(text) === cap;
}

/** Whether the field of `kind` is there, as Window caps are only on an engine with windows. */
const hasField = (caps: CapsText, kind: CapKind): boolean =>
  !isWindowCap(kind) || caps.windows !== undefined;

/** What an engine's card would save against its saved caps. */
export interface EngineCapsSave {
  /** Whether a field reads other than as saved: the card shows its foot. */
  readonly changed: boolean;
  /** What Save sends: only the cap kinds changed; undefined while nothing changed or a field has a problem. */
  readonly change: EngineCapsChange | undefined;
}

/**
 * What saves the user's changes to one engine's caps against `saved`, its caps as stored: only the
 * cap kinds whose fields changed, null for a cap turned off, so another person's change to another
 * kind meanwhile stays.
 */
export function engineCapsSaveOf(drafted: CapsText, saved: EngineCaps | undefined): EngineCapsSave {
  const changed = CAP_KINDS.filter(
    (kind) =>
      hasField(drafted, kind) && !readsAs(kind, capTextOf(drafted, kind), savedCap(saved, kind)),
  );
  if (changed.length === 0) return { changed: false, change: undefined };
  const problem = CAP_KINDS.some(
    (kind) => capFieldProblem(kind, capTextOf(drafted, kind)) !== undefined,
  );
  if (problem) return { changed: true, change: undefined };
  const cap = (kind: CapKind): number | null => capOf(capTextOf(drafted, kind));
  const windows = changed.filter(isWindowCap);
  return {
    changed: true,
    change: {
      ...(windows.length > 0 && {
        windows: Object.fromEntries(windows.map((kind) => [kind, cap(kind)])),
      }),
      ...(changed.includes("dailyTokens") && { dailyTokens: cap("dailyTokens") }),
      ...(changed.includes("dailyDollars") && { dailyDollars: cap("dailyDollars") }),
    },
  };
}

/** The engine's caps as saved, by its id. */
export const savedCapsOf = (settings: UsageSettings, engineId: EngineId): EngineCaps | undefined =>
  settings.caps.find((caps) => caps.engineId === engineId);

/**
 * Every engine's caps as drafted, once the settings are read again as `saved`: what the user
 * changed since `base` stays as drafted, everything else, another person's saves among them, as
 * `saved` has it. An engine added meanwhile joins, one removed leaves, and an account that gained or
 * lost usage windows gains or loses its Window caps.
 */
export function rebasedDrafts(
  drafts: readonly CapsText[],
  base: UsageSettings,
  saved: UsageSettings,
): readonly CapsText[] {
  return saved.caps.map((savedCaps) => {
    const current = capsTextOf(savedCaps);
    const mine = drafts.find(({ engineId }) => engineId === current.engineId);
    if (mine === undefined) return current;
    const was = savedCapsOf(base, current.engineId);
    const kept = (kind: CapKind): string | undefined =>
      hasField(mine, kind) &&
      hasField(current, kind) &&
      !readsAs(kind, capTextOf(mine, kind), savedCap(was, kind))
        ? capTextOf(mine, kind)
        : undefined;
    return {
      ...current,
      ...(current.windows && {
        windows: {
          fiveHour: kept("fiveHour") ?? current.windows.fiveHour,
          sevenDay: kept("sevenDay") ?? current.windows.sevenDay,
        },
      }),
      dailyTokens: kept("dailyTokens") ?? current.dailyTokens,
      dailyDollars: kept("dailyDollars") ?? current.dailyDollars,
    };
  });
}

/**
 * The drafts once one engine's Save is answered with `saved`: that engine's caps as saved, every
 * other engine's rebased, so their unsaved changes stay.
 */
export function draftsAfterSave(
  drafts: readonly CapsText[],
  base: UsageSettings,
  saved: UsageSettings,
  engineId: EngineId,
): readonly CapsText[] {
  return rebasedDrafts(drafts, base, saved).map((caps) => {
    const savedCaps = caps.engineId === engineId ? savedCapsOf(saved, engineId) : undefined;
    return savedCaps ? capsTextOf(savedCaps) : caps;
  });
}
