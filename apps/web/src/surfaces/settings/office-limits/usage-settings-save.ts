import type {
  EngineCaps,
  EngineCapsChange,
  EngineId,
  UsageMeasure,
  UsageSettings,
} from "@the-office/contracts";
import { MEASURES } from "../../../shell/work/usage-estimate-words.ts";
import {
  capFieldProblem,
  capOf,
  capTextOf,
  draftOf,
  type CapKind,
  type CapsText,
  type UsageSettingsDraft,
} from "./usage-settings-draft.ts";

/**
 * One request of a Save: a measure ticked or unticked, or the caps of one engine the user changed.
 * Each is merged by the service onto the settings as stored, so nothing is sent whole.
 */
export type UsageSettingsStep =
  | { readonly kind: "measure"; readonly measure: UsageMeasure; readonly ticked: boolean }
  | { readonly kind: "caps"; readonly engineId: EngineId; readonly change: EngineCapsChange };

const CAP_KINDS: readonly CapKind[] = ["fiveHour", "sevenDay", "dailyTokens", "dailyDollars"];

/** The cap as saved, null when off, or when the engine has no such cap. */
function savedCap(caps: EngineCaps | undefined, kind: CapKind): number | null {
  if (kind === "fiveHour" || kind === "sevenDay") return caps?.windows?.[kind] ?? null;
  return caps?.[kind] ?? null;
}

/** Whether a field reads as the cap it was drafted from: "200,000" against a saved 200000 does. */
function readsAs(kind: CapKind, text: string, cap: number | null): boolean {
  return capFieldProblem(kind, text) === undefined && capOf(text) === cap;
}

/** Whether the field of `kind` is there, as Window caps are only on an engine with windows. */
const hasField = (caps: CapsText, kind: CapKind): boolean =>
  (kind !== "fiveHour" && kind !== "sevenDay") || caps.windows !== undefined;

/**
 * The requests that save what the user changed against the `saved` settings, measures first, then
 * each engine with only the cap kinds whose fields changed; none for no change. Undefined while a
 * field has a problem.
 */
export function saveStepsOf(
  draft: UsageSettingsDraft,
  saved: UsageSettings,
): readonly UsageSettingsStep[] | undefined {
  const problem = draft.caps.some((caps) =>
    CAP_KINDS.some((kind) => capFieldProblem(kind, capTextOf(caps, kind)) !== undefined),
  );
  if (problem) return undefined;
  const measures = MEASURES.flatMap((measure): UsageSettingsStep[] => {
    const ticked = draft.measures.includes(measure);
    return ticked === saved.measures.includes(measure)
      ? []
      : [{ kind: "measure", measure, ticked }];
  });
  const caps = draft.caps.flatMap((drafted): UsageSettingsStep[] => {
    const was = saved.caps.find(({ engineId }) => engineId === drafted.engineId);
    if (was === undefined) return [];
    const changed = CAP_KINDS.filter(
      (kind) =>
        hasField(drafted, kind) && !readsAs(kind, capTextOf(drafted, kind), savedCap(was, kind)),
    );
    if (changed.length === 0) return [];
    const cap = (kind: CapKind): number | null => capOf(capTextOf(drafted, kind));
    const windows = changed.filter((kind) => kind === "fiveHour" || kind === "sevenDay");
    const change: EngineCapsChange = {
      ...(windows.length > 0 && {
        windows: Object.fromEntries(windows.map((kind) => [kind, cap(kind)])),
      }),
      ...(changed.includes("dailyTokens") && { dailyTokens: cap("dailyTokens") }),
      ...(changed.includes("dailyDollars") && { dailyDollars: cap("dailyDollars") }),
    };
    return [{ kind: "caps", engineId: drafted.engineId, change }];
  });
  return [...measures, ...caps];
}

/**
 * The draft once the settings are read again as `saved`: what the user changed since `base` (a
 * measure ticked or a cap typed) stays as drafted, everything else, another person's saves among
 * them, as `saved` has it. An engine added meanwhile joins the draft, one removed leaves it.
 */
export function rebasedDraft(
  draft: UsageSettingsDraft,
  base: UsageSettings,
  saved: UsageSettings,
): UsageSettingsDraft {
  const now = draftOf(saved);
  return {
    measures: MEASURES.filter((measure) => {
      const mine = draft.measures.includes(measure);
      return mine === base.measures.includes(measure) ? saved.measures.includes(measure) : mine;
    }),
    caps: now.caps.map((current) => {
      const mine = draft.caps.find(({ engineId }) => engineId === current.engineId);
      if (mine === undefined) return current;
      const was = base.caps.find(({ engineId }) => engineId === current.engineId);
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
    }),
  };
}

/** What a Save that stopped part way did: the settings as last answered, and the refusal if any. */
export interface UsageSettingsSaveOutcome {
  /** Undefined while no request was answered. */
  readonly saved: UsageSettings | undefined;
  /** The refusal that stopped it, or undefined once every request was answered. */
  readonly error: Error | undefined;
}

/**
 * Sends each step in order through `send`, stopping at the first refused, so what was sent before
 * it stays saved and the rest stays drafted.
 */
export async function savedSteps(
  steps: readonly UsageSettingsStep[],
  send: (step: UsageSettingsStep) => Promise<UsageSettings>,
): Promise<UsageSettingsSaveOutcome> {
  let saved: UsageSettings | undefined;
  for (const step of steps) {
    try {
      saved = await send(step);
    } catch (error) {
      return { saved, error: error instanceof Error ? error : new Error(String(error)) };
    }
  }
  return { saved, error: undefined };
}
