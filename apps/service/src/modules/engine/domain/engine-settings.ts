import type { EngineRemoval } from "./engine-removal.js";
import { EngineSettingsRefused, ENGINES_CHANGED_MEANWHILE } from "./engine-settings-refused.js";
import { standInListProblems, standInListWithout } from "./stand-in-engines.js";
import {
  effortsTakenBy,
  ENGINE_TYPE_NAMES,
  engineIdFor,
  FIRST_CLAUDE_CODE_ENGINE,
  listsItsModels,
  offeredModels,
  pricedPerEngine,
  type ApiEngine,
  type ClaudeCodeEngine,
  type CodexEngine,
  type CopilotCliEngine,
  type Effort,
  type Engine,
  type EngineId,
  type EngineModel,
  type GeminiCliEngine,
  type OfficeDefault,
} from "./engines.js";
import {
  keptModelPrices,
  priceKeyOf,
  pricedModels,
  type ModelPrice,
  type OfferedModel,
  type PricedModel,
} from "./model-prices.js";

/** The web search WebSearch goes through for the OpenAI-compatible API: SearXNG's JSON API. */
export interface SearchEndpoint {
  readonly baseUrl: string;
}

/** The engines' Office-wide settings, which Settings › Engines holds (spec §5.4). */
export interface EngineSettings {
  /** In the order Settings › Engines lists them. */
  readonly engines: readonly Engine[];
  /**
   * The engine type and account every Role runs on unless something more specific applies; none
   * only while no engine is listed, so nothing runs.
   */
  readonly officeDefault: OfficeDefault | null;
  /** Null until the user sets one. */
  readonly searchEndpoint: SearchEndpoint | null;
  /** Only the models offered now that have a Model price. */
  readonly modelPrices: readonly PricedModel[];
  /** The Stand-in Engines, each listed once, in the order `engineToRunOn` tries them. */
  readonly standInEngines: readonly EngineId[];
  /** The context size, in tokens, above which a switch of a running Stage asks first; 0 always asks. */
  readonly askBeforeSwitchAbove: number;
}

/**
 * A switch loses the prompt cache, so the whole context is written again: above this many tokens
 * that costs enough to ask first.
 */
export const DEFAULT_ASK_BEFORE_SWITCH_ABOVE = 100_000;

/** Above any model's context window, and within the `integer` column it is kept in. */
export const ASK_BEFORE_SWITCH_ABOVE_MOST = 10_000_000;

/** The first Claude Code engine, as the upgrade leaves it. */
export const FIRST_OFFICE_DEFAULT: OfficeDefault = {
  engineType: FIRST_CLAUDE_CODE_ENGINE.kind,
  engineId: FIRST_CLAUDE_CODE_ENGINE.id,
};

export const DEFAULT_ENGINE_SETTINGS: EngineSettings = {
  engines: [FIRST_CLAUDE_CODE_ENGINE],
  officeDefault: FIRST_OFFICE_DEFAULT,
  searchEndpoint: null,
  modelPrices: [],
  standInEngines: [],
  askBeforeSwitchAbove: DEFAULT_ASK_BEFORE_SWITCH_ABOVE,
};

/**
 * What every engine edit leaves out or may: the `id` of a new engine, and the default effort, which
 * left out keeps the stored one (Not set on a new engine).
 */
type EditOf<E extends Engine, Kept extends keyof E = never> = Omit<
  E,
  "id" | "defaultEffort" | Kept
> & {
  readonly id?: EngineId;
  readonly defaultEffort?: Effort | null;
};

/**
 * A Claude Code engine as Settings › Engines saves it: without an `id` when it is new, and never
 * with the models its account listed, which only asking it sets (a Save keeps them).
 */
export type ClaudeCodeEngineEdit = EditOf<ClaudeCodeEngine, "listedModels">;

/**
 * An API engine as Settings › Engines saves it: without an `id` when it is new, and without a `key`
 * when it keeps the one kept.
 */
export type ApiEngineEdit = EditOf<ApiEngine, "key"> & { readonly key?: string };

/**
 * A Codex engine as Settings › Engines saves it: without an `id` when it is new, and never with
 * its API key, which only signing it in sets (a Save keeps the one kept), nor its listed models.
 */
export type CodexEngineEdit = EditOf<CodexEngine, "apiKey" | "listedModels">;

/**
 * A Copilot CLI engine as Settings › Engines saves it: without an `id` when it is new, and never
 * with its token, which only "Paste a token instead" sets (a Save keeps the one kept), nor its
 * listed models.
 */
export type CopilotCliEngineEdit = EditOf<CopilotCliEngine, "token" | "listedModels">;

/**
 * A Gemini CLI engine as Settings › Engines saves it: without an `id` when it is new, and never
 * with its API key, which only its own route sets (a Save keeps the one kept).
 */
export type GeminiCliEngineEdit = EditOf<GeminiCliEngine, "apiKey">;

export type EngineEdit =
  | ClaudeCodeEngineEdit
  | ApiEngineEdit
  | CodexEngineEdit
  | CopilotCliEngineEdit
  | GeminiCliEngineEdit;

export interface EngineSettingsEdit {
  /** Every engine, in order; a saved one left out is refused, as removing one moves what names it. */
  readonly engines: readonly EngineEdit[];
  /** None only with no engine listed. */
  readonly officeDefault: OfficeDefault | null;
  readonly searchEndpoint: SearchEndpoint | null;
  readonly modelPrices: readonly OfferedModel[];
  /** Left out, the stored list is kept. */
  readonly standInEngines?: readonly EngineId[];
  /** Left out, the stored size is kept. */
  readonly askBeforeSwitchAbove?: number;
}

export const ENGINE_NAME_LENGTH = 40;

/**
 * Every model that may be priced, in order, with its Model price or none: the models any Claude
 * Code engine offers, then those any Codex engine offers, then each API and Copilot CLI and Gemini
 * CLI engine's, in their order.
 */
export function offeredModelPrices({ engines, modelPrices }: EngineSettings): OfferedModel[] {
  const priceOf = (engineId: EngineId | null, model: string) =>
    modelPrices.find((each) => each.engineId === engineId && each.model === model)?.price ?? null;
  const pricedOnTheirOwn = engines.filter(pricedPerEngine).map(({ id }) => id);
  return [null, ...pricedOnTheirOwn].flatMap((engineId) =>
    modelsPricedUnder(engines, engineId).map((model) => ({
      engineId,
      model,
      price: priceOf(engineId, model),
    })),
  );
}

/**
 * The models priced under a price's `engineId`: null for the models every Claude Code engine
 * offers, then every Codex engine's, each priced once for them all, in order and once each; an
 * API, Copilot CLI or Gemini CLI engine's id for its own models.
 */
function modelsPricedUnder(
  engines: readonly Engine[],
  engineId: EngineId | null,
): readonly string[] {
  if (engineId === null) {
    return [
      ...new Set([
        ...engines.filter(({ kind }) => kind === "claude-code").flatMap(offeredModels),
        ...engines.filter(({ kind }) => kind === "codex").flatMap(offeredModels),
      ]),
    ];
  }
  const engine = engines.find(({ id }) => id === engineId);
  return engine !== undefined && pricedPerEngine(engine) ? offeredModels(engine) : [];
}

/**
 * The settings `edit` makes of `stored`: the engines in its order, a new one given its id from its
 * name, an API engine keeping its key unless the edit gives one, a Codex engine always keeping its
 * API key, a Copilot CLI engine its token and a Gemini CLI engine its API key; the Office default;
 * and the Model prices of the models offered, a removed engine's kept (`keptModelPrices`); the Stand-in Engines and the
 * ask-above size, the stored ones when left out. Refuses with every reason when they break a rule.
 */
export function changedEngineSettings(
  stored: EngineSettings,
  edit: EngineSettingsEdit,
): EngineSettings {
  return settingsOf(stored, edit, leftOutEngineProblems(stored.engines, edit.engines));
}

/** A Model price of one of an engine's own models, by the model's id; null clears it. */
export interface EngineModelPriceEdit {
  readonly model: string;
  readonly price: ModelPrice | null;
}

/** The engines' Office-wide settings a change gives; each left out stays as stored. */
export interface EngineSettingsChanges {
  readonly officeDefault?: OfficeDefault;
  readonly searchEndpoint?: SearchEndpoint | null;
  /** Only the models named change. */
  readonly modelPrices?: readonly OfferedModel[];
  readonly askBeforeSwitchAbove?: number;
  readonly standInEngines?: readonly EngineId[];
}

/**
 * The settings with one engine added at the end, and the id it takes from its name; its own models
 * priced as `ownPrices` gives. Refuses with every reason when they break a rule.
 */
export function settingsWithEngineAdded(
  stored: EngineSettings,
  engine: EngineEdit,
  ownPrices: readonly EngineModelPriceEdit[],
): { readonly settings: EngineSettings; readonly engineId: EngineId } {
  // As `changedEnginesOf` gives it, every other engine of the edit being a stored one.
  const engineId = engineIdFor(engine.name.trim(), new Set(stored.engines.map(({ id }) => id)));
  const { id: _id, ...added } = engine;
  const unchanged = unchangedEditOf(stored);
  const settings = changedEngineSettings(stored, {
    ...unchanged,
    engines: [...unchanged.engines, added],
    modelPrices: withPricesGiven(unchanged.modelPrices, ownPricesOn(engine, engineId, ownPrices)),
  });
  return { settings, engineId };
}

/**
 * The settings with the stored engine `engineId` changed in its place, its own models priced as
 * `ownPrices` gives (only those named change), every other engine as stored. Refuses with every
 * reason when they break a rule, or when the engine isn't listed or the edit changes its kind.
 */
export function settingsWithEngineChanged(
  stored: EngineSettings,
  engineId: EngineId,
  engine: EngineEdit,
  ownPrices: readonly EngineModelPriceEdit[],
): EngineSettings {
  if (stored.engines.find(({ id }) => id === engineId)?.kind !== engine.kind) {
    throw new EngineSettingsRefused([ENGINES_CHANGED_MEANWHILE]);
  }
  const unchanged = unchangedEditOf(stored);
  return changedEngineSettings(stored, {
    ...unchanged,
    engines: unchanged.engines.map((each) =>
      each.id === engineId ? { ...engine, id: engineId } : each,
    ),
    modelPrices: withPricesGiven(unchanged.modelPrices, ownPricesOn(engine, engineId, ownPrices)),
  });
}

/**
 * The settings with the Office-wide settings `changes` gives, each left out as stored, and the
 * Model prices named merged onto the stored ones. Refuses with every reason when they break a rule.
 */
export function settingsWithChanges(
  stored: EngineSettings,
  changes: EngineSettingsChanges,
): EngineSettings {
  const unchanged = unchangedEditOf(stored);
  return changedEngineSettings(stored, {
    ...unchanged,
    ...(changes.officeDefault === undefined ? {} : { officeDefault: changes.officeDefault }),
    ...(changes.searchEndpoint === undefined ? {} : { searchEndpoint: changes.searchEndpoint }),
    ...(changes.askBeforeSwitchAbove === undefined
      ? {}
      : { askBeforeSwitchAbove: changes.askBeforeSwitchAbove }),
    ...(changes.standInEngines === undefined ? {} : { standInEngines: changes.standInEngines }),
    modelPrices: withPricesGiven(unchanged.modelPrices, changes.modelPrices ?? []),
  });
}

/** The stored settings as an edit that changes nothing: every engine without its key, so each stays. */
function unchangedEditOf(stored: EngineSettings): Required<EngineSettingsEdit> {
  return {
    engines: stored.engines.map(engineEditOf),
    officeDefault: stored.officeDefault,
    searchEndpoint: stored.searchEndpoint,
    modelPrices: offeredModelPrices(stored),
    standInEngines: stored.standInEngines,
    askBeforeSwitchAbove: stored.askBeforeSwitchAbove,
  };
}

/** An engine as an edit that changes nothing: no key, token or sign-in, so each is kept. */
export function engineEditOf(engine: Engine): EngineEdit {
  const { id, name, defaultModel, defaultEffort } = engine;
  const common = { id, name, defaultModel, defaultEffort };
  switch (engine.kind) {
    case "claude-code":
      return { ...common, kind: engine.kind, claudeCodeP: engine.claudeCodeP };
    case "codex":
    case "copilot-cli":
    case "gemini-cli":
      return { ...common, kind: engine.kind };
    case "openai-compatible-api":
      return {
        ...common,
        kind: engine.kind,
        baseUrl: engine.baseUrl,
        models: engine.models.map((model) => ({ ...model })),
      };
  }
}

/** `offered` with each price `given` in its model's place, or added when it isn't offered there. */
function withPricesGiven(
  offered: readonly OfferedModel[],
  given: readonly OfferedModel[],
): OfferedModel[] {
  const givenByKey = new Map(given.map((each) => [priceKeyOf(each), each]));
  const offeredKeys = new Set(offered.map(priceKeyOf));
  return [
    ...offered.map((each) => givenByKey.get(priceKeyOf(each)) ?? each),
    ...given.filter((each) => !offeredKeys.has(priceKeyOf(each))),
  ];
}

/**
 * An engine's own prices as Model prices on `engineId`. Only an engine priced on its own takes them:
 * the Claude and Codex models' prices are shared, so they're changed Office-wide.
 */
function ownPricesOn(
  engine: EngineEdit,
  engineId: EngineId,
  ownPrices: readonly EngineModelPriceEdit[],
): OfferedModel[] {
  if (ownPrices.length > 0 && !pricedPerEngine(engine)) {
    throw new EngineSettingsRefused([
      `The ${ENGINE_TYPE_NAMES[engine.kind]} models' prices are shared by every ${ENGINE_TYPE_NAMES[engine.kind]} engine: change them with the engines' settings.`,
    ]);
  }
  return ownPrices.map(({ model, price }) => ({ engineId, model, price }));
}

/**
 * The Engine model the Office default gives: its engine on that engine's default model, the view
 * the engine cascade reads; none while no engine is listed.
 */
export function officeDefaultEngineModel(settings: EngineSettings): EngineModel | null {
  const { officeDefault, engines } = settings;
  const engine = officeDefault && engines.find(({ id }) => id === officeDefault.engineId);
  return engine ? { engineId: engine.id, model: engine.defaultModel } : null;
}

/**
 * The settings once the removal is done: the engine gone and the Office default moved to the
 * replacement, with its engine type, or to none with the only engine, the replacement in the
 * engine's place among the Stand-in Engines (`standInListWithout`), the rest kept. Refuses with
 * every reason when they break a rule.
 */
export function settingsWithoutEngine(
  stored: EngineSettings,
  removal: EngineRemoval,
): EngineSettings {
  const edit: EngineSettingsEdit = {
    engines: stored.engines.filter(({ id }) => id !== removal.engineId),
    officeDefault: stored.officeDefault && movedOfficeDefault(stored.officeDefault, removal),
    searchEndpoint: stored.searchEndpoint,
    modelPrices: stored.modelPrices,
    standInEngines: standInListWithout(
      stored.standInEngines,
      removal.engineId,
      removal.replacement?.id ?? null,
    ),
    askBeforeSwitchAbove: stored.askBeforeSwitchAbove,
  };
  return settingsOf(stored, edit, []);
}

function movedOfficeDefault(
  officeDefault: OfficeDefault,
  { engineId, replacement }: EngineRemoval,
): OfficeDefault | null {
  if (officeDefault.engineId !== engineId) return officeDefault;
  return replacement && { engineType: replacement.kind, engineId: replacement.id };
}

function settingsOf(
  stored: EngineSettings,
  edit: EngineSettingsEdit,
  problems: string[],
): EngineSettings {
  const engines = changedEnginesOf(stored.engines, edit.engines, problems);
  for (const engine of engines) {
    problems.push(
      ...engineProblems(
        engine,
        stored.engines.find(({ id }) => id === engine.id),
      ),
    );
  }
  problems.push(...duplicateNameProblems(engines));
  const officeDefault = officeDefaultOf(edit.officeDefault, engines, stored.engines);
  problems.push(...officeDefaultProblems(officeDefault, engines));
  const searchEndpoint = edit.searchEndpoint && { baseUrl: edit.searchEndpoint.baseUrl.trim() };
  if (searchEndpoint && !isWebAddress(searchEndpoint.baseUrl)) {
    problems.push("Give the search endpoint a base URL starting with http:// or https://.");
  }
  const offeredNow = (engineId: EngineId | null) => modelsPricedUnder(engines, engineId);
  const edited = pricedModels(edit.modelPrices, offeredNow, problems);
  const kept = keptModelPrices(
    stored.modelPrices,
    edited,
    (engineId) => modelsPricedUnder(stored.engines, engineId),
    offeredNow,
  );
  const standInEngines = edit.standInEngines ?? stored.standInEngines;
  problems.push(...standInListProblems(standInEngines, engines));
  const askBeforeSwitchAbove = edit.askBeforeSwitchAbove ?? stored.askBeforeSwitchAbove;
  if (
    !Number.isInteger(askBeforeSwitchAbove) ||
    askBeforeSwitchAbove < 0 ||
    askBeforeSwitchAbove > ASK_BEFORE_SWITCH_ABOVE_MOST
  ) {
    problems.push(
      `Give the context size to ask above as a whole number of tokens from 0 to ${ASK_BEFORE_SWITCH_ABOVE_MOST.toLocaleString("en-US")} (0 always asks).`,
    );
  }
  if (problems.length > 0) throw new EngineSettingsRefused([...new Set(problems)]);
  return {
    engines,
    officeDefault,
    searchEndpoint,
    modelPrices: [...edited, ...kept],
    standInEngines: [...standInEngines],
    askBeforeSwitchAbove,
  };
}

function changedEnginesOf(
  stored: readonly Engine[],
  edits: readonly EngineEdit[],
  problems: string[],
): Engine[] {
  const storedById = new Map(stored.map((engine) => [engine.id, engine]));
  // A new engine never takes a listed engine's id, nor one the edit names.
  const taken = new Set([
    ...storedById.keys(),
    ...edits.flatMap(({ id }) => (id === undefined ? [] : [id])),
  ]);
  const seen = new Set<string>();
  return edits.map((edit) => {
    const name = edit.name.trim();
    const kept = edit.id === undefined ? undefined : storedById.get(edit.id);
    if (edit.id !== undefined && (kept?.kind !== edit.kind || seen.has(edit.id))) {
      problems.push(ENGINES_CHANGED_MEANWHILE);
    }
    const id = edit.id ?? engineIdFor(name, taken);
    taken.add(id);
    seen.add(id);
    const common = {
      id,
      name,
      defaultModel: edit.defaultModel.trim(),
      defaultEffort:
        edit.defaultEffort === undefined ? (kept?.defaultEffort ?? null) : edit.defaultEffort,
    };
    if (edit.kind === "claude-code") {
      return {
        ...common,
        kind: edit.kind,
        claudeCodeP: edit.claudeCodeP,
        ...listedModelsOf(kept?.kind === "claude-code" ? kept : undefined),
      };
    }
    if (edit.kind === "codex") {
      return {
        ...common,
        kind: edit.kind,
        apiKey: kept?.kind === "codex" ? kept.apiKey : null,
        ...listedModelsOf(kept?.kind === "codex" ? kept : undefined),
      };
    }
    if (edit.kind === "copilot-cli") {
      return {
        ...common,
        kind: edit.kind,
        token: kept?.kind === "copilot-cli" ? kept.token : null,
        ...listedModelsOf(kept?.kind === "copilot-cli" ? kept : undefined),
      };
    }
    if (edit.kind === "gemini-cli") {
      return {
        ...common,
        kind: edit.kind,
        apiKey: kept?.kind === "gemini-cli" ? kept.apiKey : null,
      };
    }
    const keptKey = kept?.kind === "openai-compatible-api" ? kept.key : "";
    return {
      ...common,
      kind: edit.kind,
      baseUrl: edit.baseUrl.trim(),
      key: edit.key?.trim() ?? keptKey,
      models: edit.models.map((model) => ({ ...model, id: model.id.trim() })),
    };
  });
}

/** The models the kept engine's account listed, carried onto its edit; none for a new engine. */
function listedModelsOf(kept: { readonly listedModels?: readonly string[] } | undefined): {
  readonly listedModels?: readonly string[];
} {
  return kept?.listedModels === undefined ? {} : { listedModels: kept.listedModels };
}

/**
 * Why `engine` is refused. Its default model is one it offers now, or, on an engine whose account
 * lists its models, the one `kept` was saved with, kept though the account no longer lists it,
 * which Settings › Engines flags (spec §5.4.5, "Models an engine lists").
 */
function engineProblems(engine: Engine, kept: Engine | undefined): string[] {
  const { id, name } = engine;
  const problems: string[] = [];
  if (name === "") problems.push("Give each engine a name.");
  else if (id === "") problems.push(`Give "${name}" a name with letters or digits.`);
  if (name.length > ENGINE_NAME_LENGTH) {
    problems.push(`An engine's name may be at most ${ENGINE_NAME_LENGTH} characters.`);
  }
  const called = name === "" ? "the engine" : `"${name}"`;
  if (engine.kind === "openai-compatible-api") problems.push(...apiEngineProblems(engine, called));
  const keptDefaultModel =
    listsItsModels(engine.kind) &&
    kept?.kind === engine.kind &&
    kept.defaultModel === engine.defaultModel;
  if (!offeredModels(engine).includes(engine.defaultModel) && !keptDefaultModel) {
    problems.push(`Pick the default model of ${called} among its models.`);
  }
  if (
    engine.defaultEffort !== null &&
    !effortsTakenBy(engine.kind).includes(engine.defaultEffort)
  ) {
    problems.push(
      `Pick the default effort of ${called} among the efforts ${ENGINE_TYPE_NAMES[engine.kind]} takes.`,
    );
  }
  return problems;
}

function apiEngineProblems({ baseUrl, models }: ApiEngine, called: string): string[] {
  const problems: string[] = [];
  if (!isWebAddress(baseUrl)) {
    problems.push(`Give ${called} a base URL starting with http:// or https://.`);
  }
  if (models.length === 0) problems.push(`Give ${called} at least one model.`);
  const ids = new Set<string>();
  for (const model of models) {
    if (model.id === "") problems.push(`Give each model of ${called} its id.`);
    else if (ids.has(model.id)) {
      problems.push(`${capitalised(called)} lists the model "${model.id}" twice.`);
    }
    ids.add(model.id);
    if (!Number.isInteger(model.contextWindow) || model.contextWindow <= 0) {
      problems.push(`Give each model of ${called} its context window, in tokens.`);
    }
  }
  return problems;
}

function duplicateNameProblems(engines: readonly Engine[]): string[] {
  const names = new Set<string>();
  const problems: string[] = [];
  for (const { name } of engines) {
    const folded = name.toLowerCase();
    if (name !== "" && names.has(folded)) problems.push(`Two engines are called "${name}".`);
    names.add(folded);
  }
  return problems;
}

/** A saved engine is removed on its own, which moves what names it (`settingsWithoutEngine`). */
function leftOutEngineProblems(stored: readonly Engine[], edits: readonly EngineEdit[]): string[] {
  const editedIds = new Set(edits.map(({ id }) => id));
  return stored
    .filter(({ id }) => !editedIds.has(id))
    .map(({ name }) => `Remove "${name}" on its own, so what names it moves to another engine.`);
}

/**
 * The Office default the edit names; with none named while no engine was listed, the first engine
 * saved takes it, with its type, so sessions start again once an engine is added (spec §5.4).
 */
function officeDefaultOf(
  edited: OfficeDefault | null,
  engines: readonly Engine[],
  stored: readonly Engine[],
): OfficeDefault | null {
  if (edited) return { engineType: edited.engineType, engineId: edited.engineId };
  const [first] = engines;
  return first && stored.length === 0 ? { engineType: first.kind, engineId: first.id } : null;
}

function officeDefaultProblems(
  officeDefault: OfficeDefault | null,
  engines: readonly Engine[],
): string[] {
  if (officeDefault === null) {
    return engines.length === 0 ? [] : ["Pick the Office default among the engines listed."];
  }
  const { engineType, engineId } = officeDefault;
  const engine = engines.find(({ id }) => id === engineId);
  if (engine === undefined) return ["Pick the Office default among the engines listed."];
  if (engine.kind !== engineType) {
    return [
      `Pick the Office default's account among the ${ENGINE_TYPE_NAMES[engineType]} engines.`,
    ];
  }
  return [];
}

function isWebAddress(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const { protocol } = new URL(text);
  return protocol === "http:" || protocol === "https:";
}

function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
