import type {
  EngineAddition,
  EngineChange,
  EngineEdit,
  EngineFields,
  EngineId,
  EngineModelPrice,
  EngineSettings,
  EngineSettingsChange,
  OfferedModel,
} from "@the-office/contracts";
import {
  draftedIdAt,
  engineAt,
  engineSelectionsOf,
  withoutEngine,
  type EngineSelection,
} from "./engine-list-words.ts";
import {
  draftedEngines,
  draftOf,
  offeredModelsOf,
  priceTextIn,
  saveHeldInDraft,
  switchSizeOf,
  windowStartAt,
  windowStartSettingsOf,
  withOfferedDefaultModel,
  type EngineSettingsDraft,
  type PricedModel,
} from "./engine-settings-draft.ts";
import { priceOf } from "./model-price-fields.ts";

/**
 * One request of a Save of Settings › Engines. Save sends only what the user changed, each engine
 * and each setting on its own, so what another person saved meanwhile stays (spec: Settings ›
 * Engines).
 */
export type EngineSettingsStep =
  | { readonly kind: "add"; readonly at: EngineSelection; readonly addition: EngineAddition }
  | { readonly kind: "change"; readonly engineId: EngineId; readonly change: EngineChange }
  | { readonly kind: "settings"; readonly changes: EngineSettingsChange }
  | {
      readonly kind: "place-stand-in";
      readonly engineId: EngineId;
      readonly after: EngineId | null;
    }
  | { readonly kind: "remove-stand-in"; readonly engineId: EngineId };

/**
 * What Save sends, in order: the engines added, the engines changed, the Office-wide settings
 * changed, then the Stand-in Engines taken off and placed. Undefined while something drafted holds
 * Save (`saveHeldInDraft`).
 */
export function saveStepsOf(
  draft: EngineSettingsDraft,
  saved: EngineSettings,
): readonly EngineSettingsStep[] | undefined {
  if (saveHeldInDraft(draft, saved)) return undefined;
  const base = draftOf(saved);
  const settings = settingsStepOf(draft, base, saved);
  return [
    ...engineStepsOf(draft, base, saved),
    ...(settings ? [settings] : []),
    ...standInStepsOf(base.standInEngines, draft.standInEngines),
  ];
}

function engineStepsOf(
  draft: EngineSettingsDraft,
  base: EngineSettingsDraft,
  saved: EngineSettings,
): EngineSettingsStep[] {
  const drafted = draftedEngines(draft, saved);
  const offered = offeredModelsOf(draft, saved);
  return engineSelectionsOf(draft).flatMap((at): EngineSettingsStep[] => {
    const engine = engineAt(draft, at);
    if (!engine) return [];
    const ownModels = offered.filter(({ engineId }) => engineId === draftedIdAt(drafted, at));
    if (engine.id === undefined) {
      const modelPrices = ownModels.flatMap(({ model }) => {
        const price = priceOf(priceTextIn(draft, { engineId: draftedIdAt(drafted, at), model }));
        return price ? [{ model, price }] : [];
      });
      return [{ kind: "add", at, addition: { engine: fieldsOf(engine), modelPrices } }];
    }
    const change = engineChangeOf(engine.id, engine, draft, base, saved, ownModels);
    return change ? [{ kind: "change", engineId: engine.id, change }] : [];
  });
}

/** A saved engine's change, or undefined while neither it, its own prices nor its Window start changed. */
function engineChangeOf(
  engineId: EngineId,
  engine: EngineEdit,
  draft: EngineSettingsDraft,
  base: EngineSettingsDraft,
  saved: EngineSettings,
  ownModels: readonly PricedModel[],
): EngineChange | undefined {
  const baseEngine = engineSelectionsOf(base)
    .map((at) => engineAt(base, at))
    .find((each) => each?.id === engineId);
  const fields = fieldsOf(engine);
  const modelPrices: EngineModelPrice[] = changedPricesOf(draft, base, ownModels).map(
    ({ model, price }) => ({ model, price }),
  );
  const windowStart = windowStartAt(draft, saved, engineId);
  const baseWindowStart = windowStartAt(base, saved, engineId);
  const windowStartChanged =
    windowStart !== undefined &&
    !sameValue(
      windowStartSettingsOf(windowStart),
      baseWindowStart && windowStartSettingsOf(baseWindowStart),
    );
  const engineChanged = !baseEngine || !sameValue(fields, fieldsOf(baseEngine));
  if (!engineChanged && modelPrices.length === 0 && !windowStartChanged) return undefined;
  return {
    engine: fields,
    ...(modelPrices.length > 0 ? { modelPrices } : {}),
    ...(windowStartChanged ? { windowStart: windowStartSettingsOf(windowStart) } : {}),
  };
}

/** The Office-wide settings the user changed, or undefined while none is. */
function settingsStepOf(
  draft: EngineSettingsDraft,
  base: EngineSettingsDraft,
  saved: EngineSettings,
): EngineSettingsStep | undefined {
  const sharedModels = offeredModelsOf(draft, saved).filter(({ engineId }) => engineId === null);
  const modelPrices = changedPricesOf(draft, base, sharedModels);
  const askBeforeSwitchAbove = switchSizeOf(draft.askBeforeSwitchAbove);
  const changes: EngineSettingsChange = {
    ...(draft.officeDefault && !sameValue(draft.officeDefault, base.officeDefault)
      ? { officeDefault: draft.officeDefault }
      : {}),
    ...(sameValue(draft.searchEndpoint, base.searchEndpoint)
      ? {}
      : { searchEndpoint: draft.searchEndpoint }),
    ...(modelPrices.length > 0 ? { modelPrices } : {}),
    ...(askBeforeSwitchAbove === undefined ||
    askBeforeSwitchAbove === switchSizeOf(base.askBeforeSwitchAbove)
      ? {}
      : { askBeforeSwitchAbove }),
  };
  return Object.keys(changes).length > 0 ? { kind: "settings", changes } : undefined;
}

/** The prices of `models` whose fields the user changed, each read as a price or none. */
function changedPricesOf(
  draft: EngineSettingsDraft,
  base: EngineSettingsDraft,
  models: readonly PricedModel[],
): OfferedModel[] {
  return models.flatMap((offered) => {
    const text = priceTextIn(draft, offered);
    if (sameValue(text, priceTextIn(base, offered))) return [];
    const price = priceOf(text);
    return price === undefined ? [] : [{ ...offered, price }];
  });
}

/**
 * The Stand-in Engine requests that turn `before` into `after`: each engine taken off, then each
 * engine placed right after the one it follows in `after` where it doesn't yet. Each request moves
 * one engine on the list as stored, so another person's moves meanwhile stay.
 */
export function standInStepsOf(
  before: readonly EngineId[],
  after: readonly EngineId[],
): EngineSettingsStep[] {
  const removed = before.filter((engineId) => !after.includes(engineId));
  const steps: EngineSettingsStep[] = removed.map((engineId) => ({
    kind: "remove-stand-in",
    engineId,
  }));
  let listed = before.filter((engineId) => after.includes(engineId));
  after.forEach((engineId, index) => {
    const follows = after[index - 1] ?? null;
    const at = listed.indexOf(engineId);
    if (at >= 0 && (listed[at - 1] ?? null) === follows) return;
    steps.push({ kind: "place-stand-in", engineId, after: follows });
    const others = listed.filter((each) => each !== engineId);
    const placedAt = follows === null ? 0 : others.indexOf(follows) + 1;
    listed = [...others.slice(0, placedAt), engineId, ...others.slice(placedAt)];
  });
  return steps;
}

/** A drafted engine as adding or changing it sends it: without its id, an endpoint on a model it offers. */
function fieldsOf(engine: EngineEdit): EngineFields {
  const { id: _id, ...fields } =
    engine.kind === "openai-compatible-api" ? withOfferedDefaultModel(engine) : engine;
  return fields;
}

/**
 * The draft once the settings are read again as `saved`: what the user changed since `base` stays
 * as drafted, everything else, another person's saves among them, as `saved` has it. An engine
 * removed meanwhile leaves the draft; one not saved yet stays at the end of its type's engines.
 */
export function rebasedDraft(
  draft: EngineSettingsDraft,
  base: EngineSettings,
  saved: EngineSettings,
): EngineSettingsDraft {
  const before = draftOf(base);
  const after = draftOf(saved);
  return {
    claudeCodeEngines: rebasedEngines(
      draft.claudeCodeEngines,
      before.claudeCodeEngines,
      after.claudeCodeEngines,
    ),
    codexEngines: rebasedEngines(draft.codexEngines, before.codexEngines, after.codexEngines),
    copilotCliEngines: rebasedEngines(
      draft.copilotCliEngines,
      before.copilotCliEngines,
      after.copilotCliEngines,
    ),
    geminiCliEngines: rebasedEngines(
      draft.geminiCliEngines,
      before.geminiCliEngines,
      after.geminiCliEngines,
    ),
    apiEndpoints: rebasedEngines(draft.apiEndpoints, before.apiEndpoints, after.apiEndpoints),
    officeDefault: keptUnlessChanged(
      draft.officeDefault,
      before.officeDefault,
      after.officeDefault,
    ),
    searchEndpoint: keptUnlessChanged(
      draft.searchEndpoint,
      before.searchEndpoint,
      after.searchEndpoint,
    ),
    modelPrices: keptByKey(draft.modelPrices, before.modelPrices, after.modelPrices),
    standInEngines: keptUnlessChanged(
      draft.standInEngines,
      before.standInEngines,
      after.standInEngines,
    ),
    askBeforeSwitchAbove: keptUnlessChanged(
      draft.askBeforeSwitchAbove,
      before.askBeforeSwitchAbove,
      after.askBeforeSwitchAbove,
    ),
    windowStarts: keptByKey(draft.windowStarts, before.windowStarts, after.windowStarts),
  };
}

/** Each engine as `now` has it, unless the user changed it since `was`; the new ones after. */
function rebasedEngines<Edit extends EngineEdit>(
  drafted: readonly Edit[],
  was: readonly Edit[],
  now: readonly Edit[],
): readonly Edit[] {
  return [
    ...now.map((engine) => {
      const mine = drafted.find(({ id }) => id === engine.id);
      const changed =
        mine &&
        !sameValue(
          mine,
          was.find(({ id }) => id === engine.id),
        );
      return changed ? mine : engine;
    }),
    ...drafted.filter(({ id }) => id === undefined),
  ];
}

function keptUnlessChanged<Value>(mine: Value, was: Value, now: Value): Value {
  return sameValue(mine, was) ? now : mine;
}

function keptByKey<Value>(
  mine: Readonly<Record<string, Value>>,
  was: Readonly<Record<string, Value>>,
  now: Readonly<Record<string, Value>>,
): Readonly<Record<string, Value>> {
  const keys = new Set([...Object.keys(mine), ...Object.keys(was), ...Object.keys(now)]);
  return Object.fromEntries(
    [...keys].flatMap((key) => {
      const value = sameValue(mine[key], was[key]) ? now[key] : mine[key];
      return value === undefined ? [] : [[key, value]];
    }),
  );
}

/** What a Save that stopped part way did: the settings as last answered, and the engines it added. */
export interface EngineSettingsSaveOutcome {
  /** Undefined while no request was answered. */
  readonly saved: EngineSettings | undefined;
  readonly added: readonly EngineSelection[];
  /** The refusal that stopped it, or undefined once every request was answered. */
  readonly error: Error | undefined;
}

/**
 * Sends each step in order through `send`, stopping at the first refused, so what was sent before
 * it stays saved and the rest stays drafted.
 */
export async function savedSteps(
  steps: readonly EngineSettingsStep[],
  send: (step: EngineSettingsStep) => Promise<EngineSettings>,
): Promise<EngineSettingsSaveOutcome> {
  let saved: EngineSettings | undefined;
  const added: EngineSelection[] = [];
  for (const step of steps) {
    try {
      saved = await send(step);
    } catch (error) {
      return { saved, added, error: error instanceof Error ? error : new Error(String(error)) };
    }
    if (step.kind === "add") added.push(step.at);
  }
  return { saved, added, error: undefined };
}

/** The draft without the new engines a Save added, which the settings it answered list now. */
export function withoutAdded(
  draft: EngineSettingsDraft,
  added: readonly EngineSelection[],
): EngineSettingsDraft {
  // From the last of each type, so each one's place still names it.
  return added
    .toSorted((one, other) => other.index - one.index)
    .reduce((left, at) => withoutEngine(left, at), draft);
}

/** Whether two drafted values read the same, whatever the order of their fields. */
function sameValue(one: unknown, other: unknown): boolean {
  return canonical(one) === canonical(other);
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, each: unknown) =>
    each !== null && typeof each === "object" && !Array.isArray(each)
      ? Object.fromEntries(
          Object.entries(each).toSorted(([one], [other]) => one.localeCompare(other)),
        )
      : each,
  );
}
